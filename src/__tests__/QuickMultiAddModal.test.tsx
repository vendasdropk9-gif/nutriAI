import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QuickMultiAddModal } from '../components/QuickMultiAddModal';

vi.mock('../lib/sensory', () => ({
  playSfx: vi.fn(),
  vibrate: vi.fn(),
}));

vi.mock('../lib/speech', () => ({
  speak: vi.fn(),
}));

vi.mock('../contexts/LanguageContext', () => ({
  useTranslation: () => ({
    t: (k: string, fallback?: string) => fallback || k,
    language: 'pt-BR',
  }),
}));

describe('QuickMultiAddModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('não renderiza quando isOpen é falso', () => {
    const { container } = render(
      <QuickMultiAddModal
        isOpen={false}
        onClose={vi.fn()}
        onAddBatch={vi.fn()}
      />
    );
    expect(container.firstChild).toBeNull();
  });

  it('renderiza o modal quando isOpen é verdadeiro com campos iniciais', () => {
    render(
      <QuickMultiAddModal
        isOpen={true}
        onClose={vi.fn()}
        onAddBatch={vi.fn()}
      />
    );

    expect(screen.getByText('Adição Rápida de Ingredientes')).toBeDefined();
    expect(screen.getByText('Linhas')).toBeDefined();
    expect(screen.getByText('Colar Texto')).toBeDefined();
    expect(screen.getByText('Adicionar Mais uma Linha de Ingrediente')).toBeDefined();
  });

  it('permite adicionar itens clicando nos chips expressos', () => {
    render(
      <QuickMultiAddModal
        isOpen={true}
        onClose={vi.fn()}
        onAddBatch={vi.fn()}
      />
    );

    const presetBtn = screen.getByText('Peito de Frango');
    fireEvent.click(presetBtn);

    const input = screen.getByDisplayValue('Peito de Frango');
    expect(input).toBeDefined();
  });

  it('converte texto colado em múltiplas linhas automaticamente', () => {
    render(
      <QuickMultiAddModal
        isOpen={true}
        onClose={vi.fn()}
        onAddBatch={vi.fn()}
      />
    );

    // Switch to paste mode
    fireEvent.click(screen.getByText('Colar Texto'));

    const textarea = screen.getByPlaceholderText(/Exemplo de colagem/i);
    fireEvent.change(textarea, {
      target: { value: '500g Peito de Frango\n12 un Ovos Caipiras\n1kg Arroz Integral' },
    });

    fireEvent.click(screen.getByText('Converter para Linhas'));

    expect(screen.getByDisplayValue('Peito de Frango')).toBeDefined();
    expect(screen.getByDisplayValue('Ovos Caipiras')).toBeDefined();
    expect(screen.getByDisplayValue('Arroz Integral')).toBeDefined();
  });

  it('chama onAddBatch com os ingredientes configurados ao submeter', async () => {
    const handleAddBatch = vi.fn();
    const handleClose = vi.fn();

    render(
      <QuickMultiAddModal
        isOpen={true}
        onClose={handleClose}
        onAddBatch={handleAddBatch}
      />
    );

    // Click preset chip to fill first row
    fireEvent.click(screen.getByText('Ovos Caipiras'));

    // Submit
    const submitBtn = screen.getByRole('button', { name: /Cadastrar 1 Ingrediente/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(handleAddBatch).toHaveBeenCalledTimes(1);
    });

    const addedItems = handleAddBatch.mock.calls[0][0];
    expect(addedItems).toHaveLength(1);
    expect(addedItems[0].name).toBe('Ovos Caipiras');
    expect(addedItems[0].category).toBe('Laticínios & Ovos');
    expect(handleClose).toHaveBeenCalled();
  });
});
