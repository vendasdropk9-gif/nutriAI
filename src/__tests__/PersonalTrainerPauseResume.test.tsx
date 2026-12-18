import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { PersonalTrainer, PAUSED_WORKOUT_KEY, PausedWorkoutState } from '../components/PersonalTrainer';
import { UserProfile, WorkoutSession } from '../types';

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
    t: (key: string, defaultText?: string) => defaultText || key,
    language: 'pt-BR',
    setLanguage: vi.fn(),
  }),
}));

vi.mock('../lib/speech', () => ({
  speak: vi.fn().mockResolvedValue(undefined),
  stopSpeech: vi.fn(),
  playAudioUrl: vi.fn(),
}));

vi.mock('../lib/sensory', () => ({
  playSfx: vi.fn(),
  vibrate: vi.fn(),
}));

vi.mock('../lib/gemini', () => ({
  generateWorkout: vi.fn(),
  generateWeeklyWorkoutPlan: vi.fn(),
  textToSpeech: vi.fn(),
  chatWithAssistant: vi.fn().mockResolvedValue({ text: 'Dica do dia' }),
}));

describe('PersonalTrainer Pause & Resume Workout with localStorage', () => {
  const mockProfile: UserProfile = {
    id: 'test-user-1',
    name: 'Atleta Teste',
    gender: 'female',
    goals: 'Emagrecimento',
    activityLevel: 'Iniciante',
    restrictions: [],
    allergies: [],
    equipment: []
  };

  const samplePausedState: PausedWorkoutState = {
    workout: {
      id: 'test-session-123',
      title: 'Treino de Força Funcional',
      exercises: [
        { id: 'ex-1', name: 'Polichinelos', duration: 40, muscleGroups: ['Cardio'], description: 'Aquecimento cardio', primaryMuscles: ['Corpo todo'], difficulty: 'Iniciante', instructions: ['Salte abrindo braços e pernas'], benefits: 'Aquece e eleva FC' },
        { id: 'ex-2', name: 'Agachamentos Livres', duration: 45, reps: 15, muscleGroups: ['Pernas', 'Glúteos'], description: 'Agachamento funcional', primaryMuscles: ['Quadríceps', 'Glúteos'], difficulty: 'Iniciante', instructions: ['Agache mantendo coluna alinhada'], benefits: 'Fortalece membros inferiores' },
        { id: 'ex-3', name: 'Prancha Isométrica', duration: 30, muscleGroups: ['Core'], description: 'Estabilização abdominal', primaryMuscles: ['Abdômen'], difficulty: 'Iniciante', instructions: ['Mantenha o corpo alinhado'], benefits: 'Fortalece o core' }
      ],
      totalCalories: 120,
      estimatedDuration: 15
    },
    currentExerciseIndex: 1, // Second exercise
    timeLeft: 28, // 28s remaining
    completedExercises: ['ex-1'],
    activeMode: 'training',
    savedAt: new Date().toISOString()
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('exibe o banner de "Treino Pausado Encontrado" quando existe estado salvo no localStorage', async () => {
    localStorage.setItem(PAUSED_WORKOUT_KEY, JSON.stringify(samplePausedState));

    render(<PersonalTrainer profile={mockProfile} />);

    // Switch to active training sub-tab
    const trainingTabBtn = await screen.findByText(/Treino Ativo/i);
    fireEvent.click(trainingTabBtn);

    await waitFor(() => {
      expect(screen.getByText('Treino Pausado Encontrado')).toBeDefined();
      expect(screen.getByText('Treino de Força Funcional')).toBeDefined();
      expect(screen.getByText(/Agachamentos Livres/)).toBeDefined();
      expect(screen.getByText(/28s restantes/)).toBeDefined();
    });
  });

  it('retoma o treino exatamente onde parou ao clicar em "Retomar Onde Parou"', async () => {
    localStorage.setItem(PAUSED_WORKOUT_KEY, JSON.stringify(samplePausedState));

    render(<PersonalTrainer profile={mockProfile} />);

    // Switch to training tab
    const trainingTabBtn = screen.getByText('Treino Ativo');
    fireEvent.click(trainingTabBtn);

    const resumeBtn = await screen.findByText('Retomar Onde Parou');
    fireEvent.click(resumeBtn);

    await waitFor(() => {
      // The workout view should be active with the second exercise: Agachamentos Livres
      expect(screen.getByText('Agachamentos Livres')).toBeDefined();
      expect(screen.getByText('28s')).toBeDefined();
      expect(screen.getByText(/2 de 3/)).toBeDefined();
    });
  });

  it('descarta o treino pausado e limpa o localStorage ao clicar em "Descartar"', async () => {
    localStorage.setItem(PAUSED_WORKOUT_KEY, JSON.stringify(samplePausedState));

    render(<PersonalTrainer profile={mockProfile} />);

    const trainingTabBtn = screen.getByText('Treino Ativo');
    fireEvent.click(trainingTabBtn);

    const discardBtn = await screen.findByText('Descartar');
    fireEvent.click(discardBtn);

    await waitFor(() => {
      expect(localStorage.getItem(PAUSED_WORKOUT_KEY)).toBeNull();
      expect(screen.queryByText('Treino Pausado Encontrado')).toBeNull();
    });
  });

  it('salva o estado no localStorage ao clicar no botão "Pausar Treino"', async () => {
    localStorage.setItem(PAUSED_WORKOUT_KEY, JSON.stringify(samplePausedState));

    render(<PersonalTrainer profile={mockProfile} />);

    const trainingTabBtn = screen.getByText('Treino Ativo');
    fireEvent.click(trainingTabBtn);

    const resumeBtn = await screen.findByText('Retomar Onde Parou');
    fireEvent.click(resumeBtn);

    const pauseBtn = await screen.findByText(/Pausar Treino/i);
    expect(pauseBtn).toBeDefined();
    fireEvent.click(pauseBtn);

    await waitFor(() => {
      const saved = localStorage.getItem(PAUSED_WORKOUT_KEY);
      expect(saved).not.toBeNull();
      const parsed = JSON.parse(saved!);
      expect(parsed.currentExerciseIndex).toBe(1);
      expect(parsed.timeLeft).toBe(28);
    });
  });
});
