import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { getAntiWasteDishSuggestionsForItem } from '../lib/antiWasteDishSuggester';
import { isRecipeSavedOffline, saveRecipeOffline } from '../lib/offlineRecipes';
import { normalizeConsolidationKey } from '../lib/weeklyShoppingConsolidator';
import { ShoppingListView } from '../components/ShoppingListView';
import { LanguageProvider } from '../contexts/LanguageContext';
import { MealPlan } from '../types';

vi.mock('../lib/sensory', () => ({
  playSfx: vi.fn(),
  vibrate: vi.fn(),
}));

vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: any) => <div data-testid="mock-map">{children}</div>,
  TileLayer: () => null,
  Marker: () => null,
  useMap: () => ({ setView: vi.fn() }),
}));

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: any) => <div data-testid="mock-recharts">{children}</div>,
  BarChart: ({ children }: any) => <div>{children}</div>,
  Bar: () => null,
  XAxis: () => null,
  YAxis: () => null,
  Tooltip: () => null,
  Cell: () => null,
  CartesianGrid: () => null,
}));

const testMealPlan: MealPlan = {
  'Segunda-feira': {
    date: 'Segunda-feira',
    meals: {
      breakfast: {
        id: 'b-banana',
        name: 'Vitamina Matinal de Banana',
        description: 'Vitamina rápida com aveia',
        ingredients: ['1 banana madura', '200ml de leite'],
        instructions: ['Bater tudo no liquidificador'],
        prepTime: '5 min',
        nutrition: { calories: 250, protein: 10, carbs: 42, fat: 4 },
      },
      lunch: {
        id: 'l-frango',
        name: 'Frango Grelhado com Tomate',
        description: 'Almoço proteico',
        ingredients: ['200g de peito de frango', '2 tomates'],
        instructions: ['Temperar e grelhar o peito de frango'],
        prepTime: '20 min',
        nutrition: { calories: 420, protein: 44, carbs: 8, fat: 12 },
      },
    },
  },
};

describe('getAntiWasteDishSuggestionsForItem', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('prioritizes matching mealPlan recipes and curated anti-waste templates', () => {
    const result = getAntiWasteDishSuggestionsForItem('Banana', {
      mealPlan: testMealPlan,
      section: 'Hortifrúti',
    });

    expect(result.section).toBe('Hortifrúti');
    expect(result.storageZeroWasteTip).toContain('folhas');
    expect(result.suggestions.length).toBeGreaterThanOrEqual(2);
    expect(result.suggestions[0].source).toBe('plan');
    expect(result.suggestions[0].name).toBe('Vitamina Matinal de Banana');
    expect(result.suggestions.some((s) => s.id === 'aw-panqueca-banana-aveia')).toBe(true);
  });

  it('includes saved offline recipes matching the ingredient', () => {
    saveRecipeOffline({
      id: 'custom-abobrinha-saved',
      name: 'Espaguete de Abobrinha ao Alho',
      description: 'Leve e sem desperdício',
      prepTime: '10 min',
      ingredients: ['1 abobrinha grande', '1 dente de alho'],
      instructions: ['Fatiar abobrinha em tiras e saltear no alho.'],
      nutrition: { calories: 140, protein: 4, carbs: 14, fat: 7 },
    });

    const result = getAntiWasteDishSuggestionsForItem('Abobrinha', {
      section: 'Hortifrúti',
    });

    expect(result.suggestions.some((s) => s.id === 'offline-custom-abobrinha-saved')).toBe(true);
  });

  it('builds practical section-based fallback dishes for uncommon custom ingredients', () => {
    const produceMatchedAndFallback = getAntiWasteDishSuggestionsForItem('Chuchu', {
      section: 'Hortifrúti',
    });
    expect(produceMatchedAndFallback.suggestions.length).toBeGreaterThanOrEqual(2);
    expect(produceMatchedAndFallback.suggestions.some((s) => s.source === 'section_template')).toBe(true);

    const pureProduceFallback = getAntiWasteDishSuggestionsForItem('Quiabo', {
      section: 'Hortifrúti',
    });
    expect(pureProduceFallback.suggestions.length).toBeGreaterThanOrEqual(2);
    expect(pureProduceFallback.suggestions.every((s) => s.source === 'section_template')).toBe(true);
    expect(pureProduceFallback.suggestions.every((s) => s.name.includes('Quiabo'))).toBe(true);

    const otherFallback = getAntiWasteDishSuggestionsForItem('Tofu Defumado', {
      section: 'Mercearia & Temperos',
    });
    expect(otherFallback.suggestions.length).toBeGreaterThanOrEqual(2);
    expect(otherFallback.suggestions[0].source).toBe('section_template');
  });
});

describe('ShoppingListView Per-Item Dish Suggestions Modal', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('renders a Pratos button on consolidated and custom items, opens suggestions, expands prep steps, saves offline, and closes', async () => {
    render(
      <LanguageProvider>
        <ShoppingListView mealPlan={testMealPlan} />
      </LanguageProvider>
    );

    const chickenKey = normalizeConsolidationKey('Peito de frango');
    const chickenDishBtn = screen.getByTestId(`btn-suggest-dishes-${chickenKey}`);
    expect(chickenDishBtn).toBeTruthy();

    // Add a custom ingredient and verify it also gets the Pratos button
    const customInput = screen.getByPlaceholderText('Ex: Ovos, Abacate, Whey Protein...');
    fireEvent.change(customInput, { target: { value: 'Quiabo' } });
    fireEvent.click(screen.getByText('Adicionar'));

    const quiaboKey = normalizeConsolidationKey('Quiabo');
    expect(screen.getByTestId(`btn-suggest-dishes-${quiaboKey}`)).toBeTruthy();

    // Open dish suggestions modal for Peito de frango
    fireEvent.click(chickenDishBtn);

    const modal = await screen.findByTestId('item-dish-suggestions-modal');
    expect(modal).toBeTruthy();
    expect(modal.textContent).toContain('Peito de frango');
    expect(modal.textContent).toContain('Dica imediata de conservação e uso total');

    // Expand ingredients and quick prep steps on the first dish card
    const expandBtn = screen.getByTestId('btn-expand-dish-plan-l-frango');
    fireEvent.click(expandBtn);
    const stepsPanel = await screen.findByTestId('dish-steps-panel-plan-l-frango');
    expect(stepsPanel.textContent).toContain('Temperar e grelhar o peito de frango');

    // Save the suggested dish offline
    const saveBtn = screen.getByTestId('btn-save-dish-plan-l-frango') as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(false);
    fireEvent.click(saveBtn);

    expect(saveBtn.disabled).toBe(true);
    expect(saveBtn.textContent).toContain('Salva');
    expect(isRecipeSavedOffline('plan-l-frango', 'Frango Grelhado com Tomate')).toBe(true);

    // Close modal via close button
    fireEvent.click(screen.getByTestId('btn-close-dish-suggestions'));
    await waitFor(() => {
      expect(screen.queryByTestId('item-dish-suggestions-modal')).toBeNull();
    });

    // Open modal for custom Quiabo item and close via Escape key
    fireEvent.click(screen.getByTestId(`btn-suggest-dishes-${quiaboKey}`));
    const quiaboModal = await screen.findByTestId('item-dish-suggestions-modal');
    expect(quiaboModal.textContent).toContain('Salteado Rápido com Quiabo e Alho');

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByTestId('item-dish-suggestions-modal')).toBeNull();
    });
  });
});
