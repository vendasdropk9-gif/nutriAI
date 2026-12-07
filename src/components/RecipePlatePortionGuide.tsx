import React, { useMemo, useState } from 'react';
import { UtensilsCrossed, Target, Sparkles } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { UserProfile } from '../types';
import { useTranslation } from '../contexts/LanguageContext';
import { playSfx } from '../lib/sensory';
import {
  computeIdealPlatePlan,
  resolveStoredUserProfile,
  PlateZoneKey,
  PlateRecipeNutrition,
} from '../lib/platePortionEngine';

export interface RecipePlatePortionGuideProps {
  profile?: UserProfile | null;
  nutrition?: PlateRecipeNutrition | null;
  mealName?: string;
  compact?: boolean;
  className?: string;
  testIdPrefix?: string;
}

function polarToCartesian(cx: number, cy: number, radius: number, angleInDegrees: number) {
  const angleInRadians = ((angleInDegrees - 90) * Math.PI) / 180.0;
  return {
    x: cx + radius * Math.cos(angleInRadians),
    y: cy + radius * Math.sin(angleInRadians),
  };
}

function describePlateSector(
  cx: number,
  cy: number,
  radius: number,
  startAngle: number,
  endAngle: number
): string {
  const start = polarToCartesian(cx, cy, radius, endAngle);
  const end = polarToCartesian(cx, cy, radius, startAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';

  return [
    'M',
    cx,
    cy,
    'L',
    start.x.toFixed(2),
    start.y.toFixed(2),
    'A',
    radius,
    radius,
    0,
    largeArcFlag,
    0,
    end.x.toFixed(2),
    end.y.toFixed(2),
    'Z',
  ].join(' ');
}

const ZoneVectorIllustration: React.FC<{
  zone: PlateZoneKey;
  x: number;
  y: number;
  color: string;
}> = ({ zone, x, y, color }) => {
  if (zone === 'vegetables') {
    return (
      <g transform={`translate(${x}, ${y})`} aria-hidden="true">
        <circle cx="-7" cy="-4" r="6.5" fill={color} fillOpacity="0.28" stroke={color} strokeWidth="1.4" />
        <circle cx="5" cy="-5" r="7" fill={color} fillOpacity="0.32" stroke={color} strokeWidth="1.4" />
        <circle cx="0" cy="-10" r="6" fill={color} fillOpacity="0.35" stroke={color} strokeWidth="1.4" />
        <path
          d="M-3 2 L-1 11 L3 11 L4 2 Z"
          fill={color}
          fillOpacity="0.45"
          stroke={color}
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
      </g>
    );
  }

  if (zone === 'protein') {
    return (
      <g transform={`translate(${x}, ${y})`} aria-hidden="true">
        <path
          d="M-13 -2 C-13 -9, 2 -11, 12 -4 C16 -1, 15 6, 8 8 C-2 10, -13 6, -13 -2 Z"
          fill={color}
          fillOpacity="0.28"
          stroke={color}
          strokeWidth="1.5"
        />
        <line x1="-6" y1="-5" x2="-2" y2="5" stroke={color} strokeWidth="1.3" strokeLinecap="round" />
        <line x1="1" y1="-6" x2="5" y2="4" stroke={color} strokeWidth="1.3" strokeLinecap="round" />
        <line x1="8" y1="-4" x2="10" y2="3" stroke={color} strokeWidth="1.3" strokeLinecap="round" />
      </g>
    );
  }

  return (
    <g transform={`translate(${x}, ${y})`} aria-hidden="true">
      <ellipse cx="0" cy="2" rx="12" ry="6.5" fill={color} fillOpacity="0.26" stroke={color} strokeWidth="1.4" />
      <circle cx="-4" cy="-3" r="3" fill={color} fillOpacity="0.42" stroke={color} strokeWidth="1.1" />
      <circle cx="3" cy="-4" r="3.2" fill={color} fillOpacity="0.42" stroke={color} strokeWidth="1.1" />
      <circle cx="6" cy="1" r="2.6" fill={color} fillOpacity="0.42" stroke={color} strokeWidth="1.1" />
    </g>
  );
};

export const RecipePlatePortionGuide: React.FC<RecipePlatePortionGuideProps> = ({
  profile,
  nutrition,
  mealName,
  compact = false,
  className = '',
  testIdPrefix = 'recipe',
}) => {
  const { t } = useTranslation();
  const shouldReduceMotion = useReducedMotion();
  const [activeZone, setActiveZone] = useState<PlateZoneKey | null>(null);

  const resolvedProfile = useMemo(() => resolveStoredUserProfile(profile), [profile]);

  const platePlan = useMemo(
    () => computeIdealPlatePlan(resolvedProfile, nutrition),
    [resolvedProfile, nutrition]
  );

  const zoneTitles: Record<PlateZoneKey, string> = {
    vegetables: t('plate_zone_vegetables', 'Vegetais & Fibras'),
    protein: t('plate_zone_protein', 'Proteínas'),
    carbs: t('plate_zone_carbs', 'Carboidratos'),
  };

  const sectorGeometry = useMemo(() => {
    const cx = 160;
    const cy = 130;
    const radius = 88;
    let currentAngle = 0;

    return platePlan.zones.map((zone) => {
      const sweep = (zone.percent / 100) * 360;
      const startAngle = currentAngle;
      const endAngle = currentAngle + sweep;
      const midAngle = startAngle + sweep / 2;
      currentAngle = endAngle;

      const iconPoint = polarToCartesian(cx, cy, radius * 0.52, midAngle);
      const labelPoint = polarToCartesian(cx, cy, radius * 0.78, midAngle);
      const dividerEnd = polarToCartesian(cx, cy, radius, endAngle);

      return {
        ...zone,
        path: describePlateSector(cx, cy, radius, startAngle, endAngle),
        iconPoint,
        labelPoint,
        dividerEnd,
        startAngle,
        endAngle,
      };
    });
  }, [platePlan.zones]);

  const activeZoneData = platePlan.zones.find((z) => z.key === activeZone) || null;

  return (
    <section
      aria-label={t('plate_portion_guide_title', 'Porção Ideal no Prato')}
      data-testid={`${testIdPrefix}-plate-portion-guide`}
      className={`rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 ${
        compact ? 'p-4 space-y-4' : 'p-5 sm:p-6 space-y-5'
      } ${className}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-slate-900 dark:text-white">
            <UtensilsCrossed className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <h4 className="font-serif text-base sm:text-lg font-bold leading-snug">
              {t('plate_portion_guide_title', 'Sugestão Visual de Porção Ideal no Prato')}
            </h4>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
              <Target className="w-3.5 h-3.5 shrink-0" />
              <span>
                {`${t('plate_goal_prefix', 'Meta do perfil')}: ${platePlan.goalLabel}`}
              </span>
            </span>
            <span aria-hidden="true">{'·'}</span>
            <span>{`${platePlan.dailyCaloriesTarget} kcal/${t('day_short', 'dia')}`}</span>
            {mealName && (
              <>
                <span aria-hidden="true">{'·'}</span>
                <span className="truncate max-w-[220px]">{mealName}</span>
              </>
            )}
          </p>
        </div>

        <span
          data-testid={`${testIdPrefix}-plate-ratio-summary`}
          className="text-xs font-mono font-bold text-slate-700 dark:text-slate-200 tabular-nums shrink-0"
        >
          {`${platePlan.vegetablesPct}/${platePlan.proteinPct}/${platePlan.carbsPct}`}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
        <div className="lg:col-span-5 flex flex-col items-center justify-center">
          <svg
            viewBox="0 0 320 260"
            role="img"
            aria-label={t(
              'plate_svg_aria',
              'Ilustração das proporções ideais do prato em vegetais, proteínas e carboidratos'
            )}
            data-testid={`${testIdPrefix}-plate-svg`}
            className={`w-full ${compact ? 'max-w-[240px]' : 'max-w-[270px]'} h-auto select-none`}
          >
            <g
              className="stroke-slate-300 dark:stroke-slate-600"
              fill="none"
              strokeWidth="2.2"
              strokeLinecap="round"
            >
              <line x1="28" y1="95" x2="28" y2="195" />
              <path d="M21 68 L21 88 C21 93 35 93 35 88 L35 68" />
              <line x1="28" y1="68" x2="28" y2="95" />
            </g>

            <g
              className="stroke-slate-300 dark:stroke-slate-600"
              fill="none"
              strokeWidth="2.2"
              strokeLinecap="round"
            >
              <line x1="292" y1="125" x2="292" y2="195" />
              <path d="M292 68 C298 76 298 106 292 125 L288 125 L288 73 C288 70 290 68 292 68 Z" />
            </g>

            <circle
              cx="160"
              cy="132"
              r="109"
              className="fill-slate-900/5 dark:fill-black/35"
            />
            <circle
              cx="160"
              cy="130"
              r="106"
              className="fill-slate-50 dark:fill-slate-800 stroke-slate-200 dark:stroke-slate-700"
              strokeWidth="2"
            />
            <circle
              cx="160"
              cy="130"
              r="91"
              className="fill-white dark:fill-slate-900 stroke-slate-200/80 dark:stroke-slate-700/80"
              strokeWidth="1.25"
            />

            {sectorGeometry.map((sector) => {
              const isHighlighted = activeZone === sector.key;
              return (
                <g
                  key={sector.key}
                  data-testid={`${testIdPrefix}-plate-sector-${sector.key}`}
                  data-percent={sector.percent}
                  data-active={isHighlighted ? 'true' : 'false'}
                  onMouseEnter={() => setActiveZone(sector.key)}
                  onMouseLeave={() => setActiveZone(null)}
                  onClick={() => {
                    playSfx('tap');
                    setActiveZone((prev) => (prev === sector.key ? null : sector.key));
                  }}
                  style={{
                    transformOrigin: '160px 130px',
                    transform:
                      isHighlighted && !shouldReduceMotion ? 'scale(1.025)' : 'scale(1)',
                    transition: shouldReduceMotion ? 'none' : 'transform 180ms ease',
                    cursor: 'pointer',
                  }}
                >
                  <path
                    d={sector.path}
                    fill={sector.color}
                    fillOpacity={isHighlighted ? 0.28 : 0.16}
                    stroke={isHighlighted ? sector.color : 'rgba(148, 163, 184, 0.35)'}
                    strokeWidth={isHighlighted ? 2 : 1.25}
                  />
                  <ZoneVectorIllustration
                    zone={sector.key}
                    x={sector.iconPoint.x}
                    y={sector.iconPoint.y}
                    color={sector.color}
                  />
                  <text
                    x={sector.labelPoint.x}
                    y={sector.labelPoint.y + 4}
                    textAnchor="middle"
                    className="fill-slate-800 dark:fill-slate-100 font-bold text-[12px]"
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                  >
                    {`${sector.percent}%`}
                  </text>
                </g>
              );
            })}

            <circle
              cx="160"
              cy="130"
              r="4.5"
              className="fill-white dark:fill-slate-900 stroke-slate-300 dark:stroke-slate-600"
              strokeWidth="1.5"
            />
          </svg>

          {activeZoneData && (
            <p
              data-testid={`${testIdPrefix}-plate-active-zone-hint`}
              className="mt-1 text-center text-[11px] font-medium text-slate-600 dark:text-slate-300"
            >
              {`${zoneTitles[activeZoneData.key]}: ${t(
                activeZoneData.examplesKey,
                activeZoneData.examplesDefault
              )}`}
            </p>
          )}
        </div>

        <div className="lg:col-span-7 space-y-2.5">
          {platePlan.zones.map((zone) => {
            const isHighlighted = activeZone === zone.key;
            return (
              <button
                key={zone.key}
                type="button"
                data-testid={`${testIdPrefix}-plate-zone-row-${zone.key}`}
                onMouseEnter={() => setActiveZone(zone.key)}
                onMouseLeave={() => setActiveZone(null)}
                onClick={() => {
                  playSfx('tap');
                  setActiveZone((prev) => (prev === zone.key ? null : zone.key));
                }}
                aria-pressed={isHighlighted}
                className={`w-full text-left rounded-xl p-3 border transition-colors cursor-pointer ${
                  isHighlighted
                    ? 'bg-slate-50 dark:bg-slate-800/80 border-emerald-500/50 dark:border-emerald-500/40'
                    : 'bg-slate-50/70 dark:bg-slate-800/40 border-slate-200/70 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="inline-block w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: zone.color }}
                      aria-hidden="true"
                    />
                    <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                      {zoneTitles[zone.key]}
                    </span>
                  </div>

                  <div className="flex items-baseline gap-2 tabular-nums shrink-0">
                    <span className="text-sm sm:text-base font-bold font-mono text-slate-900 dark:text-white">
                      {`${zone.percent}%`}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {`~${zone.estimatedGrams}g`}
                    </span>
                  </div>
                </div>

                <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200/80 dark:bg-slate-700/60 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${zone.percent}%`,
                      backgroundColor: zone.color,
                    }}
                  />
                </div>

                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                  <span>{t(zone.examplesKey, zone.examplesDefault)}</span>
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    {t(zone.handMeasureKey, zone.handMeasureDefault)}
                  </span>
                </div>
              </button>
            );
          })}

          <div
            data-testid={`${testIdPrefix}-plate-plating-tip`}
            className="mt-2 pt-2.5 border-t border-slate-200/70 dark:border-slate-800 flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300"
          >
            <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              {t(platePlan.platingTipKey, platePlan.platingTipDefault)}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};
