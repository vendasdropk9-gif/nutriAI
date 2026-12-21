import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Upload,
  Sparkles,
  CheckCircle2,
  Calendar,
  Loader2,
  RotateCcw,
  X,
  PlusCircle,
  Barcode,
  AlertCircle,
} from 'lucide-react';
import { PantryItem, UserProfile } from '../types';
import { analyzePantryPackagingPhoto } from '../lib/gemini';
import {
  PANTRY_PACKAGING_CATEGORIES,
  PANTRY_CATEGORY_SHELF_LIFE_DAYS,
  addDaysToIsoDate,
} from '../lib/pantryPackaging';
import { useTranslation } from '../contexts/LanguageContext';
import { playSfx, vibrate } from '../lib/sensory';
import { speak, resolveAutoLocale } from '../lib/speech';

export interface PantryPackagingPhotoModalProps {
  isOpen: boolean;
  onClose: () => void;
  profile?: UserProfile | null;
  onAddRecognizedItem: (
    itemData: Omit<PantryItem, 'id' | 'daysRemaining' | 'status' | 'addedAt'>,
    meta?: { barcode?: string; scanType?: 'receipt' | 'barcode' }
  ) => Promise<void> | void;
}

interface EditableRecognitionDraft {
  name: string;
  brand: string;
  barcode: string;
  quantity: string;
  category: string;
  storageLocation: 'despensa' | 'geladeira' | 'freezer';
  expirationDate: string;
  expirationSource: 'printed' | 'estimated';
  confidenceNote: string;
  identified: boolean;
}

const createEmptyDraft = (): EditableRecognitionDraft => ({
  name: '',
  brand: '',
  barcode: '',
  quantity: '1 unidade',
  category: 'Outros',
  storageLocation: 'despensa',
  expirationDate: addDaysToIsoDate(15),
  expirationSource: 'estimated',
  confidenceNote: '',
  identified: false,
});

export const PantryPackagingPhotoModal: React.FC<PantryPackagingPhotoModalProps> = ({
  isOpen,
  onClose,
  profile,
  onAddRecognizedItem,
}) => {
  const { t } = useTranslation();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [draft, setDraft] = useState<EditableRecognitionDraft | null>(null);
  const [saving, setSaving] = useState(false);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      setCapturedImage(null);
      setAnalysisError(null);
      setCameraError(null);
      setDraft(null);
      setAnalyzing(false);
      setSaving(false);
    }
    return () => {
      stopCamera();
    };
  }, [isOpen, stopCamera]);

  const startCamera = async () => {
    setCameraError(null);
    setCapturedImage(null);
    setDraft(null);
    setAnalysisError(null);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        t(
          'packaging_camera_unsupported',
          'Câmera ao vivo indisponível neste navegador. Use o botão de foto/arquivo abaixo.'
        )
      );
      return;
    }

    try {
      stopCamera();
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setCameraActive(true);
    } catch {
      setCameraError(
        t(
          'packaging_camera_denied',
          'Não foi possível acessar a câmera do dispositivo. Verifique a permissão ou envie uma foto da embalagem.'
        )
      );
      setCameraActive(false);
    }
  };

  const runVisualRecognition = async (dataUrl: string, mimeType: string) => {
    setAnalyzing(true);
    setAnalysisError(null);

    try {
      const result = await analyzePantryPackagingPhoto(dataUrl, mimeType, profile || null);
      let resolvedName = result.name;
      let resolvedBrand = result.brand;
      let resolvedQty = result.quantity;

      if (result.barcode && result.barcode.length >= 8 && (!resolvedName || !resolvedBrand)) {
        try {
          const offRes = await fetch(
            `https://world.openfoodfacts.org/api/v0/product/${result.barcode}.json`
          );
          if (offRes.ok) {
            const offJson = await offRes.json();
            if (offJson.status === 1 && offJson.product) {
              const p = offJson.product;
              if (!resolvedName || resolvedName === 'Produto da Embalagem') {
                resolvedName = p.product_name_pt || p.product_name || resolvedName;
              }
              if (!resolvedBrand && p.brands) {
                resolvedBrand = p.brands;
              }
              if ((!resolvedQty || resolvedQty === '1 unidade') && p.quantity) {
                resolvedQty = p.quantity;
              }
            }
          }
        } catch {
          // Best-effort enrichment
        }
      }

      setDraft({
        name: resolvedName,
        brand: resolvedBrand,
        barcode: result.barcode || '',
        quantity: resolvedQty || '1 unidade',
        category: result.category || 'Outros',
        storageLocation: result.storageLocation || 'despensa',
        expirationDate:
          result.expirationDate ||
          addDaysToIsoDate(PANTRY_CATEGORY_SHELF_LIFE_DAYS[result.category] || 10),
        expirationSource: result.expirationSource || 'estimated',
        confidenceNote: result.confidenceNote || '',
        identified: result.identified !== false,
      });

      playSfx('success');
      vibrate([20, 40]);
      if (resolvedName) {
        speak(resolvedName, { lang: resolveAutoLocale(), voice: 'Aoede' });
      }
    } catch {
      setAnalysisError(
        t(
          'packaging_ai_error',
          'Não foi possível identificar automaticamente a embalagem pela foto. Tente capturar novamente com boa luz ou complete os dados abaixo.'
        )
      );
      setDraft(createEmptyDraft());
    } finally {
      setAnalyzing(false);
    }
  };

  const handleCapturePhoto = () => {
    if (!videoRef.current || !canvasRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const width = video.videoWidth || 1280;
    const height = video.videoHeight || 720;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    playSfx('tap');
    stopCamera();
    setCapturedImage(dataUrl);
    void runVisualRecognition(dataUrl, 'image/jpeg');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopCamera();
    const mimeType = file.type || 'image/jpeg';
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (result) {
        setCapturedImage(result);
        void runVisualRecognition(result, mimeType);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleRetake = () => {
    setCapturedImage(null);
    setDraft(null);
    setAnalysisError(null);
  };

  const handleSaveToPantry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft || !draft.name.trim()) return;
    setSaving(true);
    try {
      await onAddRecognizedItem(
        {
          name: draft.name.trim(),
          brand: draft.brand.trim() || undefined,
          barcode: draft.barcode.trim() || undefined,
          quantity: draft.quantity.trim() || '1 unidade',
          category: draft.category,
          storageLocation: draft.storageLocation,
          expirationDate: draft.expirationDate || addDaysToIsoDate(15),
        },
        {
          barcode: draft.barcode.trim() || undefined,
          scanType: draft.barcode.trim() ? 'barcode' : 'receipt',
        }
      );
      playSfx('success');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pantry-packaging-photo-modal-title"
      data-testid="pantry-packaging-photo-modal"
      className="fixed inset-0 z-[9999] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
    >
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl max-w-lg w-full shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
              <Camera className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h3
                id="pantry-packaging-photo-modal-title"
                className="text-base font-bold text-zinc-900 dark:text-white truncate"
              >
                {t('packaging_modal_title', 'Foto da Embalagem ou Código (IA)')}
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                {t(
                  'packaging_modal_subtitle',
                  'Identifica alimento, código de barras e data de validade'
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t('close_modal', 'Fechar')}
            data-testid="close-packaging-photo-modal"
            className="p-2 rounded-xl text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          {!capturedImage ? (
            <div className="space-y-4">
              {cameraActive ? (
                <div className="relative rounded-2xl overflow-hidden bg-zinc-950 border border-zinc-800 aspect-[4/3]">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover"
                  />
                  <div className="pointer-events-none absolute inset-4 rounded-xl border border-dashed border-emerald-400/60 flex items-end justify-center pb-2">
                    <span className="px-2.5 py-1 rounded-lg bg-zinc-950/75 text-[11px] font-medium text-emerald-200">
                      {t(
                        'packaging_viewfinder_hint',
                        'Enquadre o nome do produto, código de barras ou validade'
                      )}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/40 p-6 text-center space-y-2">
                  <Sparkles className="w-8 h-8 text-emerald-600 dark:text-emerald-400 mx-auto" />
                  <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">
                    {t(
                      'packaging_capture_prompt',
                      'Fotografe o rótulo, a embalagem ou o código de barras'
                    )}
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-sm mx-auto">
                    {t(
                      'packaging_capture_desc',
                      'A IA reconhece o alimento e lê a data de validade impressa automaticamente.'
                    )}
                  </p>
                </div>
              )}

              {cameraError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{cameraError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {cameraActive ? (
                  <button
                    type="button"
                    data-testid="btn-capture-packaging-frame"
                    onClick={handleCapturePhoto}
                    className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                    <span>{t('packaging_take_photo_now', 'Capturar Foto Agora')}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="btn-start-packaging-camera"
                    onClick={startCamera}
                    className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                    <span>{t('packaging_open_camera', 'Abrir Câmera do Dispositivo')}</span>
                  </button>
                )}

                <button
                  type="button"
                  data-testid="btn-upload-packaging-photo"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-3 px-4 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-700/70 text-zinc-800 dark:text-zinc-100 font-semibold text-xs flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>{t('packaging_upload_photo', 'Tirar / Enviar Foto')}</span>
                </button>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                data-testid="packaging-photo-file-input"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>
          ) : (
            <div className="space-y-4">
              <div className="relative rounded-2xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-950 max-h-48 flex items-center justify-center">
                <img
                  src={capturedImage}
                  alt={t('packaging_preview_alt', 'Prévia da embalagem capturada')}
                  className="w-full max-h-48 object-contain"
                />
                <button
                  type="button"
                  onClick={handleRetake}
                  className="absolute top-2.5 right-2.5 px-3 py-1.5 rounded-lg bg-zinc-900/85 hover:bg-zinc-900 text-white text-xs font-semibold flex items-center gap-1.5 border border-white/15 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t('packaging_retake', 'Nova Foto')}</span>
                </button>
              </div>

              {analyzing && (
                <div
                  data-testid="packaging-analyzing-indicator"
                  className="p-4 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 flex items-center gap-3 text-xs text-emerald-900 dark:text-emerald-200"
                >
                  <Loader2 className="w-5 h-5 animate-spin text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <div>
                    <p className="font-bold">
                      {t('packaging_ai_analyzing_title', 'Analisando embalagem e validade com IA...')}
                    </p>
                    <p className="text-emerald-700 dark:text-emerald-300/80">
                      {t(
                        'packaging_ai_analyzing_desc',
                        'Identificando ingrediente, código de barras e data de vencimento.'
                      )}
                    </p>
                  </div>
                </div>
              )}

              {analysisError && !analyzing && (
                <div
                  role="alert"
                  data-testid="packaging-analysis-error"
                  className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{analysisError}</span>
                </div>
              )}

              {draft && !analyzing && (
                <form
                  onSubmit={handleSaveToPantry}
                  data-testid="packaging-recognition-form"
                  className="space-y-3 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-800/40 p-4"
                >
                  {draft.confidenceNote && (
                    <div className="flex items-start gap-2 text-xs text-emerald-700 dark:text-emerald-300 pb-2 border-b border-zinc-200/80 dark:border-zinc-700/60">
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{draft.confidenceNote}</span>
                    </div>
                  )}

                  <div className="space-y-2.5 text-xs">
                    <div>
                      <label className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 mb-1">
                        {t('packaging_field_name', 'Ingrediente / Produto')}
                      </label>
                      <input
                        type="text"
                        required
                        data-testid="packaging-input-name"
                        value={draft.name}
                        onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                        placeholder={t('packaging_name_placeholder', 'Ex: Iogurte Natural Integral')}
                        className="w-full px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 mb-1">
                          {t('packaging_field_quantity', 'Quantidade')}
                        </label>
                        <input
                          type="text"
                          data-testid="packaging-input-quantity"
                          value={draft.quantity}
                          onChange={(e) => setDraft({ ...draft, quantity: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 mb-1">
                          {t('packaging_field_brand', 'Marca (opcional)')}
                        </label>
                        <input
                          type="text"
                          data-testid="packaging-input-brand"
                          value={draft.brand}
                          onChange={(e) => setDraft({ ...draft, brand: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <label className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            <span>{t('packaging_field_expiration', 'Data de Validade')}</span>
                          </label>
                          <span
                            data-testid="packaging-expiration-source"
                            className={`text-[10px] font-semibold ${
                              draft.expirationSource === 'printed'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {draft.expirationSource === 'printed'
                              ? t('packaging_exp_printed', 'Lida da embalagem')
                              : t('packaging_exp_estimated', 'Estimada pela IA')}
                          </span>
                        </div>
                        <input
                          type="date"
                          required
                          data-testid="packaging-input-expiration"
                          value={draft.expirationDate}
                          onChange={(e) =>
                            setDraft({ ...draft, expirationDate: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 text-xs tabular-nums focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 mb-1 flex items-center gap-1">
                          <Barcode className="w-3 h-3" />
                          <span>{t('packaging_field_barcode', 'Código de Barras')}</span>
                        </label>
                        <input
                          type="text"
                          data-testid="packaging-input-barcode"
                          value={draft.barcode}
                          onChange={(e) => setDraft({ ...draft, barcode: e.target.value })}
                          placeholder={t('packaging_barcode_placeholder', 'Detectado se visível')}
                          className="w-full px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 text-xs font-mono focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 mb-1">
                          {t('packaging_field_storage', 'Local')}
                        </label>
                        <select
                          data-testid="packaging-select-storage"
                          value={draft.storageLocation}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              storageLocation: e.target.value as 'despensa' | 'geladeira' | 'freezer',
                            })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                        >
                          <option value="despensa">{t('storage_despensa', 'Despensa Seca')}</option>
                          <option value="geladeira">{t('storage_geladeira', 'Geladeira')}</option>
                          <option value="freezer">{t('storage_freezer', 'Freezer')}</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 mb-1">
                          {t('packaging_field_category', 'Categoria')}
                        </label>
                        <select
                          data-testid="packaging-select-category"
                          value={draft.category}
                          onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                        >
                          {PANTRY_PACKAGING_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {t(cat)}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={saving || !draft.name.trim()}
                    data-testid="confirm-packaging-photo-add"
                    className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-2 transition shadow-sm cursor-pointer"
                  >
                    {saving ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <PlusCircle className="w-4 h-4" />
                    )}
                    <span>{t('packaging_save_to_pantry', 'Adicionar à Minha Despensa')}</span>
                  </button>
                </form>
              )}
            </div>
          )}

          <canvas ref={canvasRef} className="hidden" />
        </div>
      </div>
    </div>
  );
};
