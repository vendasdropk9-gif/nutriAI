/**
 * NutriAI Advanced i18n Validation Script
 * Path: src/scripts/validate-i18n.ts
 * 
 * Compares translation files/bundles (pt-BR, en-US) to identify:
 * - Missing keys
 * - Structural inconsistencies (e.g., string vs nested object)
 * - Duplicate keys / malformed structure
 */

import * as fs from 'fs';
import * as path from 'path';
import { localesMap } from '../i18n/locales';

interface ValidationIssue {
  locale: string;
  type: 'missing' | 'structural' | 'duplicate' | 'copied' | 'residual';
  key: string;
  message: string;
}

const ALLOWED_IDENTICAL_VALUES = new Set([
  'nutriai', 'malu', 'chef malu', 'kiwify', 'paddle', 'kcal', 'km', 'kg', 'g', 'ml', 'l',
  'ok', 'email', 'e-mail', 'status', 'normal', 'menu', 'premium', 'pro', 'elite', 'plus',
  'vip', 'ai', 'ia', 'xp', 'pdf', 'csv', 'json', 'url', 'id', 'bmi', 'imc', 'water', 'faq',
  'online', 'offline', 'beta', 'app', 'pwa', 'gps', 'hiit', 'core', 'low carb', 'detox',
  'vegan', 'keto', 'google', 'apple', 'apple health', 'google health', 'google fit',
  'são paulo', 'português', 'english', 'r$', 'brl', 'usd', 'pix', '24/7', '360°', 'admin',
  'dashboard', 'nome', 'total', 'min', 'max', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom',
  'omega-3', 'vitamin a', 'vitamin b12', 'vitamin c', 'vitamin d', 'vitamin e', 'vitamin k',
  'fitness', 'wellness', 'coach', 'workout', 'cardio', 'endurance', 'smoothie', 'homus',
  'tofu', 'edamame', 'chia', 'quinoa', 'granola', 'kefir', 'kombucha', 'matcha', 'miso',
  'tempeh', 'tahini', 'curry', 'pesto', 'wrap', 'bowls', 'bowl', 'light', 'zero', 'fit',
  'plus', 'extra', 'super', 'mega', 'ultra', 'basic', 'start', 'essencial', 'essential',
  'auto', 'manual', 'sim', 'não', 'yes', 'no', 'x', 'px', 'cm', 'mm', 'mg', 'mcg', 'bpm',
  'mmhg', 'mg/dl', 'h', 's', 'm', 'd', 'w', 'y', 'nutriai pro', 'nutriai elite', 'nutriai essential'
]);

const BANNED_RESIDUAL_UI_PATTERNS: Array<{ label: string; regex: RegExp; files?: 'all' | 'pt-locale' | 'html' }> = [
  { label: 'Hardcoded Splash title "Clique para pular"', regex: /title="Clique para pular"/ },
  { label: 'PT residual "Abrir HabitTracker"', regex: /Abrir HabitTracker/ },
  { label: 'PT residual "Falar com a Malu (Mic)"', regex: /Falar com a Malu \(Mic\)/ },
  { label: 'PT residual "Modo Coach"', regex: /Modo Coach\b/ },
  { label: 'PT residual "NutriAI Coach 360°"', regex: /NutriAI Coach 360°/ },
  { label: 'PT residual "NutriCoach IA"', regex: /NutriCoach IA/ },
  { label: 'PT residual "Scanner de Prato"', regex: /Scanner de Prato/ },
  { label: 'PT residual "Marketplace Orgânico"', regex: /Marketplace Orgânico/ },
  { label: 'PT residual "Distribuição de Tags"', regex: /Distribuição de Tags/ },
  { label: 'PT residual "Toast de Abacate"', regex: /Toast de Abacate/ },
  { label: 'PT residual "Sobremesas Fit"', regex: /Sobremesas Fit/ },
  { label: 'PT residual "Deixe seu Feedback"', regex: /Deixe seu [Ff]eedback/ },
  { label: 'PT residual "Timelapse 3D"', regex: /Timelapse 3D/ },
  { label: 'PT residual "Abrir Personal Trainer"', regex: /Abrir Personal Trainer/ },
  { label: 'Internal label "Firestore Conectado"', regex: /Firestore Conectado/ },
  { label: 'Internal label "Desabilitado no Firestore"', regex: /Desabilitado no Firestore/ },
  { label: 'Internal label "usePantrySpoilageChecker" in UI/speech', regex: /Alert[a]? do usePantrySpoilageChecker/i },
  { label: 'Internal identifier "intakeLogs" in locale copy', regex: /\bintakeLogs\b/, files: 'pt-locale' },
  { label: 'Internal identifier "hydrationLogs" in locale copy', regex: /\bhydrationLogs\b/, files: 'pt-locale' },
  { label: 'HTML lang="en" default instead of pt-BR', regex: /<html\s+lang="en">/i, files: 'html' },
  { label: 'Technical badge "RECHARTS • 7 DIAS"', regex: /RECHARTS\s*[•·-]\s*7\s*DIAS/i },
  { label: 'Technical badge "GEMINI API • DESPENSA"', regex: /Gemini API\s*[•·-]\s*Despensa/i },
  { label: 'Technical copy "Gere com a Gemini API"', regex: /Gere com a Gemini API/i },
  { label: 'PT residual "Coach de Energia"', regex: /Coach de Energia/i },
  { label: 'Internal identifier "Calorias (intakeLogs)"', regex: /Calorias\s*\(intakeLogs\)/i },
  { label: 'PT residual "Intake vs Meta"', regex: /Intake vs Meta/i },
  { label: 'PT residual "Nenhuma tag encontrada"', regex: /Nenhuma tag encontrada/i },
  { label: 'PT residual "Receitas Rápidas & Fit"', regex: /Receitas Rápidas & Fit/i },
  { label: 'PT residual "Data Range" badge', regex: />\s*Data Range\s*</ },
  { label: 'PT residual "Exportar Histórico de Logs"', regex: /Exportar Histórico de Logs/ },
  { label: 'PT residual "Manter Streak no Habit Tracker"', regex: /Manter Streak no Habit Tracker/ },
  { label: 'PT residual "AvatarID Preferido"', regex: /AvatarID Preferido/ },
  { label: 'PT residual "AvatarID Ativo:"', regex: /AvatarID Ativo:/ },
  { label: 'Hardcoded alt "Malu Avatar Preview"', regex: /alt="Malu Avatar Preview"/ },
  { label: 'PT residual "Enviar Foto do Dispositivo (Upload)"', regex: /Enviar Foto do Dispositivo \(Upload\)/ },
  { label: 'PT residual "Testar Push"', regex: /['"]Testar Push['"]/ },
  { label: 'PT residual "Tour Intro.js"', regex: /Tour Intro\.js/ },
  { label: 'Technical label "SYS.ANATOMY//01"', regex: /SYS\.ANATOMY\/\/01/ },
  { label: 'Technical label "Shader Dinâmico R3F"', regex: /Shader Dinâmico R3F/ },
  { label: 'Technical label "Análise Recharts 30 Dias"', regex: /Análise Recharts 30 Dias/ },
  { label: 'PT residual "Horários Customizados"', regex: /Horários Customizados/ },
  { label: 'PT residual "Offset Pós-Nascer"', regex: /Offset Pós-Nascer/ },
  { label: 'PT residual "Testar Push Circadiano"', regex: /Testar Push Circadiano/ },
  { label: 'PT residual "cards de anúncio"', regex: /cards de anúncio/i },
  { label: 'PT residual "via Google Account"', regex: /(?:calorias|passos|conta|sincroniz\w+)\s+via\s+Google\s+Account/i },
  { label: 'Technical badge "OAuth2 & Sync"', regex: />\s*OAuth2 & Sync\s*</ },
  { label: 'Technical label "Live Telemetry" bare JSX', regex: />\s*Live Telemetry\s*</ },
  { label: 'Technical label "Anatomia PBR"', regex: /Anatomia PBR/ },
  { label: 'PT residual "Progresso para Level"', regex: /Progresso para Level/ },
  { label: 'Technical label "Service Worker • Push Scheduler"', regex: /Service Worker\s*[•·-]\s*Push Scheduler/ },
  { label: 'Technical label "Powered by Browser Web Speech Synthesis API"', regex: /Powered by Browser Web Speech Synthesis API/ },
  { label: 'PT residual "Cardio Waveform Live Telemetry"', regex: /Cardio Waveform Live Telemetry/ },
  { label: 'PT residual "Abrir Marketplace"', regex: /Abrir Marketplace/ },
  { label: 'PT residual "scoop" in Portuguese text', regex: /\b\d*\s*scoop\s+de\b|\bscoop\s*\(\d+g\)[^'"\n]*(?:Proteína|Síntese)/i },
  { label: 'PT residual "Ingestão ... vs ... Meta"', regex: /Ingestão\s+(?:Diária|Semanal)\s+vs\.?/i },
  { label: 'PT residual "Meta vs. Consumido"', regex: /Meta\s+vs\.?\s+Consumido/i },
  { label: 'PT residual "Comparador (A vs B)"', regex: /Comparad\w*\s*\(A\s+vs\.?\s+B\)|Comparar no Gráfico\s*\(A\s+vs\.?\s+B\)/i },
  { label: 'PT residual "Antes vs. Hoje"', regex: /Antes\s+vs\.?\s+Hoje/i },
  { label: 'PT residual "Frequência de Compra vs."', regex: /Frequência de Compra\s+vs\.?/i },
  { label: 'PT residual "Correlação ... vs ..."', regex: /Correlação[^'"\n]{1,40}\s+vs\.?\s+/i },
  { label: 'PT residual "Status Atual"', regex: /Status Atual/i },
  { label: 'PT residual "status": "Status" in pt-BR locale', regex: /"status":\s*"Status"/, files: 'pt-locale' },
  { label: 'PT residual "current_status": "Status Atual" in pt-BR locale', regex: /"current_status":\s*"Status Atual"/, files: 'pt-locale' },
];

function collectSourceFiles(dir: string, exts: string[]): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (['node_modules', 'dist', '.git', '__tests__'].includes(entry.name)) continue;
      out.push(...collectSourceFiles(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

function flattenKeys(obj: any, prefix = ''): Record<string, string> {
  const result: Record<string, string> = {};
  if (!obj || typeof obj !== 'object') return result;

  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      Object.assign(result, flattenKeys(value, fullKey));
    } else {
      result[fullKey] = String(value);
    }
  }
  return result;
}

export function validateI18n(): boolean {
  console.info('🔍 [NutriAI i18n Validator] Starting comprehensive validation across pt-BR and en-US...');

  const targetLocales = ['pt-BR', 'en-US'];
  const referenceLocale = 'pt-BR';
  const refBundle = localesMap[referenceLocale];
  const enBundle = localesMap['en-US'];

  if (!refBundle) {
    console.error(`❌ Reference locale '${referenceLocale}' not found.`);
    return false;
  }

  const refFlat = flattenKeys(refBundle);
  const enFlat = enBundle ? flattenKeys(enBundle) : {};
  const refKeys = Object.keys(refFlat);
  const issues: ValidationIssue[] = [];
  const copiedWarnings: string[] = [];

  for (const loc of targetLocales) {
    const bundle = localesMap[loc];
    if (!bundle) {
      issues.push({
        locale: loc,
        type: 'missing',
        key: 'GLOBAL',
        message: `Translation bundle for '${loc}' could not be loaded.`
      });
      continue;
    }

    const locFlat = flattenKeys(bundle);
    const locKeys = Object.keys(locFlat);

    // 1. Check for missing keys (pt-BR -> target)
    for (const key of refKeys) {
      if (locFlat[key] === undefined) {
        issues.push({
          locale: loc,
          type: 'missing',
          key,
          message: `Key '${key}' is present in ${referenceLocale} but missing in ${loc}.`
        });
      }
    }

    // 2. Check reverse parity (target -> pt-BR)
    if (loc !== referenceLocale) {
      for (const key of locKeys) {
        if (refFlat[key] === undefined) {
          issues.push({
            locale: referenceLocale,
            type: 'missing',
            key,
            message: `Key '${key}' is present in ${loc} but missing in ${referenceLocale}.`
          });
        }
      }
    }

    // 3. Check for duplicate keys in raw JSON files if they exist
    const jsonPath = path.resolve(process.cwd(), `src/locales/${loc}/common.json`);
    if (fs.existsSync(jsonPath)) {
      try {
        const rawContent = fs.readFileSync(jsonPath, 'utf-8');
        const keyMatches = rawContent.match(/"([^"]+)"\s*:/g);
        if (keyMatches) {
          const seen = new Set<string>();
          for (const kMatch of keyMatches) {
            if (seen.has(kMatch)) {
              issues.push({
                locale: loc,
                type: 'duplicate',
                key: kMatch,
                message: `Potential duplicate key definition found in ${jsonPath}: ${kMatch}`
              });
            }
            seen.add(kMatch);
          }
        }
      } catch (err) {
        // Ignore json read errors if using ts bundles
      }
    }
  }

  // 4. Warn on suspicious identical PT == EN values (likely untranslated copy)
  for (const key of refKeys) {
    const ptVal = (refFlat[key] || '').trim();
    const enVal = (enFlat[key] || '').trim();
    if (!ptVal || !enVal) continue;
    const low = ptVal.toLowerCase();
    if (ptVal === enVal && ptVal.length > 3 && !ALLOWED_IDENTICAL_VALUES.has(low) && /[a-zA-Z]{4,}/.test(ptVal) && !/^[\d\s.,:/+%()-]+$/.test(ptVal)) {
      copiedWarnings.push(`${key}: "${ptVal}"`);
    }
  }

  // 5. Scan source files for banned residual UI strings
  const root = process.cwd();
  const componentFiles = [
    ...collectSourceFiles(path.join(root, 'src/components'), ['.tsx', '.ts']),
    ...collectSourceFiles(path.join(root, 'src/lib'), ['.tsx', '.ts']),
    ...collectSourceFiles(path.join(root, 'src/data'), ['.tsx', '.ts']),
  ];
  const appFile = path.join(root, 'src/App.tsx');
  if (fs.existsSync(appFile)) componentFiles.push(appFile);
  const ptLocaleFiles = collectSourceFiles(path.join(root, 'src/locales/pt-BR'), ['.json']);
  const htmlFile = path.join(root, 'index.html');

  const scanFile = (filePath: string, category: 'all' | 'pt-locale' | 'html') => {
    const content = fs.readFileSync(filePath, 'utf-8');
    const rel = path.relative(root, filePath);
    for (const rule of BANNED_RESIDUAL_UI_PATTERNS) {
      if (rule.files && rule.files !== category) continue;
      if (!rule.files && category !== 'all' && category !== 'pt-locale') continue;
      if (rule.regex.test(content)) {
        issues.push({
          locale: category === 'html' ? 'index.html' : 'pt-BR/en-US',
          type: 'residual',
          key: rel,
          message: `Detected banned residual in ${rel}: ${rule.label}`
        });
      }
    }
  };

  for (const f of componentFiles) scanFile(f, 'all');
  for (const f of ptLocaleFiles) scanFile(f, 'pt-locale');
  if (fs.existsSync(htmlFile)) scanFile(htmlFile, 'html');

  console.info('\n============================================================');
  console.info('📋 NUTRIAI i18n VALIDATION REPORT');
  console.info('============================================================');
  console.info(`Reference Locale: ${referenceLocale} (${refKeys.length} keys)`);
  console.info(`Target Locale: en-US (${Object.keys(enFlat).length} keys)`);
  console.info(`Residual UI Checks: ${BANNED_RESIDUAL_UI_PATTERNS.length} rules across ${componentFiles.length + ptLocaleFiles.length + 1} files`);
  console.info(`Identical PT=EN Warnings: ${copiedWarnings.length}`);
  console.info(`Total Blocking Issues Detected: ${issues.length}`);
  console.info('============================================================\n');

  if (copiedWarnings.length > 0 && copiedWarnings.length <= 40) {
    console.info(`ℹ️ Identical PT=EN review items (${copiedWarnings.length}):`);
    copiedWarnings.slice(0, 15).forEach((w) => console.info(`  - ${w}`));
    if (copiedWarnings.length > 15) {
      console.info(`  ... and ${copiedWarnings.length - 15} more.`);
    }
    console.info('');
  }

  if (issues.length > 0) {
    console.warn('⚠️ Issues found:');
    issues.forEach((issue, idx) => {
      console.warn(`  ${idx + 1}. [${issue.locale}] (${issue.type.toUpperCase()}) ${issue.key}: ${issue.message}`);
    });
    console.error('\n❌ i18n validation failed due to translation inconsistencies or residual leaks.');
    return false;
  } else {
    console.info('🎉 Success! Bidirectional parity (pt-BR <-> en-US) and residual UI checks passed with 0 blocking issues.');
    return true;
  }
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('validate-i18n.ts')) {
  const success = validateI18n();
  process.exit(success ? 0 : 1);
}
