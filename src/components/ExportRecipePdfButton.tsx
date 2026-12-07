import React, { useState } from 'react';
import { FileDown, Check, Loader2 } from 'lucide-react';
import { Recipe } from '../types';
import { PrintableRecipeInput } from '../lib/recipePrinter';
import { exportRecipeToPdf, ExportRecipePdfOptions } from '../lib/recipePdfExporter';
import { playSfx, vibrate } from '../lib/sensory';
import { useTranslation } from '../contexts/LanguageContext';

export interface ExportRecipePdfButtonProps {
  recipe: Recipe | PrintableRecipeInput;
  variant?: 'button' | 'icon' | 'secondary' | 'custom';
  className?: string;
  label?: string;
  servingsMultiplier?: number;
  pdfOptions?: Omit<ExportRecipePdfOptions, 'servingsMultiplier'>;
  onExported?: (filename: string) => void;
  id?: string;
  title?: string;
  testId?: string;
}

export const ExportRecipePdfButton: React.FC<ExportRecipePdfButtonProps> = ({
  recipe,
  variant = 'button',
  className = '',
  label,
  servingsMultiplier = 1,
  pdfOptions,
  onExported,
  id,
  title,
  testId = 'export-recipe-pdf-btn',
}) => {
  const { t } = useTranslation();
  const [isExporting, setIsExporting] = useState(false);
  const [exported, setExported] = useState(false);

  const handleExportPdf = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isExporting) return;

    setIsExporting(true);
    playSfx('tap');
    vibrate(15);

    try {
      const result = await exportRecipeToPdf(recipe, {
        ...pdfOptions,
        servingsMultiplier,
        category: pdfOptions?.category ?? (recipe as any).category,
        chefTip: pdfOptions?.chefTip ?? (recipe as any).chefTips,
      });

      setExported(true);
      playSfx('success');
      vibrate([20, 40]);

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('app:notification', {
            detail: {
              id: `pdf-export-${Date.now()}`,
              title: t('recipe_pdf_exported_title', 'PDF da Receita Gerado'),
              message: `${result.filename} (${result.pageCount} pág.)`,
              type: 'success',
            },
          })
        );
      }

      onExported?.(result.filename);
      setTimeout(() => setExported(false), 2400);
    } catch (err) {
      console.error('[ExportRecipePdfButton] Failed to export PDF:', err);
    } finally {
      setIsExporting(false);
    }
  };

  const elementId = id || `export-pdf-recipe-btn-${recipe.id || 'current'}`;
  const defaultTitle = t(
    'export_recipe_pdf_tooltip',
    'Gerar e baixar versão em PDF imprimível desta receita'
  );
  const resolvedTitle = title || defaultTitle;
  const displayLabel = isExporting
    ? t('exporting_pdf', 'Gerando PDF...')
    : exported
    ? t('pdf_exported', 'PDF Baixado!')
    : label || t('export_to_pdf', 'Exportar para PDF');

  const iconEl = isExporting ? (
    <Loader2 className="w-4 h-4 animate-spin" />
  ) : exported ? (
    <Check className="w-4 h-4" />
  ) : (
    <FileDown className="w-4 h-4" />
  );

  if (variant === 'icon') {
    return (
      <button
        type="button"
        id={elementId}
        data-testid={testId}
        onClick={handleExportPdf}
        disabled={isExporting}
        title={resolvedTitle}
        aria-label={resolvedTitle}
        className={`p-2 rounded-xl bg-teal-500/10 hover:bg-teal-500/20 text-teal-600 dark:text-teal-400 border border-teal-500/20 transition-all cursor-pointer active:scale-95 disabled:opacity-50 ${className}`}
      >
        {iconEl}
      </button>
    );
  }

  if (variant === 'secondary') {
    return (
      <button
        type="button"
        id={elementId}
        data-testid={testId}
        onClick={handleExportPdf}
        disabled={isExporting}
        title={resolvedTitle}
        className={`flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold bg-teal-50 hover:bg-teal-100 dark:bg-teal-950/50 dark:hover:bg-teal-900/60 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800/70 transition-all cursor-pointer active:scale-95 shadow-xs disabled:opacity-50 ${className}`}
      >
        {iconEl}
        <span>{displayLabel}</span>
      </button>
    );
  }

  if (variant === 'custom') {
    return (
      <button
        type="button"
        id={elementId}
        data-testid={testId}
        onClick={handleExportPdf}
        disabled={isExporting}
        title={resolvedTitle}
        className={className}
      >
        {iconEl}
        <span>{displayLabel}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      id={elementId}
      data-testid={testId}
      onClick={handleExportPdf}
      disabled={isExporting}
      title={resolvedTitle}
      className={`flex items-center gap-2 bg-teal-500/10 hover:bg-teal-500/20 border border-teal-500/30 hover:border-teal-500/50 text-teal-700 dark:text-teal-300 text-xs font-bold px-4 py-2 rounded-xl transition-all duration-300 cursor-pointer shadow-sm shadow-teal-500/10 active:scale-95 disabled:opacity-50 ${className}`}
    >
      {iconEl}
      <span>{displayLabel}</span>
    </button>
  );
};

export default ExportRecipePdfButton;
