import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  normalizeExpirationDateInput,
  normalizePantryCategory,
  inferStorageLocation,
  PantryPackagingAnalysisResult,
} from '../lib/pantryPackaging';
import { PantryPackagingPhotoModal } from '../components/PantryPackagingPhotoModal';
import { PantryScanner } from '../components/PantryScanner';
import { LanguageProvider } from '../contexts/LanguageContext';

const mockAnalyzePantryPackagingPhoto = vi.fn();

vi.mock('../lib/gemini', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/gemini')>();
  return {
    ...actual,
    analyzePantryPackagingPhoto: (...args: any[]) =>
      mockAnalyzePantryPackagingPhoto(...args),
  };
});

vi.mock('../lib/sensory', () => ({
  playSfx: vi.fn(),
  vibrate: vi.fn(),
  vibrateVoiceCommandConfirmation: vi.fn(),
}));

vi.mock('../lib/speech', () => ({
  speak: vi.fn(),
  stopSpeech: vi.fn(),
  speakWithWebSpeech: vi.fn(),
}));

describe('pantryPackaging normalization helpers', () => {
  it('normalizes printed YYYY-MM-DD, DD/MM/YYYY, DD/MM/YY, and MM/YYYY expiration dates', () => {
    const fixedNow = new Date('2026-05-01T12:00:00.000Z');

    expect(normalizeExpirationDateInput('2026-12-25', 10, fixedNow)).toEqual({
      expirationDate: '2026-12-25',
      expirationSource: 'printed',
    });

    expect(normalizeExpirationDateInput('18/08/2026', 10, fixedNow)).toEqual({
      expirationDate: '2026-08-18',
      expirationSource: 'printed',
    });

    expect(normalizeExpirationDateInput('05/09/27', 10, fixedNow)).toEqual({
      expirationDate: '2027-09-05',
      expirationSource: 'printed',
    });

    expect(normalizeExpirationDateInput('02/2027', 10, fixedNow)).toEqual({
      expirationDate: '2027-02-28',
      expirationSource: 'printed',
    });
  });

  it('falls back to estimated shelf life when date is absent or invalid', () => {
    const fixedNow = new Date('2026-05-01T12:00:00.000Z');
    const result = normalizeExpirationDateInput('', 7, fixedNow);
    expect(result).toEqual({
      expirationDate: '2026-05-08',
      expirationSource: 'estimated',
    });

    const invalidResult = normalizeExpirationDateInput('31/02/2026', 12, fixedNow);
    expect(invalidResult).toEqual({
      expirationDate: '2026-05-13',
      expirationSource: 'estimated',
    });
  });

  it('maps categories and infers default storage locations accurately', () => {
    expect(normalizePantryCategory('Laticínios', 'Iogurte Grego')).toBe('Laticínios & Ovos');
    expect(inferStorageLocation('Laticínios & Ovos')).toBe('geladeira');
    expect(inferStorageLocation('Grãos & Massas')).toBe('despensa');
    expect(inferStorageLocation('Proteínas & Carnes', 'freezer')).toBe('freezer');
  });
});

describe('PantryPackagingPhotoModal & PantryScanner integration', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('analyzes uploaded packaging photo, detects item, barcode & printed expiration date, and saves to pantry', async () => {
    const aiMockResult: PantryPackagingAnalysisResult = {
      identified: true,
      name: 'Iogurte Natural Integral',
      brand: 'Fazenda Boa',
      barcode: '7891000100103',
      quantity: '170g',
      category: 'Laticínios & Ovos',
      storageLocation: 'geladeira',
      expirationDate: '2026-12-20',
      estimatedShelfLifeDays: 14,
      expirationSource: 'printed',
      confidenceNote: 'Validade impressa 20/12/2026 e código EAN lidos do rótulo.',
    };
    mockAnalyzePantryPackagingPhoto.mockResolvedValueOnce(aiMockResult);

    const onAdd = vi.fn();
    const onClose = vi.fn();

    render(
      <LanguageProvider>
        <PantryPackagingPhotoModal
          isOpen={true}
          onClose={onClose}
          onAddRecognizedItem={onAdd}
        />
      </LanguageProvider>
    );

    const originalFileReader = globalThis.FileReader;
    class MockFileReader {
      result: string | ArrayBuffer | null = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
      onload: ((this: FileReader, ev: ProgressEvent<FileReader>) => any) | null = null;
      readAsDataURL() {
        setTimeout(() => {
          this.onload?.call(this as unknown as FileReader, {} as ProgressEvent<FileReader>);
        }, 0);
      }
    }
    globalThis.FileReader = MockFileReader as unknown as typeof FileReader;

    try {
      const fileInput = screen.getByTestId('packaging-photo-file-input') as HTMLInputElement;
      const fakeFile = new File(['mock-image'], 'embalagem.jpg', { type: 'image/jpeg' });
      fireEvent.change(fileInput, { target: { files: [fakeFile] } });

      await waitFor(() => {
        expect(screen.getByTestId('packaging-recognition-form')).toBeTruthy();
      });

      expect((screen.getByTestId('packaging-input-name') as HTMLInputElement).value).toBe(
        'Iogurte Natural Integral'
      );
      expect((screen.getByTestId('packaging-input-barcode') as HTMLInputElement).value).toBe(
        '7891000100103'
      );
      expect((screen.getByTestId('packaging-input-expiration') as HTMLInputElement).value).toBe(
        '2026-12-20'
      );
      expect(screen.getByTestId('packaging-expiration-source').textContent).toContain(
        'Lida da embalagem'
      );

      fireEvent.click(screen.getByTestId('confirm-packaging-photo-add'));

      await waitFor(() => {
        expect(onAdd).toHaveBeenCalledTimes(1);
      });

      expect(onAdd).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Iogurte Natural Integral',
          brand: 'Fazenda Boa',
          barcode: '7891000100103',
          quantity: '170g',
          category: 'Laticínios & Ovos',
          storageLocation: 'geladeira',
          expirationDate: '2026-12-20',
        }),
        expect.objectContaining({
          barcode: '7891000100103',
          scanType: 'barcode',
        })
      );
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      globalThis.FileReader = originalFileReader;
    }
  });

  it('recovers gracefully with manual editable form if AI analysis fails', async () => {
    mockAnalyzePantryPackagingPhoto.mockRejectedValueOnce(new Error('API_KEY_UNAVAILABLE'));

    const onAdd = vi.fn();
    render(
      <LanguageProvider>
        <PantryPackagingPhotoModal
          isOpen={true}
          onClose={vi.fn()}
          onAddRecognizedItem={onAdd}
        />
      </LanguageProvider>
    );

    const originalFileReader = globalThis.FileReader;
    class MockFileReader {
      result: string | ArrayBuffer | null = 'data:image/jpeg;base64,ZmFrZQ==';
      onload: ((this: FileReader, ev: ProgressEvent<FileReader>) => any) | null = null;
      readAsDataURL() {
        setTimeout(() => {
          this.onload?.call(this as unknown as FileReader, {} as ProgressEvent<FileReader>);
        }, 0);
      }
    }
    globalThis.FileReader = MockFileReader as unknown as typeof FileReader;

    try {
      const fileInput = screen.getByTestId('packaging-photo-file-input');
      fireEvent.change(fileInput, {
        target: { files: [new File(['x'], 'rotulo.jpg', { type: 'image/jpeg' })] },
      });

      await waitFor(() => {
        expect(screen.getByTestId('packaging-analysis-error')).toBeTruthy();
      });

      const nameInput = screen.getByTestId('packaging-input-name') as HTMLInputElement;
      fireEvent.change(nameInput, { target: { value: 'Feijão Preto' } });
      fireEvent.click(screen.getByTestId('confirm-packaging-photo-add'));

      await waitFor(() => {
        expect(onAdd).toHaveBeenCalledWith(
          expect.objectContaining({ name: 'Feijão Preto' }),
          expect.anything()
        );
      });
    } finally {
      globalThis.FileReader = originalFileReader;
    }
  });

  it('exposes Photo AI button inside PantryScanner and preserves QuickMultiAdd FAB', () => {
    render(
      <LanguageProvider>
        <PantryScanner />
      </LanguageProvider>
    );

    const openPhotoBtn = screen.getByTestId('btn-open-packaging-photo-header');
    expect(openPhotoBtn).toBeTruthy();
    expect(screen.getByTestId('fab-quick-add')).toBeTruthy();

    fireEvent.click(openPhotoBtn);
    expect(screen.getByTestId('pantry-packaging-photo-modal')).toBeTruthy();
  });
});
