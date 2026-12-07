import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  RecipeNutritionBreakdown,
  buildMacroBreakdownData,
} from '../components/RecipeNutritionBreakdown';
import { RecipeCard } from '../components/RecipeCard';
import { RecipeCollectionsView } from '../components/RecipeCollectionsView';
import { LanguageProvider } from '../contexts/LanguageContext';
import { AuthProvider } from '../contexts/AuthContext';
import { Recipe } from '../types';

vi.mock('../lib/sensory', () => ({
  playSfx: vi.fn(),
  vibrate: vi.fn(),
  vibrateVoiceCommandConfirmation: vi.fn(),
}));

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: any) => (
    <div data-testid="mock-recharts-responsive">{children}</div>
  ),
  BarChart: ({ data, children }: any) => (
    <div data-testid="mock-recharts-barchart" data-count={data?.length ?? 0}>
      {children}
    </div>
  ),
  Bar: ({ dataKey, children }: any) => (
    <div data-testid="mock-recharts-bar" data-datakey={dataKey}>
      {children}
    </div>
  ),
  PieChart: ({ children }: any) => <div data-testid="mock-recharts-piechart">{children}</div>,
  Pie: ({ children }: any) => <div>{children}</div>,
  XAxis: () => null,
  YAxis: () => null,
  CartesianGrid: () => null,
  Tooltip: () => null,
  Cell: () => null,
  LabelList: () => null,
}));

const sampleRecipe: Recipe = {
  id: 'rec-salmao-quinoa',
  name: 'Salmão Grelhado com Quinoa e Brócolis',
  description: 'Refeição balanceada rica em ômega-3 e proteínas magras.',
  prepTime: '25 min',
  ingredients: ['200g de filé de salmão', '100g de quinoa cozida', '150g de brócolis'],
  instructions: ['Tempere o salmão com limão e ervas.', 'Grelhe por 8 minutos e sirva com quinoa.'],
  nutrition: {
    calories: 520,
    protein: 40,
    carbs: 45,
    fat: 20,
    fiber: 6,
  },
};

describe('buildMacroBreakdownData', () => {
  it('computes grams, kcal, and energy percentages accurately from nutrition data', () => {
    const result = buildMacroBreakdownData(sampleRecipe.nutrition);

    // 40*4 = 160, 45*4 = 180, 20*9 = 180 => totalMacroKcal = 520
    expect(result.totalGrams).toBe(105);
    expect(result.totalMacroKcal).toBe(520);
    expect(result.displayCalories).toBe(520);
    expect(result.fiber).toBe(6);

    const [protein, carbs, fat] = result.items;
    expect(protein.grams).toBe(40);
    expect(protein.kcal).toBe(160);
    expect(protein.kcalPercent).toBe(31);

    expect(carbs.grams).toBe(45);
    expect(carbs.kcal).toBe(180);
    expect(carbs.kcalPercent).toBe(35);

    expect(fat.grams).toBe(20);
    expect(fat.kcal).toBe(180);
    expect(fat.kcalPercent).toBe(35);
  });

  it('supports fallback flat nutrition fields and handles empty data gracefully', () => {
    const fallbackResult = buildMacroBreakdownData(undefined, {
      calories: 300,
      protein: 20,
      carbs: 30,
      fat: 10,
    });
    expect(fallbackResult.totalGrams).toBe(60);
    expect(fallbackResult.displayCalories).toBe(300);

    const emptyResult = buildMacroBreakdownData({ calories: 0, protein: 0, carbs: 0, fat: 0 });
    expect(emptyResult.totalGrams).toBe(0);
    expect(emptyResult.items.every((i) => i.kcalPercent === 0)).toBe(true);
  });
});

describe('RecipeNutritionBreakdown component & Recipe screen integration', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('renders Recharts BarChart and toggles between grams and kcal units', () => {
    render(
      <LanguageProvider>
        <RecipeNutritionBreakdown
          nutrition={sampleRecipe.nutrition}
          mealName={sampleRecipe.name}
          testIdPrefix="unit"
        />
      </LanguageProvider>
    );

    const section = screen.getByTestId('unit-nutrition-breakdown');
    expect(section.textContent).toContain('Detalhamento Nutricional');
    expect(section.textContent).toContain('520 kcal');
    expect(section.textContent).toContain('105g em macronutrientes');

    const bar = screen.getByTestId('mock-recharts-bar');
    expect(bar.getAttribute('data-datakey')).toBe('grams');

    const gramsBtn = screen.getByTestId('unit-btn-macro-grams');
    const kcalBtn = screen.getByTestId('unit-btn-macro-kcal');
    expect(gramsBtn.getAttribute('aria-pressed')).toBe('true');
    expect(kcalBtn.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(kcalBtn);
    expect(kcalBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('mock-recharts-bar').getAttribute('data-datakey')).toBe('kcal');

    expect(screen.getByTestId('unit-macro-stat-protein').textContent).toContain('40g');
    expect(screen.getByTestId('unit-macro-stat-carbs').textContent).toContain('45g');
    expect(screen.getByTestId('unit-macro-stat-fat').textContent).toContain('20g');
  });

  it('renders empty state cleanly when nutrition values are all zero', () => {
    render(
      <LanguageProvider>
        <RecipeNutritionBreakdown
          nutrition={{ calories: 0, protein: 0, carbs: 0, fat: 0 }}
          testIdPrefix="empty"
        />
      </LanguageProvider>
    );

    expect(screen.getByTestId('empty-nutrition-breakdown-empty')).toBeTruthy();
    expect(screen.queryByTestId('empty-macro-bar-chart')).toBeNull();
  });

  it('renders Detalhamento Nutricional directly inside RecipeCard with interactive unit switch and preserves Detalhes Nutricionais toggle', () => {
    render(
      <AuthProvider>
        <LanguageProvider>
          <RecipeCard recipe={sampleRecipe} />
        </LanguageProvider>
      </AuthProvider>
    );

    const cardBreakdown = screen.getByTestId('recipe-card-nutrition-breakdown');
    expect(cardBreakdown).toBeTruthy();
    expect(cardBreakdown.textContent).toContain('Detalhamento Nutricional');
    expect(screen.getByTestId('recipe-card-macro-stat-protein').textContent).toContain('40g');
    expect(screen.getByTestId('recipe-card-macro-stat-carbs').textContent).toContain('45g');
    expect(screen.getByTestId('recipe-card-macro-stat-fat').textContent).toContain('20g');

    // Toggle Recharts BarChart between grams and kcal on RecipeCard
    fireEvent.click(screen.getByTestId('recipe-card-btn-macro-kcal'));
    expect(screen.getByTestId('recipe-card-btn-macro-kcal').getAttribute('aria-pressed')).toBe('true');

    // Existing collapsible Detalhes Nutricionais toggle remains preserved
    expect(screen.getByText('Detalhes Nutricionais')).toBeTruthy();
  });

  it('renders Detalhamento Nutricional inside RecipeCollectionsView inspection modal when a meal is selected', () => {
    render(
      <AuthProvider>
        <LanguageProvider>
          <RecipeCollectionsView recipes={[sampleRecipe]} />
        </LanguageProvider>
      </AuthProvider>
    );

    const viewDetailsBtn = screen.getByTitle('Ver detalhes da receita');
    fireEvent.click(viewDetailsBtn);

    const modalBreakdown = screen.getByTestId('collection-modal-nutrition-breakdown');
    expect(modalBreakdown).toBeTruthy();
    expect(modalBreakdown.textContent).toContain('Detalhamento Nutricional');
    expect(screen.getByTestId('collection-modal-macro-stat-protein').textContent).toContain('40g');
  });
});
