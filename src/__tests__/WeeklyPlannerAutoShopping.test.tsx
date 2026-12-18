import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { WeeklyMealGeneratorModal } from '../components/WeeklyMealGeneratorModal';
import { ShoppingListView } from '../components/ShoppingListView';
import { LanguageProvider } from '../contexts/LanguageContext';
import { SHOPPING_HAVE_AT_HOME_KEY } from '../lib/weeklyShoppingConsolidator';
import { UserProfile } from '../types';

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

describe('7-Day Weekly Planner Auto Consolidated Shopping & Stock Removal', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('automatically generates consolidated shopping list inside WeeklyMealGeneratorModal and allows removing items already in stock', async () => {
    const onApplyWeeklyPlan = vi.fn();
    const profile: UserProfile = {
      name: 'Mariana',
      restrictions: [],
      allergies: [],
      goals: 'Equilíbrio alimentar',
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

    fireEvent.click(screen.getByTestId('btn-generate-7day-plan'));

    await waitFor(() => {
      expect(screen.getByTestId('weekly-auto-consolidated-shopping')).toBeTruthy();
    });

    const countsBefore = screen.getByTestId('weekly-shopping-counts').textContent || '';
    expect(countsBefore).toContain('0 removidos (em estoque)');

    // Click the first "Já tenho" removal button in the auto-generated consolidated list
    const stockButtons = screen.getAllByTestId(/^btn-weekly-stock-toggle-/);
    expect(stockButtons.length).toBeGreaterThan(2);
    const firstBtn = stockButtons[0];
    const itemTestId = firstBtn.getAttribute('data-testid')!.replace('btn-weekly-stock-toggle-', '');

    fireEvent.click(firstBtn);

    // Item is removed from active buy list and counted under removed in stock
    const countsAfter = screen.getByTestId('weekly-shopping-counts').textContent || '';
    expect(countsAfter).toContain('1 removidos (em estoque)');
    expect(screen.queryByTestId(`weekly-shopping-item-${itemTestId}`)).toBeNull();

    // Persist map in localStorage for ShoppingListView synchronization
    const savedHaveMap = JSON.parse(localStorage.getItem(SHOPPING_HAVE_AT_HOME_KEY) || '{}');
    expect(savedHaveMap[itemTestId]).toBe(true);

    // Can restore removed item if needed
    fireEvent.click(screen.getByTestId('btn-toggle-removed-stock'));
    expect(screen.getByTestId(`weekly-shopping-item-${itemTestId}`)).toBeTruthy();
    fireEvent.click(screen.getByTestId(`btn-weekly-stock-toggle-${itemTestId}`));
    expect(screen.getByTestId('weekly-shopping-counts').textContent).toContain('0 removidos (em estoque)');

    // Re-remove before applying so ShoppingListView shows hide-stock filter
    fireEvent.click(screen.getByTestId(`btn-weekly-stock-toggle-${itemTestId}`));
    fireEvent.click(screen.getByTestId('btn-apply-7day-plan'));
    expect(onApplyWeeklyPlan).toHaveBeenCalledTimes(1);

    const appliedMealPlan = onApplyWeeklyPlan.mock.calls[0][0];
    render(
      <LanguageProvider>
        <ShoppingListView mealPlan={appliedMealPlan} />
      </LanguageProvider>
    );

    expect(screen.getByTestId('weekly-consolidation-summary')).toBeTruthy();
    expect(screen.getByTestId('btn-hide-stock-from-list')).toBeTruthy();
    fireEvent.click(screen.getByTestId('btn-hide-stock-from-list'));
    expect(screen.queryByTestId(`shopping-row-${itemTestId}`)).toBeNull();
  });
});
