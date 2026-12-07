import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { PantryScanner } from '../components/PantryScanner';

vi.mock('../lib/firebase', () => ({
  auth: { currentUser: null },
  db: {},
  collection: vi.fn(),
  doc: vi.fn(),
  setDoc: vi.fn().mockResolvedValue(undefined),
  getDoc: vi.fn().mockResolvedValue({ exists: () => false }),
  deleteDoc: vi.fn().mockResolvedValue(undefined),
  getDocs: vi.fn().mockResolvedValue({ empty: true, docs: [] }),
  OperationType: { CREATE: 'create', UPDATE: 'update', DELETE: 'delete', LIST: 'list', GET: 'get', WRITE: 'write' },
  handleFirestoreError: vi.fn(),
}));

vi.mock('../contexts/LanguageContext', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    language: 'pt-BR',
    setLanguage: vi.fn(),
  }),
}));

vi.mock('../lib/speech', () => ({
  speak: vi.fn(),
}));

vi.mock('../lib/sensory', () => ({
  playSfx: vi.fn(),
  vibrate: vi.fn(),
}));

vi.mock('html5-qrcode', () => ({
  Html5QrcodeScanner: vi.fn(),
}));

describe('PantryScanner Floating Action Button (FAB) Adição Rápida', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('renderiza o Floating Action Button "Adição Rápida" na tela', () => {
    render(<PantryScanner />);

    const fab = screen.getByTestId('fab-quick-add');
    expect(fab).toBeDefined();
    expect(fab.textContent).toContain('Adição Rápida');
  });

  it('abre o modal de Adição Rápida ao clicar no FAB', async () => {
    render(<PantryScanner />);

    const fab = screen.getByTestId('fab-quick-add');
    fireEvent.click(fab);

    await waitFor(() => {
      expect(screen.getByText('Adição Rápida de Ingredientes')).toBeDefined();
    });
  });

  it('permite adicionar múltiplos ingredientes e salva no localStorage e estado', async () => {
    render(<PantryScanner />);

    // Click FAB to open modal
    const fab = screen.getByTestId('fab-quick-add');
    fireEvent.click(fab);

    await waitFor(() => {
      expect(screen.getByText('Adição Rápida de Ingredientes')).toBeDefined();
    });

    // Click preset chip to populate
    const presetBtn = screen.getByText('Peito de Frango');
    fireEvent.click(presetBtn);

    // Click submit
    const submitBtn = screen.getByRole('button', { name: /Cadastrar 1 Ingrediente/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      const stored = localStorage.getItem('nutri_pantry_items');
      expect(stored).toBeDefined();
      expect(stored).toContain('Peito de Frango');
    });
  });
});
