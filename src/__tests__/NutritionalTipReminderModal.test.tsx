import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { NutritionalTipReminderModal } from '../components/NutritionalTipReminderModal';
import { UserProfile } from '../types';
import { MALU_VOICE_ID } from '../lib/maluVoice';
import { setDoc } from 'firebase/firestore';

vi.mock('../lib/firebase', () => ({
  auth: { currentUser: { uid: 'user-tip-123' } },
  db: {},
}));

vi.mock('firebase/firestore', () => ({
  doc: vi.fn((_db, _col, id) => ({ path: `users/${id}` })),
  setDoc: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../lib/speech', () => ({
  speak: vi.fn(),
  stopSpeech: vi.fn(),
}));

vi.mock('../lib/sensory', () => ({
  playSfx: vi.fn(),
  vibrate: vi.fn(),
}));

const mockProfile: UserProfile = {
  id: 'user-tip-123',
  name: 'Carla',
  restrictions: [],
  allergies: [],
  goals: 'Hipertrofia',
  equipment: [],
  nutritionalTipSchedule: {
    enabled: false,
    time: '09:00',
    pushEnabled: true,
    customNote: '',
  },
};

describe('NutritionalTipReminderModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('renderiza opções de ativação, horário específico e notificação push quando aberto', () => {
    render(
      <NutritionalTipReminderModal
        isOpen={true}
        onClose={vi.fn()}
        profile={mockProfile}
        onUpdateProfile={vi.fn()}
        addNotification={vi.fn()}
      />
    );

    expect(screen.getByText('Lembrete de Dica Nutricional')).toBeTruthy();
    expect(screen.getByLabelText('Ativar Lembrete Diário')).toBeTruthy();
    expect(screen.getByLabelText('Horário do Lembrete Diário')).toBeTruthy();
    expect(screen.getByLabelText('Receber também via Notificação Push')).toBeTruthy();
  });

  it('permite escolher horário específico, alternar push e salvar no perfil e Firestore', async () => {
    const onUpdateProfile = vi.fn();
    const addNotification = vi.fn();
    const onClose = vi.fn();

    render(
      <NutritionalTipReminderModal
        isOpen={true}
        onClose={onClose}
        profile={mockProfile}
        onUpdateProfile={onUpdateProfile}
        addNotification={addNotification}
      />
    );

    // Ativa lembrete diário
    fireEvent.click(screen.getByLabelText('Ativar Lembrete Diário'));

    // Escolhe horário via preset rápido 12:00 e depois ajusta input manualmente para 14:30
    fireEvent.click(screen.getByText('12:00'));
    const timeInput = screen.getByLabelText('Horário do Lembrete Diário') as HTMLInputElement;
    fireEvent.change(timeInput, { target: { value: '14:30' } });

    // Alterna observação personalizada
    const noteInput = screen.getByLabelText(/Observação ou foco personalizado/i) as HTMLInputElement;
    fireEvent.change(noteInput, { target: { value: 'Bater meta de proteína pós-treino' } });

    // Alterna toggle de Notificação Push (desliga e liga novamente para validar interação)
    const pushSwitch = screen.getByLabelText('Receber também via Notificação Push');
    expect(pushSwitch.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(pushSwitch);
    expect(pushSwitch.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(pushSwitch);
    expect(pushSwitch.getAttribute('aria-checked')).toBe('true');

    // Salva agendamento
    const saveBtn = screen.getByText('Salvar Lembrete').closest('button')!;
    expect(saveBtn.getAttribute('data-malu-voice-id')).toBe(MALU_VOICE_ID);
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(onUpdateProfile).toHaveBeenCalled();
      expect(setDoc).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          nutritionalTipSchedule: expect.objectContaining({
            enabled: true,
            time: '14:30',
            pushEnabled: true,
            customNote: 'Bater meta de proteína pós-treino',
          }),
        }),
        { merge: true }
      );
      expect(addNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          title: '💡 Lembrete de Dica Nutricional Agendado!',
          type: 'success',
        })
      );
    });
  });

  it('usa voz Aoede da Malu nos botões de prévia e salvamento', () => {
    render(
      <NutritionalTipReminderModal
        isOpen={true}
        onClose={vi.fn()}
        profile={mockProfile}
        onUpdateProfile={vi.fn()}
        addNotification={vi.fn()}
      />
    );

    const testBtn = screen.getByText(/Testar Notificação/i).closest('button');
    const saveBtn = screen.getByText('Salvar Lembrete').closest('button');

    expect(testBtn?.getAttribute('data-malu-voice-id')).toBe('Aoede');
    expect(saveBtn?.getAttribute('data-malu-voice-id')).toBe('Aoede');
  });
});
