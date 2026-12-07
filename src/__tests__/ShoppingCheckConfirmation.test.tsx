import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { AnimatedShoppingCheckmark } from '../components/AnimatedShoppingCheckmark';
import { ShoppingListView } from '../components/ShoppingListView';
import { LanguageProvider } from '../contexts/LanguageContext';
import { normalizeConsolidationKey } from '../lib/weeklyShoppingConsolidator';
import { MealPlan } from '../types';
import { playSfx, vibrate } from '../lib/sensory';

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
        id: 'b1',
        name: 'Omelete de Espinafre',
        description: 'Café proteico',
        ingredients: ['3 ovos', '50g de espinafre'],
        instructions: ['Bater ovos e cozinhar'],
        prepTime: '10 min',
        nutrition: { calories: 320, protein: 22, carbs: 4, fat: 24 },
      },
      lunch: {
        id: 'l1',
        name: 'Frango com Tomate',
        description: 'Almoço equilibrado',
        ingredients: ['200g de peito de frango', '2 tomates'],
        instructions: ['Grelhar frango'],
        prepTime: '20 min',
        nutrition: { calories: 450, protein: 46, carbs: 10, fat: 12 },
      },
    },
  },
};

describe('Shopping List Animated Checkmark Confirmation', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders unchecked ring and animates checkmark + ripple confirmation ring when checked', () => {
    const { rerender } = render(
      <AnimatedShoppingCheckmark checked={false} justConfirmed={false} itemKey="ovo" />
    );

    const badge = screen.getByTestId('animated-checkmark-ovo');
    expect(badge.getAttribute('data-checked')).toBe('false');
    expect(badge.getAttribute('data-just-confirmed')).toBe('false');
    expect(screen.queryByTestId('checkmark-ripple-ovo')).toBeNull();

    rerender(<AnimatedShoppingCheckmark checked={true} justConfirmed={true} itemKey="ovo" />);

    expect(badge.getAttribute('data-checked')).toBe('true');
    expect(badge.getAttribute('data-just-confirmed')).toBe('true');
    expect(screen.getByTestId('checkmark-ripple-ovo')).toBeTruthy();
    expect(badge.querySelector('svg path')).toBeTruthy();
  });

  it('triggers animated checkmark confirmation, progress feedback, and success SFX when checking consolidated items', () => {
    vi.useFakeTimers();

    render(
      <LanguageProvider>
        <ShoppingListView mealPlan={testMealPlan} />
      </LanguageProvider>
    );

    const chickenKey = normalizeConsolidationKey('Peito de frango');
    const chickenToggle = screen.getByTestId(`shopping-item-toggle-${chickenKey}`);
    const chickenCheckmark = screen.getByTestId(`animated-checkmark-${chickenKey}`);

    expect(chickenToggle.getAttribute('aria-pressed')).toBe('false');
    expect(chickenCheckmark.getAttribute('data-checked')).toBe('false');

    // Mark "Peito de frango" as acquired
    fireEvent.click(chickenToggle);

    expect(chickenToggle.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId(`animated-checkmark-${chickenKey}`).getAttribute('data-checked')).toBe('true');
    expect(screen.getByTestId(`animated-checkmark-${chickenKey}`).getAttribute('data-just-confirmed')).toBe('true');
    expect(screen.getByTestId(`checkmark-ripple-${chickenKey}`)).toBeTruthy();
    expect(screen.getByTestId(`item-confirm-feedback-${chickenKey}`)).toBeTruthy();
    expect(screen.getByTestId('shopping-progress-confirm-status')).toBeTruthy();
    expect(playSfx).toHaveBeenCalledWith('success');
    expect(vibrate).toHaveBeenCalledWith([12, 24]);

    // After confirmation window (~950ms + 180ms exit), transient burst settles while checked state remains
    act(() => {
      vi.advanceTimersByTime(960);
    });
    act(() => {
      vi.advanceTimersByTime(400);
    });

    expect(screen.getByTestId(`animated-checkmark-${chickenKey}`).getAttribute('data-checked')).toBe('true');
    expect(screen.getByTestId(`animated-checkmark-${chickenKey}`).getAttribute('data-just-confirmed')).toBe('false');
    expect(screen.queryByTestId(`item-confirm-feedback-${chickenKey}`)).toBeNull();

    // Unchecking returns cleanly to unchecked ring with subtle tap feedback
    fireEvent.click(chickenToggle);
    expect(chickenToggle.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId(`animated-checkmark-${chickenKey}`).getAttribute('data-checked')).toBe('false');
    expect(playSfx).toHaveBeenLastCalledWith('tap');
  });
});
