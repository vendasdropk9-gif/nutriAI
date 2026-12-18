import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  filterPhotoAnalysisByRestrictions,
  isIngredientContainedInPhotoSet,
} from '../lib/photoRecipeFilter';
import { PhotoIngredientRecipeAnalyzer } from '../components/PhotoIngredientRecipeAnalyzer';
import * as geminiModule from '../lib/gemini';
import { UserProfile } from '../types';

describe('Photo ingredient exclusive recipe filtering engine', () => {
  it('enforces exclusive photo ingredients while allowing water/salt/pepper staples', () => {
    const allowedPhoto = ['tomate', 'abobrinha', 'grão-de-bico'];
    expect(isIngredientContainedInPhotoSet('2 tomates picados', allowedPhoto)).toBe(true);
    expect(isIngredientContainedInPhotoSet('100g de grão-de-bico cozido', allowedPhoto)).toBe(true);
    expect(isIngredientContainedInPhotoSet('Sal e água filtrada a gosto', allowedPhoto)).toBe(true);

    // Must reject ingredients not present in the photo
    expect(isIngredientContainedInPhotoSet('200g de peito de frango', allowedPhoto)).toBe(false);
    expect(isIngredientContainedInPhotoSet('100g de queijo parmesão', allowedPhoto)).toBe(false);
  });

  it('filters out detected photo items violating Vegan / Lactose-Free / Allergies and guarantees safe exclusive recipes', () => {
    const profile: UserProfile = {
      name: 'Clara',
      restrictions: ['Vegano', 'Sem Glúten'],
      allergies: ['amendoim'],
      goals: 'Saúde intestinal',
      equipment: [],
    };

    const detected = ['espinafre', 'tomate', 'grão-de-bico', 'peito de frango', 'amendoim'];
    const mockAiRecipes = [
      {
        name: 'Frango com Espinafre (violação vegana)',
        description: 'Violação de restrição',
        prepTime: '15 min',
        ingredients: ['200g de peito de frango', '100g de espinafre'],
        instructions: ['Grelhar'],
        nutrition: { calories: 320, protein: 35, carbs: 4, fat: 12 },
      },
      {
        name: 'Salada com Ingrediente Externo (violação exclusividade)',
        description: 'Tenta usar abacate não presente na foto',
        prepTime: '10 min',
        ingredients: ['100g de espinafre', '1 abacate'],
        instructions: ['Misturar'],
        nutrition: { calories: 250, protein: 4, carbs: 10, fat: 20 },
      },
      {
        name: 'Refogado Verde de Grão-de-bico e Tomate',
        description: '100% vegano e exclusivo da foto',
        prepTime: '15 min',
        ingredients: ['150g de grão-de-bico', '100g de espinafre', '2 tomates picados', 'Sal a gosto'],
        instructions: ['Refogar tudo por 10 minutos'],
        nutrition: { calories: 290, protein: 14, carbs: 36, fat: 5 },
      },
    ];

    const result = filterPhotoAnalysisByRestrictions(detected, mockAiRecipes, profile);

    expect(result.compatibleIngredients).toEqual(['espinafre', 'tomate', 'grão-de-bico']);
    expect(result.excludedRestrictedIngredients.map((e) => e.name)).toEqual([
      'peito de frango',
      'amendoim',
    ]);
    expect(result.recipes).toHaveLength(1);
    expect(result.recipes[0].name).toBe('Refogado Verde de Grão-de-bico e Tomate');
    expect(result.recipes[0].exclusiveToPhoto).toBe(true);
  });
});

describe('PhotoIngredientRecipeAnalyzer UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('analyzes an uploaded ingredient image, displays excluded restricted items, and saves an exclusive recipe', async () => {
    const onSaveRecipe = vi.fn();
    const profile: UserProfile = {
      name: 'Helena',
      restrictions: ['Sem Lactose'],
      allergies: ['camarão'],
      goals: 'Energia',
      equipment: [],
    };

    const spy = vi
      .spyOn(geminiModule, 'analyzeIngredientsPhotoForExclusiveRecipes')
      .mockResolvedValue({
        detectedIngredients: ['abacate', 'ovos', 'queijo minas', 'tomate'],
        compatibleIngredients: ['abacate', 'ovos', 'tomate'],
        excludedRestrictedIngredients: [
          { name: 'queijo minas', reason: 'Restrição Sem Lactose' },
        ],
        activeRestrictions: ['Sem Lactose'],
        allergies: ['camarão'],
        summaryMessage: 'Receitas geradas exclusivamente com abacate, ovos e tomate.',
        recipes: [
          {
            id: 'photo-rec-ui-1',
            name: 'Ovos Pochê com Abacate e Tomate',
            description: 'Feito 100% com os itens seguros da foto.',
            prepTime: '12 min',
            ingredients: ['2 ovos', '1/2 abacate', '1 tomate picado', 'Sal a gosto'],
            instructions: ['Prepare os ovos e sirva com abacate e tomate'],
            usedPhotoIngredients: ['ovos', 'abacate', 'tomate'],
            exclusiveToPhoto: true,
            nutrition: { calories: 340, protein: 16, carbs: 9, fat: 26 },
          },
        ],
      });

    // Mock FileReader cleanly for JSDOM
    class MockFileReader {
      result: string | null = null;
      onload: (() => void) | null = null;
      readAsDataURL() {
        this.result = 'data:image/jpeg;base64,ZmFrZUJhc2U2NA==';
        if (this.onload) this.onload();
      }
    }
    vi.stubGlobal('FileReader', MockFileReader as any);

    render(<PhotoIngredientRecipeAnalyzer profile={profile} onSaveRecipe={onSaveRecipe} />);

    expect(screen.getByTestId('photo-analyzer-active-allergies').textContent).toContain('camarão');

    const fileInput = screen.getByTestId('input-photo-ingredients-file');
    const mockFile = new File(['fake'], 'bancada.jpg', { type: 'image/jpeg' });
    fireEvent.change(fileInput, { target: { files: [mockFile] } });

    await waitFor(() => {
      expect(screen.getByTestId('photo-analysis-results')).toBeTruthy();
    });

    expect(spy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('photo-compatible-ingredients').textContent).toContain('abacate');
    expect(screen.getByTestId('photo-excluded-ingredients').textContent).toContain('queijo minas');
    expect(screen.getByTestId('photo-exclusive-recipes-list').textContent).toContain(
      'Ovos Pochê com Abacate e Tomate'
    );

    fireEvent.click(screen.getByTestId('btn-save-photo-recipe-photo-rec-ui-1'));
    expect(onSaveRecipe).toHaveBeenCalledTimes(1);
    expect(onSaveRecipe.mock.calls[0][0].name).toBe('Ovos Pochê com Abacate e Tomate');

    vi.unstubAllGlobals();
  });
});
