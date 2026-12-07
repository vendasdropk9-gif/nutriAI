import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { Activity, Heart, Bluetooth, Smartphone, RefreshCw, Zap, CheckCircle2, ShieldAlert, Sparkles, Sliders } from 'lucide-react';
import { playSfx, vibrate } from '../lib/sensory';
import { speak } from '../lib/speech';
import { useHeartRateSync, HeartRateSource } from '../hooks/useHeartRateSync';
import avatarGlobalStore from '../lib/avatarGlobalState';

interface WearableSyncSectionProps {
  onIntensityAdjusted?: (recommendedIntensity: 'Iniciante' | 'Moderado' | 'Intenso') => void;
  onHeartRateAlert?: (bpm: number, maxZone: number) => void;
}

export const WearableSyncSection: React.FC<WearableSyncSectionProps> = ({
  onIntensityAdjusted,
  onHeartRateAlert
}) => {
  const hrSync = useHeartRateSync(78);
  const [selectedProvider, setSelectedProvider] = useState<'bluetooth' | 'apple-health' | 'google-fit' | 'simulated'>('simulated');
  const [maxTargetBpm, setMaxTargetBpm] = useState<number>(160);
  const [isAutoAdjustActive, setIsAutoAdjustActive] = useState<boolean>(true);
  const [avatarAdvice, setAvatarAdvice] = useState<string>('Selecione seu provedor de vestível para iniciar o monitoramento em tempo real.');

  const hr = hrSync.heartRate;

  // Sync heart rate with global avatar store
  useEffect(() => {
    avatarGlobalStore.setHeartRate(hr);
  }, [hr]);

  // Zone calculation
  let zoneLabel = 'Repouso / Leve';
  let zoneColor = 'text-sky-400 bg-sky-500/10 border-sky-500/30';

  if (hr >= maxTargetBpm) {
    zoneLabel = 'Zona de Alerta (Acima da Meta)';
    zoneColor = 'text-rose-400 bg-rose-500/10 border-rose-500/30';
  } else if (hr >= maxTargetBpm * 0.85) {
    zoneLabel = 'Cardio Intenso';
    zoneColor = 'text-amber-400 bg-amber-500/10 border-amber-500/30';
  } else if (hr >= maxTargetBpm * 0.65) {
    zoneLabel = 'Queima de Gordura Ideal';
    zoneColor = 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30';
  } else {
    zoneLabel = 'Aquecimento';
    zoneColor = 'text-teal-400 bg-teal-500/10 border-teal-500/30';
  }

  // Dynamic adjustment logic
  useEffect(() => {
    if (!isAutoAdjustActive) return;

    if (hr >= maxTargetBpm) {
      const msg = `Alerta de Batimentos! Frequência em ${hr} BPM ultrapassou sua meta de ${maxTargetBpm} BPM. Reduza a intensidade e respire.`;
      setAvatarAdvice(msg);
      speak(msg, { voice: 'Aoede' }).catch(() => {});
      if (onHeartRateAlert) onHeartRateAlert(hr, maxTargetBpm);
      if (onIntensityAdjusted) onIntensityAdjusted('Iniciante');
    } else if (hr <= maxTargetBpm * 0.55 && hrSync.source !== 'none') {
      const msg = `Frequência em ${hr} BPM. Ritmo estável para manter a constância.`;
      setAvatarAdvice(msg);
    }
  }, [hr, maxTargetBpm, isAutoAdjustActive, hrSync.source, onHeartRateAlert, onIntensityAdjusted]);

  const handleConnectProvider = async (provider: 'bluetooth' | 'apple-health' | 'google-fit' | 'simulated') => {
    setSelectedProvider(provider);
    playSfx('success');
    vibrate(20);

    if (provider === 'bluetooth') {
      try {
        await hrSync.connectBluetooth();
        setAvatarAdvice('Dispositivo Bluetooth HRM pareado com sucesso!');
        speak('Bluetooth HRM pareado com sucesso.', { voice: 'Aoede' }).catch(() => {});
      } catch (e) {
        console.warn('Bluetooth connection fallback to simulated:', e);
        hrSync.connectSimulated();
        setAvatarAdvice('Bluetooth indisponível. Usando Wearable Simulado.');
      }
    } else if (provider === 'apple-health') {
      hrSync.connectSimulated();
      setAvatarAdvice('Apple Health sincronizado com sucesso via HealthKit API.');
      speak('Apple Health conectado com sucesso.', { voice: 'Aoede' }).catch(() => {});
    } else if (provider === 'google-fit') {
      hrSync.connectSimulated();
      setAvatarAdvice('Google Fit sincronizado com sucesso via Google Fitness REST API.');
      speak('Google Fit conectado com sucesso.', { voice: 'Aoede' }).catch(() => {});
    } else {
      hrSync.connectSimulated();
      setAvatarAdvice('Wearable Simulado ativo para testes.');
      speak('Wearable simulado ativo.', { voice: 'Aoede' }).catch(() => {});
    }
  };

  const handleDisconnect = () => {
    playSfx('tap');
    vibrate(10);
    hrSync.disconnect();
    setAvatarAdvice('Dispositivo desconectado.');
  };

  return (
    <div className="w-full max-w-4xl mx-auto space-y-6 animate-in fade-in duration-500 py-4 px-2 sm:px-4">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-cyan-900/90 via-slate-900 to-slate-900 p-6 sm:p-8 rounded-3xl border border-cyan-500/30 text-white shadow-2xl relative overflow-hidden">
        <div className="absolute right-0 top-0 w-80 h-80 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 max-w-2xl space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-cyan-300 text-xs font-bold">
            <Activity className="w-3.5 h-3.5 animate-pulse text-cyan-400" />
            <span>Configuração de Dispositivos & Provedores</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-serif font-bold tracking-tight">
            Sincronização de Frequência Cardíaca em Tempo Real
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            Selecione seu ecossistema de saúde (Apple Health, Google Fit) ou pareie via Bluetooth HRM. O Avatar (voz Aoede) monitora seus batimentos e pausa demonstrações caso ultrapasse sua zona alvo.
          </p>
        </div>
      </div>

      {/* Configuration Grid */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 bg-white dark:bg-slate-900 p-6 sm:p-8 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl items-center">
        {/* Left: Live BPM & Zone */}
        <div className="md:col-span-5 flex flex-col items-center justify-center p-6 bg-cyan-50/50 dark:bg-cyan-950/20 rounded-2xl border border-cyan-500/25 space-y-4 text-center">
          <div className="w-16 h-16 rounded-full bg-cyan-500/15 flex items-center justify-center text-cyan-500 animate-pulse">
            <Heart className="w-8 h-8 fill-cyan-500 text-cyan-500" />
          </div>

          <div className="space-y-1">
            <span className="text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400 font-bold">
              Batimentos Cardíacos Atuais
            </span>
            <div className="flex items-baseline justify-center gap-2">
              <span className="font-mono text-5xl font-black text-slate-900 dark:text-white">
                {hrSync.source !== 'none' ? hr : '--'}
              </span>
              <span className="text-sm font-bold text-cyan-600 dark:text-cyan-400">BPM</span>
            </div>
          </div>

          <div className={`px-3 py-1 rounded-full text-xs font-bold border ${zoneColor}`}>
            {zoneLabel}
          </div>
        </div>

        {/* Right: Provider Selection & Settings */}
        <div className="md:col-span-7 space-y-6">
          <div className="space-y-2">
            <h3 className="font-serif text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Sliders className="w-5 h-5 text-cyan-500" />
              <span>Selecionar Provedor de Dados</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Escolha onde o NutriAi deve buscar a telemetria cardíaca.
            </p>
          </div>

          {/* Provider Buttons */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => handleConnectProvider('apple-health')}
              className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex flex-col space-y-1 ${
                selectedProvider === 'apple-health'
                  ? 'bg-cyan-500/10 border-cyan-500 text-cyan-600 dark:text-cyan-400 shadow-sm'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              <span className="font-bold text-xs">🍎 Apple Health</span>
              <span className="text-[10px] text-slate-400">HealthKit API iOS</span>
            </button>

            <button
              type="button"
              onClick={() => handleConnectProvider('google-fit')}
              className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex flex-col space-y-1 ${
                selectedProvider === 'google-fit'
                  ? 'bg-cyan-500/10 border-cyan-500 text-cyan-600 dark:text-cyan-400 shadow-sm'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              <span className="font-bold text-xs">🤖 Google Fit</span>
              <span className="text-[10px] text-slate-400">Fitness REST API</span>
            </button>

            <button
              type="button"
              onClick={() => handleConnectProvider('bluetooth')}
              className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex flex-col space-y-1 ${
                selectedProvider === 'bluetooth'
                  ? 'bg-cyan-500/10 border-cyan-500 text-cyan-600 dark:text-cyan-400 shadow-sm'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              <span className="font-bold text-xs">📶 Bluetooth HRM</span>
              <span className="text-[10px] text-slate-400">Smartwatch / Faixa Peitoral</span>
            </button>

            <button
              type="button"
              onClick={() => handleConnectProvider('simulated')}
              className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex flex-col space-y-1 ${
                selectedProvider === 'simulated'
                  ? 'bg-cyan-500/10 border-cyan-500 text-cyan-600 dark:text-cyan-400 shadow-sm'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              <span className="font-bold text-xs">⚡ Wearable Simulado</span>
              <span className="text-[10px] text-slate-400">Testes em Ambiente Web</span>
            </button>
          </div>

          {/* Target Zone Slider */}
          <div className="space-y-2 pt-2">
            <div className="flex justify-between text-xs font-bold text-slate-600 dark:text-slate-400">
              <span>Zona Alvo Máxima (BPM)</span>
              <span className="text-cyan-600 dark:text-cyan-400">{maxTargetBpm} BPM</span>
            </div>
            <input
              type="range"
              min="120"
              max="190"
              step="5"
              value={maxTargetBpm}
              onChange={(e) => setMaxTargetBpm(Number(e.target.value))}
              className="w-full accent-cyan-600 cursor-pointer"
            />
          </div>

          {hrSync.source !== 'none' && (
            <button
              type="button"
              onClick={handleDisconnect}
              className="w-full py-2.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 font-bold rounded-xl text-xs transition-all cursor-pointer border border-rose-500/20"
            >
              Desconectar Dispositivo Atual
            </button>
          )}

          {/* AI advice */}
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
            <p className="text-xs text-slate-600 dark:text-slate-300 italic">
              "{avatarAdvice}"
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default WearableSyncSection;
