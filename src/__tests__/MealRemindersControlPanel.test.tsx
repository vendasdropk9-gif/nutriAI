import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MealPlanView } from '../components/MealPlanCalendar';
import {
  buildSchedulePayload,
  resolveMealRemindersConfig,
} from '../lib/pushScheduler';
import type { MealPlan, UserProfile } from '../types';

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
    t: (key: string, fallback?: string) => fallback || key,
    language: 'pt-BR',
    setLanguage: vi.fn(),
  }),
  useLanguage: () => ({
    t: (key: string, fallback?: string) => fallback || key,
    language: 'pt-BR',
    setLanguage: vi.fn(),
  }),
}));

vi.mock('../lib/sensory', () => ({
  playSfx: vi.fn(),
  vibrate: vi.fn(),
}));

vi.mock('../lib/speech', () => ({
  speak: vi.fn(),
}));

describe('MealRemindersControlPanel inside MealPlanView', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('resolveMealRemindersConfig e buildSchedulePayload respeitam horários, leadMinutes e notas personalizadas por refeição', () => {
    const profile: UserProfile = {
      name: 'Maria',
      restrictions: [],
      allergies: [],
      goals: 'Equilíbrio nutricional',
      equipment: [],
      mealRemindersEnabled: true,
      mealNotificationTimes: {
        lunch: '13:15',
      },
      mealRemindersConfig: {
        lunch: {
          enabled: true,
          time: '13:15',
          leadMinutes: 30,
          customMessage: 'Aquecer marmita com antecedência',
        },
        supper: {
          enabled: false,
          time: '22:30',
          leadMinutes: 10,
          customMessage: '',
        },
      },
    };

    const resolved = resolveMealRemindersConfig(profile);
    expect(resolved.lunch.time).toBe('13:15');
    expect(resolved.lunch.leadMinutes).toBe(30);
    expect(resolved.lunch.enabled).toBe(true);
    expect(resolved.lunch.customMessage).toBe('Aquecer marmita com antecedência');
    expect(resolved.supper.enabled).toBe(false);

    const payload = buildSchedulePayload(profile);
    const lunchPayload = payload.meals.find((m) => m.id === 'lunch');
    const supperPayload = payload.meals.find((m) => m.id === 'supper');
    expect(lunchPayload?.time).toBe('13:15');
    expect(lunchPayload?.prepTime).toBe('12:45');
    expect(lunchPayload?.leadMinutes).toBe(30);
    expect(lunchPayload?.customMessage).toBe('Aquecer marmita com antecedência');
    expect(supperPayload?.enabled).toBe(false);
  });

  it('renderiza o painel de controle dentro do MealPlanView, personaliza horários/pré-aviso e dispara notificação no NotificationSystem', async () => {
    const sampleMealPlan: MealPlan = {
      'Segunda-feira': {
        date: 'Segunda-feira',
        meals: {
          lunch: {
            id: 'r-lunch-1',
            name: 'Salmão Grelhado com Quinoa',
            description: 'Almoço leve',
            ingredients: ['Salmão', 'Quinoa'],
            instructions: ['Grelhar'],
            prepTime: '25 min',
            nutrition: { calories: 520, protein: 42, carbs: 45, fat: 18 },
          } as any,
        },
      },
    };

    const profile: UserProfile = {
      name: 'Carlos',
      restrictions: [],
      allergies: [],
      goals: 'Hipertrofia',
      equipment: [],
      mealRemindersEnabled: true,
    };

    const onUpdateProfile = vi.fn();
    const dispatchedNotifications: Array<{ title: string; message: string; type: string }> = [];
    const listener = (e: Event) => {
      const ce = e as CustomEvent;
      if (ce.detail) dispatchedNotifications.push(ce.detail);
    };
    window.addEventListener('app:notification', listener);

    render(
      <MealPlanView
        mealPlan={sampleMealPlan}
        savedRecipes={[]}
        onUpdatePlan={vi.fn()}
        onLogIntake={vi.fn()}
        profile={profile}
        onUpdateProfile={onUpdateProfile}
      />
    );

    expect(screen.getByTestId('meal-reminders-control-panel')).toBeTruthy();
    expect(screen.getByTestId('meal-reminder-row-breakfast')).toBeTruthy();
    expect(screen.getByTestId('meal-reminder-row-lunch')).toBeTruthy();
    expect(screen.getByTestId('meal-reminder-row-dinner')).toBeTruthy();

    // Alterar horário do Almoço
    const lunchTimeInput = screen.getByTestId('meal-reminder-time-lunch') as HTMLInputElement;
    fireEvent.change(lunchTimeInput, { target: { value: '13:00' } });

    // Alterar antecedência do pré-aviso para 30 min
    const lunchLeadSelect = screen.getByTestId('meal-reminder-lead-lunch') as HTMLSelectElement;
    fireEvent.change(lunchLeadSelect, { target: { value: '30' } });

    // Adicionar nota personalizada
    const lunchNoteInput = screen.getByTestId('meal-reminder-note-lunch') as HTMLInputElement;
    fireEvent.change(lunchNoteInput, { target: { value: 'Tomar 300ml de água' } });

    await waitFor(() => {
      expect(localStorage.getItem('nutri-meal-time-lunch')).toBe('13:00');
      expect(onUpdateProfile).toHaveBeenCalled();
    });

    // Disparar notificação de teste integrada ao NotificationSystem
    fireEvent.click(screen.getByTestId('meal-reminder-test-lunch'));

    await waitFor(() => {
      expect(dispatchedNotifications.length).toBeGreaterThanOrEqual(1);
      const last = dispatchedNotifications[dispatchedNotifications.length - 1];
      expect(last.title).toContain('Almoço');
      expect(last.message).toContain('Salmão Grelhado com Quinoa');
      expect(last.message).toContain('13:00');
      expect(last.message).toContain('Tomar 300ml de água');
    });

    window.removeEventListener('app:notification', listener);
  });
});
