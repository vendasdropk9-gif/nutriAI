import { describe, it, expect, beforeEach } from 'vitest';
import {
  parseWeightInput,
  parseHeightInput,
  parseAgeInput,
  buildLocalFallbackMasterPlan,
} from '../lib/nutritionGoals';
import {
  MUSCLE_GROUPS_CONFIG,
  getExercisesByCategory,
  normalizeMuscleGroupCategory,
} from '../data/exerciseDatabase';
import { resolveAutoLocale } from '../lib/speech';
import { PLAN_AI_LIMITS } from '../lib/entitlements';

describe('NutriAI Fix Round Regressions', () => {
  describe('1) Pós-cadastro & Inputs pt-BR com vírgula decimal', () => {
    it('aceita vírgula decimal e ponto em peso', () => {
      expect(parseWeightInput('80,5')).toBe(80.5);
      expect(parseWeightInput('72.3')).toBe(72.3);
      expect(parseWeightInput('19')).toBeNull();
      expect(parseWeightInput('abc')).toBeNull();
    });

    it('aceita altura em metros com vírgula/ponto ou em centímetros', () => {
      expect(parseHeightInput('1,70')).toBe(170);
      expect(parseHeightInput('1.75')).toBe(175);
      expect(parseHeightInput('170')).toBe(170);
      expect(parseHeightInput('50')).toBeNull();
    });

    it('valida idade inteira entre 12 e 120 anos', () => {
      expect(parseAgeInput('28')).toBe(28);
      expect(parseAgeInput('10')).toBeNull();
      expect(parseAgeInput('28.5')).toBeNull();
    });

    it('gera plano mestre local completo como fallback quando a IA falha/expira', () => {
      const plan = buildLocalFallbackMasterPlan({
        name: 'Teste',
        weight: 80.5,
        height: 170,
        age: 32,
        goals: 'Perder peso',
        goalType: 'perder',
        activityLevel: 'moderado',
        bodyType: 'Mesomorfo',
        metabolism: 'Moderado',
        restrictions: [],
        allergies: [],
        favorites: [],
        cart: [],
      } as any);

      expect(plan.dailyCalories).toBeGreaterThanOrEqual(1200);
      expect(plan.macros.protein).toBeGreaterThan(80);
      expect(plan.workoutFocus.length).toBeGreaterThan(30);
      expect(plan.nutritionFocus.length).toBeGreaterThan(30);
      expect(plan.adaptiveNotes.length).toBeGreaterThan(30);
    });
  });

  describe('2) Chips de grupos musculares & base de exercícios', () => {
    it('possui exercícios para todos os 10 grupos musculares', () => {
      expect(MUSCLE_GROUPS_CONFIG).toHaveLength(10);
      for (const group of MUSCLE_GROUPS_CONFIG) {
        const list = getExercisesByCategory(group.id);
        expect(list.length, `Grupo ${group.id} deve ter exercícios`).toBeGreaterThan(0);
        for (const ex of list) {
          expect(ex.primaryMuscles.length).toBeGreaterThan(0);
        }
      }
    });

    it('normaliza aliases em português com e sem acento', () => {
      expect(normalizeMuscleGroupCategory('ombros')).toBe('shoulders');
      expect(normalizeMuscleGroupCategory('Peito')).toBe('chest');
      expect(normalizeMuscleGroupCategory('Bíceps')).toBe('biceps');
      expect(normalizeMuscleGroupCategory('Tríceps')).toBe('triceps');
      expect(normalizeMuscleGroupCategory('Glúteos')).toBe('glutes');
      expect(normalizeMuscleGroupCategory('Abdômen')).toBe('core');
      expect(getExercisesByCategory('glúteos').length).toBeGreaterThan(0);
      expect(getExercisesByCategory('abdomen').length).toBeGreaterThan(0);
    });
  });

  describe('3) Voz natural da Malu em pt-BR por padrão', () => {
    beforeEach(() => {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem('nutriai_language');
        localStorage.removeItem('i18nextLng');
      }
    });

    it('resolve para pt-BR quando não há idioma explícito ou salvo', () => {
      expect(resolveAutoLocale('pt-BR')).toBe('pt-BR');
      expect(resolveAutoLocale('pt')).toBe('pt-BR');
      expect(resolveAutoLocale('en-US')).toBe('en-US');
      expect(resolveAutoLocale('es-ES')).toBe('pt-BR');
    });
  });

  describe('4) Invariantes de planos e limites de IA preservados', () => {
    it('mantém cotas por plano intactas', () => {
      expect(PLAN_AI_LIMITS.free.hasPlateAnalyzer).toBe(false);
      expect(PLAN_AI_LIMITS.essencial.hasPlateAnalyzer).toBe(false);
      expect(PLAN_AI_LIMITS.pro.hasPlateAnalyzer).toBe(true);
      expect(PLAN_AI_LIMITS.pro.plateAnalyzerPhotosPerMonth).toBe(60);
      expect(PLAN_AI_LIMITS.elite.hasPlateAnalyzer).toBe(true);
      expect(PLAN_AI_LIMITS.elite.plateAnalyzerPhotosPerMonth).toBe(200);
    });
  });

  describe('5) Serverless /api/tts & /api/gemini sem Supabase e erro controlado sem GEMINI_API_KEY', () => {
    function createMockRes() {
      const headers: Record<string, string> = {};
      const state: { statusCode: number; body: any } = { statusCode: 200, body: null };
      const res: any = {
        setHeader: (k: string, v: string) => {
          headers[k] = v;
        },
        status: (code: number) => {
          state.statusCode = code;
          return res;
        },
        json: (payload: any) => {
          state.body = payload;
          return res;
        },
        end: () => res,
      };
      return { res, state, headers };
    }

    it('importa e executa /api/tts e /api/gemini mesmo sem variáveis do Supabase e sem GEMINI_API_KEY (JSON controlado)', async () => {
      const savedEnv = { ...process.env };
      try {
        delete process.env.SUPABASE_URL;
        delete process.env.VITE_SUPABASE_URL;
        delete process.env.SUPABASE_ANON_KEY;
        delete process.env.VITE_SUPABASE_ANON_KEY;
        delete process.env.SUPABASE_SERVICE_ROLE_KEY;
        delete process.env.GEMINI_API_KEY;
        delete process.env.API_KEY;
        delete process.env.VITE_GEMINI_API_KEY;
        delete process.env.VITE_API_KEY;
        delete process.env.GOOGLE_API_KEY;
        delete process.env.GOOGLE_GENAI_API_KEY;
        delete process.env.VITE_GOOGLE_API_KEY;
        delete process.env.NEXT_PUBLIC_GEMINI_API_KEY;

        const { default: ttsHandler } = await import('../../api/tts.js');
        const { default: geminiHandler } = await import('../../api/gemini.js');
        const { searchScientificLibrary } = await import('../lib/libraryController.js');

        // Mesmo se SUPABASE_URL vier inválida, não pode quebrar
        process.env.SUPABASE_URL = 'not-a-valid-url';
        process.env.VITE_SUPABASE_URL = 'invalid-url';
        expect(await searchScientificLibrary('proteína')).toEqual([]);

        const ttsMock = createMockRes();
        await ttsHandler({ method: 'POST', body: { text: 'Olá, tudo bem?' }, headers: {} }, ttsMock.res);
        expect(ttsMock.state.statusCode).toBe(503);
        expect(ttsMock.state.body.success).toBe(false);
        expect(ttsMock.state.body.code).toBe('GEMINI_API_KEY_MISSING');
        expect(ttsMock.state.body.error).toMatch(/GEMINI_API_KEY/i);

        const geminiMock = createMockRes();
        await geminiHandler({ method: 'POST', body: { functionName: 'generateSingleTip', args: ['pt-BR'] }, headers: {} }, geminiMock.res);
        expect(geminiMock.state.statusCode).toBe(503);
        expect(geminiMock.state.body.fallback).toBe(true);
        expect(geminiMock.state.body.code).toBe('GEMINI_API_KEY_MISSING');
      } finally {
        process.env = savedEnv;
      }
    });

    it('carrega src/lib/supabase mesmo com VITE_SUPABASE_URL inválida sem lançar Invalid supabaseUrl', async () => {
      const prevUrl = process.env.VITE_SUPABASE_URL;
      process.env.VITE_SUPABASE_URL = 'not-a-url';
      try {
        const mod = await import('../lib/supabase.js');
        expect(mod.supabase).toBeDefined();
        expect(typeof mod.isSupabaseConfigured).toBe('boolean');
      } finally {
        if (prevUrl === undefined) delete process.env.VITE_SUPABASE_URL;
        else process.env.VITE_SUPABASE_URL = prevUrl;
      }
    });
  });
});
