import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  consolidateWeeklyMealPlanIngredients,
  categorizeToSupermarketSection,
  normalizeConsolidationKey,
} from '../lib/weeklyShoppingConsolidator';
import {
  buildWeeklyMealPlanFallback,
  WEEKLY_DAYS,
} from '../lib/weeklyMealPlanner';
import { MealPlan, UserProfile } from '../types';
import { ShoppingListView } from '../components/ShoppingListView';
import { WeeklyMealGeneratorModal } from '../components/WeeklyMealGeneratorModal';
import { LanguageProvider } from '../contexts/LanguageContext';

// Mock heavy chart/map modules used inside ShoppingListView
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

const sampleMealPlan: MealPlan = {
  'Segunda-feira': {
    date: 'Segunda-feira',
    meals: {
      breakfast: {
        id: 'r1',
        name: 'Omelete de Espinafre',
        description: 'Proteico',
        prepTime: '10 min',
        ingredients: ['2 ovos', '100g de espinafre', '1 tomate picado'],
        instructions: ['Bater ovos', 'Grelhar'],
        nutrition: { calories: 300, protein: 20, carbs: 6, fat: 20 },
      },
      lunch: {
        id: 'r2',
        name: 'Frango com Brócolis',
        description: 'Saudável',
        prepTime: '20 min',
        ingredients: ['200g de peito de frango', '150g de brócolis', '100g de arroz integral'],
        instructions: ['Grelhar frango'],
        nutrition: { calories: 450, protein: 42, carbs: 40, fat: 10 },
      },
    },
  },
  'Terça-feira': {
    date: 'Terça-feira',
    meals: {
      breakfast: {
        id: 'r3',
        name: 'Ovos Mexidos com Tomate',
        description: 'Leve',
        prepTime: '8 min',
        ingredients: ['3 ovos', '2 tomates picados'],
        instructions: ['Mexer ovos'],
        nutrition: { calories: 280, protein: 21, carbs: 5, fat: 18 },
      },
      dinner: {
        id: 'r4',
        name: 'Frango Desfiado com Espinafre',
        description: 'Jantar leve',
        prepTime: '15 min',
        ingredients: ['300g de peito de frango', '200g de espinafre', '1 colher de sopa de azeite de oliva'],
        instructions: ['Saltear tudo'],
        nutrition: { calories: 360, protein: 38, carbs: 6, fat: 16 },
      },
    },
  },
};

describe('Weekly Shopping Consolidation Engine', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('merges duplicate ingredients across multiple recipes and sums quantities properly', () => {
    const result = consolidateWeeklyMealPlanIngredients(sampleMealPlan);

    expect(result.totalRecipesScanned).toBe(4);

    // Frango: 200g + 300g = 500g
    const chicken = result.items.find((i) => i.normalizedKey.includes('peito frango'));
    expect(chicken).toBeDefined();
    expect(chicken?.consolidatedQuantity).toBe('500g');
    expect(chicken?.occurrences).toBe(2);
    expect(chicken?.section).toBe('Carnes, Aves & Peixes');

    // Ovos: 2 un + 3 un = 5 un
    const eggs = result.items.find((i) => i.normalizedKey === 'ovo');
    expect(eggs).toBeDefined();
    expect(eggs?.consolidatedQuantity).toBe('5 un');
    expect(eggs?.occurrences).toBe(2);
    expect(eggs?.section).toBe('Laticínios & Ovos');

    // Espinafre: 100g + 200g = 300g
    const spinach = result.items.find((i) => i.normalizedKey.includes('espinafre'));
    expect(spinach).toBeDefined();
    expect(spinach?.consolidatedQuantity).toBe('300g');
    expect(spinach?.section).toBe('Hortifrúti');
  });

  it('converts totals >= 1000g to kg cleanly', () => {
    const heavyPlan: MealPlan = {
      'Segunda-feira': {
        date: 'Segunda-feira',
        meals: {
          lunch: {
            id: 'h1',
            name: 'Prato 1',
            description: '',
            prepTime: '20 min',
            ingredients: ['600g de peito de frango'],
            instructions: [],
            nutrition: { calories: 500, protein: 50, carbs: 10, fat: 10 },
          },
          dinner: {
            id: 'h2',
            name: 'Prato 2',
            description: '',
            prepTime: '20 min',
            ingredients: ['600g de peito de frango'],
            instructions: [],
            nutrition: { calories: 500, protein: 50, carbs: 10, fat: 10 },
          },
        },
      },
    };

    const res = consolidateWeeklyMealPlanIngredients(heavyPlan);
    const chicken = res.items.find((i) => i.normalizedKey.includes('peito frango'));
    expect(chicken?.consolidatedQuantity).toBe('1.2kg');
  });

  it('organizes all ingredients by supermarket sections', () => {
    expect(categorizeToSupermarketSection('Tomate Cereja')).toBe('Hortifrúti');
    expect(categorizeToSupermarketSection('Iogurte Natural')).toBe('Laticínios & Ovos');
    expect(categorizeToSupermarketSection('Salmão Grelhado')).toBe('Carnes, Aves & Peixes');
    expect(categorizeToSupermarketSection('Quinoa em Grãos')).toBe('Grãos, Cereais & Padaria');
    expect(categorizeToSupermarketSection('Azeite de Oliva Extra Virgem')).toBe('Mercearia & Temperos');
    expect(categorizeToSupermarketSection('Leite de Amêndoas')).toBe('Bebidas & Outros');
  });

  it('tracks items user already has at home and adjusts estimated cost to buy', () => {
    const eggsKey = normalizeConsolidationKey('Ovos');
    const result = consolidateWeeklyMealPlanIngredients(sampleMealPlan, {
      haveAtHomeMap: { [eggsKey]: true },
    });

    expect(result.haveAtHomeCount).toBe(1);
    expect(result.toBuyCount).toBe(result.totalUniqueItems - 1);
    expect(result.estimatedToBuyCost).toBeLessThan(result.estimatedFullCost);
  });
});

describe('7-Day Healthy Weekly Meal Planner', () => {
  it('generates 7 full days covering breakfast, lunch, and dinner', () => {
    const result = buildWeeklyMealPlanFallback(null, ['Abacate', 'Espinafre']);

    expect(result.days).toHaveLength(7);
    result.days.forEach((d, index) => {
      expect(d.day).toBe(WEEKLY_DAYS[index]);
      expect(d.breakfast.name).toBeTruthy();
      expect(d.lunch.name).toBeTruthy();
      expect(d.dinner.name).toBeTruthy();
      expect(result.mealPlan[d.day].meals.breakfast).toBeDefined();
      expect(result.mealPlan[d.day].meals.lunch).toBeDefined();
      expect(result.mealPlan[d.day].meals.dinner).toBeDefined();
    });

    expect(result.utilizedIngredients.length).toBeGreaterThan(0);
  });

  it('strictly respects Vegan + Gluten-Free restrictions and allergies', () => {
    const veganProfile: UserProfile = {
      name: 'Maria',
      restrictions: ['Vegano', 'Sem Glúten'],
      allergies: ['amendoim', 'castanha'],
      goals: 'Alimentação saudável',
      equipment: [],
    };

    const result = buildWeeklyMealPlanFallback(veganProfile, ['Tofu', 'Grão-de-bico', 'Peito de frango']);

    expect(result.days).toHaveLength(7);

    // Ensure no meat, fish, eggs, dairy, gluten or peanut/nut allergens are included
    const forbiddenPattern = /\b(frango|carne|patinho|salmao|tilapia|atum|ovo|ovos|leite de vaca|iogurte|queijo|trigo|amendoim|castanha)\b/i;

    result.days.forEach((day) => {
      [day.breakfast, day.lunch, day.dinner].forEach((meal) => {
        const text = `${meal.name} ${meal.ingredients.join(' ')}`
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        expect(forbiddenPattern.test(text)).toBe(false);
      });
    });

    // Should still prioritize vegan-compatible pantry ingredient like Tofu / Grão-de-bico
    expect(result.utilizedIngredients.some((i) => /tofu|grao|grão/i.test(i))).toBe(true);
  });
});

describe('ShoppingListView & WeeklyMealGeneratorModal UI', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders consolidated quantities, supermarket sections, and allows marking items as "Já tenho em casa"', () => {
    render(
      <LanguageProvider>
        <ShoppingListView mealPlan={sampleMealPlan} />
      </LanguageProvider>
    );

    expect(screen.getByTestId('weekly-consolidation-summary')).toBeTruthy();
    expect(screen.getByTestId('supermarket-section-Hortifrúti')).toBeTruthy();
    expect(screen.getByTestId('supermarket-section-Laticínios & Ovos')).toBeTruthy();
    expect(screen.getByTestId('supermarket-section-Carnes, Aves & Peixes')).toBeTruthy();

    // Consolidated chicken quantity = 500g
    const chickenQty = screen.getByTestId('consolidated-qty-peito frango');
    expect(chickenQty.textContent).toBe('500g');

    // Toggle "Já tenho" on chicken
    const homeBtn = screen.getByTestId('btn-have-at-home-peito frango');
    fireEvent.click(homeBtn);
    expect(homeBtn.getAttribute('aria-pressed')).toBe('true');

    // Filter only "Já Possuo em Casa"
    fireEvent.click(screen.getByTestId('btn-home-filter-have_at_home'));
    expect(screen.getByTestId('supermarket-section-Carnes, Aves & Peixes')).toBeTruthy();
    expect(screen.queryByTestId('supermarket-section-Laticínios & Ovos')).toBeNull();
  });

  it('WeeklyMealGeneratorModal generates 7 days and applies them to the plan', async () => {
    const onApplyWeeklyPlan = vi.fn();
    const profile: UserProfile = {
      name: 'Ana',
      restrictions: ['Sem Lactose'],
      allergies: [],
      goals: 'Saúde e disposição',
      equipment: [],
    };

    render(
      <WeeklyMealGeneratorModal
        isOpen={true}
        onClose={vi.fn()}
        profile={profile}
        onApplyWeeklyPlan={onApplyWeeklyPlan}
      />
    );

    const input = screen.getByTestId('input-weekly-available-ingredient');
    fireEvent.change(input, { target: { value: 'Espinafre, Abacate' } });
    fireEvent.click(screen.getByTestId('btn-add-weekly-ingredient'));

    fireEvent.click(screen.getByTestId('btn-generate-7day-plan'));

    await waitFor(() => {
      expect(screen.getByTestId('weekly-plan-preview')).toBeTruthy();
    });

    expect(screen.getByTestId('weekly-preview-day-Segunda-feira')).toBeTruthy();
    expect(screen.getByTestId('weekly-preview-day-Domingo')).toBeTruthy();

    fireEvent.click(screen.getByTestId('btn-apply-7day-plan'));
    expect(onApplyWeeklyPlan).toHaveBeenCalledTimes(1);

    const appliedPlanArg = onApplyWeeklyPlan.mock.calls[0][0] as MealPlan;
    expect(Object.keys(appliedPlanArg)).toHaveLength(7);
    expect(appliedPlanArg['Domingo'].meals.breakfast).toBeDefined();
    expect(appliedPlanArg['Domingo'].meals.lunch).toBeDefined();
    expect(appliedPlanArg['Domingo'].meals.dinner).toBeDefined();
  });
});
