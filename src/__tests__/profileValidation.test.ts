import { describe, expect, it } from 'vitest';
import {
  isValidAge,
  isValidHeight,
  isValidWeight,
  prepareProfileListsForDisplay,
} from '../lib/profileValidation';
import { calculateUnifiedDailyGoals, hasConfiguredPersonalization } from '../lib/nutritionGoals';
import type { UserProfile } from '../types';

describe('profile validation and display guards', () => {
  it('rejects implausible height, weight, and age without changing the saved values', () => {
    expect(isValidHeight(233)).toBe(false);
    expect(isValidWeight(20)).toBe(false);
    expect(isValidAge(121)).toBe(false);
    expect(isValidHeight(175)).toBe(true);
    expect(isValidWeight(72.5)).toBe(true);
    expect(isValidAge(30)).toBe(true);
  });

  it('uses neutral default biometrics instead of implausible saved measurements', () => {
    const invalidSaved = calculateUnifiedDailyGoals({ height: 233 });
    const noMeasurements = calculateUnifiedDailyGoals({});
    expect(invalidSaved).toEqual(noMeasurements);
  });

  it('deduplicates display lists and flags incompatible vegan preferences', () => {
    const displayed = prepareProfileListsForDisplay(
      ['Vegano', 'Sem lactose'],
      ['sem Lactose', 'Ovos']
    );

    expect(displayed.restrictions).toEqual(['Vegano', 'Sem lactose']);
    expect(displayed.allergies).toEqual(['Ovos']);
    expect(displayed.needsReview).toBe(true);
  });

  it('does not request review for distinct, compatible entries', () => {
    expect(prepareProfileListsForDisplay(['Vegetariano'], ['Amendoim']).needsReview).toBe(false);
  });
});

describe('Chef Malu personalization guard', () => {
  it('opens the Chef for an existing plan despite incomplete biometrics or onboarding flags', () => {
    const existingProfile: UserProfile = {
      name: 'Pessoa existente',
      restrictions: [],
      allergies: [],
      goals: 'Ganhar massa',
      goalType: 'ganhar',
      equipment: [],
      height: 233,
      gender: '',
      onboardingCompleted: false,
      personalizationCompleted: false,
      dailyGoals: { kcal: 3657, proteinG: 150, waterMl: 2500 },
    };

    expect(hasConfiguredPersonalization(existingProfile)).toBe(true);
  });

  it('recognizes saved plans or completed profile selections', () => {
    expect(hasConfiguredPersonalization({
      masterPlan: {
        dailyCalories: 1800,
        macros: { protein: 120, carbs: 200, fat: 60 },
        workoutFocus: 'strength',
        nutritionFocus: 'balanced',
        adaptiveNotes: '',
      },
    })).toBe(true);
    expect(hasConfiguredPersonalization({ bodyType: 'Mesomorfo', metabolism: 'Moderado' })).toBe(true);
  });

  it('does not treat empty plan objects as completed personalization', () => {
    expect(hasConfiguredPersonalization({
      masterPlan: {
        dailyCalories: 0,
        macros: { protein: 0, carbs: 0, fat: 0 },
        workoutFocus: '',
        nutritionFocus: '',
        adaptiveNotes: '',
      },
      mealPlan: {},
    })).toBe(false);
  });

  it('treats a paid plan and an explicitly completed onboarding as configured', () => {
    expect(hasConfiguredPersonalization({ planLevel: 'pro' })).toBe(true);
    expect(hasConfiguredPersonalization({ onboardingCompleted: true })).toBe(true);
  });
});
