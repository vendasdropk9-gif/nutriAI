import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { computeIdealPlatePlan } from '../lib/platePortionEngine';
import { RecipePlatePortionGuide } from '../components/RecipePlatePortionGuide';
import { RecipeCard } from '../components/RecipeCard';
import { RecipeCollectionsView } from '../components/RecipeCollectionsView';
import { LanguageProvider } from '../contexts/LanguageContext';
import { AuthProvider } from '../contexts/AuthContext';
import { Recipe, UserProfile } from '../types';

vi.mock('../lib/sensory', () => ({
  playSfx: vi.fn(),
  vibrate: vi.fn(),
  vibrateVoiceCommandConfirmation: vi.fn(),
}));

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: any) => <div>{children}</div>,
  BarChart: ({ children }: any) => <div>{children}</div>,
  Bar: ({ children }: any) => <div>{children}</div>,
  PieChart: ({ children }: any) => <div>{children}</div>,
  Pie: ({ children }: any) => <div>{children}</div>,
  XAxis: () => null,
  YAxis: () => null,
  CartesianGrid: () => null,
  Tooltip: () => null,
  Cell: () => null,
  LabelList: () => null,
}));

const sampleRecipe: Recipe = {
  id: 'rec-frango-batata',
  name: 'Peito de Frango Grelhado com Batata Doce',
  description: 'Prato equilibrado para energia limpa e recuperação muscular.',
  prepTime: '20 min',
  ingredients: ['180g de peito de frango', '150g de batata doce', '120g de brócolis'],
  instructions: ['Grelhe o frango e sirva com batata doce e brócolis no vapor.'],
  nutrition: {
    calories: 460,
    protein: 38,
    carbs: 42,
    fat: 12,
    fiber: 5,
  },
};

const baseProfile: UserProfile = {
  name: 'Marina',
  goals: 'Equilíbrio nutricional',
  restrictions: [],
  allergies: [],
  equipment: [],
};

describe('computeIdealPlatePlan', () => {
  it('computes profile-tailored plate proportions summing cleanly to 100% across distinct goals', () => {
    const fatLoss = computeIdealPlatePlan({
      ...baseProfile,
      goals: 'Emagrecimento e definição muscular',
    });
    expect(fatLoss.strategyKey).toBe('fat_loss');
    expect(fatLoss.vegetablesPct).toBe(50);
    expect(fatLoss.proteinPct).toBe(30);
    expect(fatLoss.carbsPct).toBe(20);
    expect(fatLoss.vegetablesPct + fatLoss.proteinPct + fatLoss.carbsPct).toBe(100);

    const muscleGain = computeIdealPlatePlan({
      ...baseProfile,
      goals: 'Hipertrofia e Ganho de Massa',
    });
    expect(muscleGain.strategyKey).toBe('muscle_gain');
    expect(muscleGain.vegetablesPct).toBe(30);
    expect(muscleGain.proteinPct).toBe(35);
    expect(muscleGain.carbsPct).toBe(35);
    expect(muscleGain.vegetablesPct + muscleGain.proteinPct + muscleGain.carbsPct).toBe(100);

    const lowCarb = computeIdealPlatePlan({
      ...baseProfile,
      goals: 'Controle glicêmico e Low Carb',
    });
    expect(lowCarb.strategyKey).toBe('low_carb');
    expect(lowCarb.vegetablesPct).toBe(55);
    expect(lowCarb.proteinPct).toBe(30);
    expect(lowCarb.carbsPct).toBe(15);

    const keto = computeIdealPlatePlan({
      ...baseProfile,
      goals: 'Saúde',
      macroTargets: { carbs: 25, protein: 120, fat: 140, calories: 1840, preset: 'keto', enabled: true },
    });
    expect(keto.strategyKey).toBe('keto');
    expect(keto.dailyCaloriesTarget).toBe(1840);
    expect(keto.carbsPct).toBe(10);
  });

  it('defaults to balanced Harvard plate proportions (50/25/25) when no profile is configured', () => {
    const plan = computeIdealPlatePlan(null, sampleRecipe.nutrition);
    expect(plan.strategyKey).toBe('balanced');
    expect(plan.vegetablesPct).toBe(50);
    expect(plan.proteinPct).toBe(25);
    expect(plan.carbsPct).toBe(25);
  });
});

describe('RecipePlatePortionGuide component & Recipes integration', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('renders custom SVG plate illustration matching user profile goal and supports interactive zone selection', () => {
    const profile: UserProfile = {
      ...baseProfile,
      goals: 'Ganho de Massa Muscular',
      macroTargets: { carbs: 240, protein: 170, fat: 65, calories: 2300, preset: 'high_protein' },
    };

    render(
      <LanguageProvider initialLang="pt-BR">
        <RecipePlatePortionGuide
          profile={profile}
          nutrition={sampleRecipe.nutrition}
          mealName={sampleRecipe.name}
          testIdPrefix="unit"
        />
      </LanguageProvider>
    );

    const guide = screen.getByTestId('unit-plate-portion-guide');
    expect(guide.textContent).toContain('Sugestão Visual de Porção Ideal no Prato');
    expect(guide.textContent).toContain('Ganho de Massa Muscular');
    expect(screen.getByTestId('unit-plate-ratio-summary').textContent).toBe('30/35/35');

    const vegSector = screen.getByTestId('unit-plate-sector-vegetables');
    const protSector = screen.getByTestId('unit-plate-sector-protein');
    const carbSector = screen.getByTestId('unit-plate-sector-carbs');
    expect(vegSector.getAttribute('data-percent')).toBe('30');
    expect(protSector.getAttribute('data-percent')).toBe('35');
    expect(carbSector.getAttribute('data-percent')).toBe('35');

    fireEvent.click(screen.getByTestId('unit-plate-zone-row-protein'));
    expect(screen.getByTestId('unit-plate-sector-protein').getAttribute('data-active')).toBe('true');
    expect(screen.getByTestId('unit-plate-active-zone-hint').textContent).toContain('Proteínas');
  });

  it('renders RecipePlatePortionGuide inside RecipeCard using localStorage nutri-profile fallback when prop is omitted', () => {
    localStorage.setItem(
      'nutri-profile',
      JSON.stringify({
        name: 'Lucas',
        goals: 'Emagrecimento',
        restrictions: [],
        allergies: [],
        equipment: [],
      })
    );

    render(
      <AuthProvider>
        <LanguageProvider>
          <RecipeCard recipe={sampleRecipe} />
        </LanguageProvider>
      </AuthProvider>
    );

    const plateGuide = screen.getByTestId('recipe-card-plate-portion-guide');
    expect(plateGuide).toBeTruthy();
    expect(plateGuide.textContent).toContain('Emagrecimento');
    expect(screen.getByTestId('recipe-card-plate-ratio-summary').textContent).toBe('50/30/20');
    expect(screen.getByTestId('recipe-card-plate-plating-tip')).toBeTruthy();
  });

  it('renders RecipePlatePortionGuide inside RecipeCollectionsView inspection modal', () => {
    const profile: UserProfile = {
      ...baseProfile,
      goals: 'Low Carb',
    };

    render(
      <AuthProvider>
        <LanguageProvider>
          <RecipeCollectionsView recipes={[sampleRecipe]} profile={profile} />
        </LanguageProvider>
      </AuthProvider>
    );

    fireEvent.click(screen.getByTitle('Ver detalhes da receita'));
    expect(screen.getByTestId('collection-modal-plate-portion-guide')).toBeTruthy();
    expect(screen.getByTestId('collection-modal-plate-ratio-summary').textContent).toBe('55/30/15');
  });
});
