import React, { useState, useMemo, useRef, useEffect } from 'react';
import { MealPlan, PantryItem, SmartBudgetSubstitution } from '../types';
import { BudgetPriceMonitor } from './BudgetPriceMonitor';
import { SHOW_EXTRAS } from '../config/featureFlags';
import { PantryDepletionPredictor } from './PantryDepletionPredictor';
import { SmartShoppingScheduler } from './SmartShoppingScheduler';
import { AnimatedShoppingCheckmark } from './AnimatedShoppingCheckmark';
import {
  ItemDishSuggestionsModal,
  SelectedShoppingDishTarget,
} from './ItemDishSuggestionsModal';
import {
  consolidateWeeklyMealPlanIngredients,
  categorizeToSupermarketSection,
  normalizeConsolidationKey,
  SUPERMARKET_SECTIONS,
  SHOPPING_HAVE_AT_HOME_KEY,
} from '../lib/weeklyShoppingConsolidator';
import { 
  CheckCircle2, 
  ShoppingBag, 
  Sparkles, 
  TrendingDown, 
  Calendar, 
  Store, 
  ArrowLeftRight, 
  Percent, 
  Plus, 
  Trash2, 
  Volume2, 
  Search, 
  Heart, 
  ShoppingCart, 
  Info, 
  Check,
  Copy, 
  ChevronDown, 
  ChevronUp, 
  AlertCircle,
  HelpCircle,
  MapPin,
  Navigation,
  Compass,
  Star,
  ExternalLink,
  ShieldCheck,
  DollarSign,
  Clock,
  Mic,
  MicOff,
  BarChart3,
  History,
  FileText,
  Download,
  Home,
  PackageCheck,
  ChefHat
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart as RechartsBarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip,
  Cell,
  CartesianGrid
} from 'recharts';
import { useLocalStorage } from '../hooks/useLocalStorage';
import { safeGet } from '../lib/storage';
import { useTranslation } from '../contexts/LanguageContext';
import { motion, AnimatePresence } from 'motion/react';
import { speak, stopSpeech } from '../lib/speech';
import { playSfx, vibrate } from '../lib/sensory';
import { MapContainer, TileLayer, Marker, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

interface ShoppingListViewProps {
  mealPlan: MealPlan;
}

// 1. Partner Active Promotions Mock Data
const PARTNER_PROMOTIONS = [
  {
    id: 'promo-1',
    name: 'Morango Orgânico',
    originalPrice: 12.90,
    promoPrice: 9.90,
    unit: 'bandeja',
    storeName: 'Sacolão Vida Verde',
    storeId: 'm1',
    discount: '23% OFF',
    description: 'Morangos fresquinhos, colhidos de forma 100% orgânica. Perfeitos para lanches saudáveis e ricos em antioxidantes.',
    image: 'https://images.unsplash.com/photo-1464965911861-746a04b4bca6?auto=format&fit=crop&q=80&w=300&h=300',
    category: 'Frutas',
    voiceIntro: 'O Sacolão Vida Verde está com promoção de morango orgânico de doze e noventa por apenas nove e noventa a bandeja!'
  },
  {
    id: 'promo-2',
    name: 'Brócolis Ninja Orgânico',
    originalPrice: 8.90,
    promoPrice: 6.50,
    unit: 'unid',
    storeName: 'Hortifruti Premium',
    storeId: 'm2',
    discount: '27% OFF',
    description: 'Brócolis super fresco, ideal para cozimento no vapor ou refogados saudáveis ricos em ferro.',
    image: 'https://images.unsplash.com/photo-1584270354949-c26b0d5b4a0c?auto=format&fit=crop&q=80&w=300&h=300',
    category: 'Verduras',
    voiceIntro: 'O Hortifruti Premium traz o brócolis ninja orgânico fresquinho com vinte e sete por cento de desconto, saindo por seis e cinquenta a unidade!'
  },
  {
    id: 'promo-3',
    name: 'Abóbora Cabotiá Fresca',
    originalPrice: 4.20,
    promoPrice: 2.90,
    unit: 'kg',
    storeName: 'Sacolão Vida Verde',
    storeId: 'm1',
    discount: '30% OFF',
    description: 'Abóbora extremamente saborosa e cremosa, perfeita para caldos detox e acompanhamentos fitness.',
    image: 'https://images.unsplash.com/photo-1570586437263-ab629fccc818?auto=format&fit=crop&q=80&w=300&h=300',
    category: 'Legumes',
    voiceIntro: 'Abóbora Cabotiá na promoção no Sacolão Vida Verde por apenas dois e noventa o quilo. Economia de trinta por cento!'
  },
  {
    id: 'promo-4',
    name: 'Kit Salada Prática',
    originalPrice: 19.90,
    promoPrice: 15.90,
    unit: 'unid',
    storeName: 'Hortifruti Premium',
    storeId: 'm2',
    discount: '20% OFF',
    description: 'Mix selecionado de alface crespa, rúcula e couve higienizadas. Pronta para o consumo imediato com molho leve.',
    image: 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&q=80&w=300&h=300',
    category: 'Kits',
    voiceIntro: 'Facilite seu dia com o Kit Salada Prática no Hortifruti Premium, saindo por quinze e noventa. Já vem limpa!'
  }
];

// Price Comparator Geolocation constants and helpers
const DEFAULT_CENTER: [number, number] = [-23.5505, -46.6333]; // São Paulo Center

const PRESET_LOCATIONS = [
  { name: 'São Paulo (Centro/Paulista)', coords: [-23.5505, -46.6333] as [number, number] },
  { name: 'Rio de Janeiro (Copacabana)', coords: [-22.9711, -43.1886] as [number, number] },
  { name: 'Belo Horizonte (Savassi)', coords: [-19.9386, -43.9339] as [number, number] },
  { name: 'Curitiba (Batel)', coords: [-25.4421, -49.2797] as [number, number] },
  { name: 'Salvador (Barra)', coords: [-13.0038, -38.5323] as [number, number] }
];

const SUPERMARKETS_TEMPLATES = [
  {
    id: 'm-vv',
    name: 'Sacolão Vida Verde',
    priceIndex: 1.0,
    rating: 4.8,
    latOffset: 0.003,
    lngOffset: -0.004,
    deliveryTime: '15-25 min',
    logo: '🥬',
    color: '#10b981', // emerald
    addressTemplate: 'Rua das Margaridas, 342'
  },
  {
    id: 'm-hp',
    name: 'Hortifruti Premium',
    priceIndex: 1.2,
    rating: 4.9,
    latOffset: -0.005,
    lngOffset: 0.006,
    deliveryTime: '20-30 min',
    logo: '🍊',
    color: '#ec4899', // pink
    addressTemplate: 'Alameda Lorena, 1150'
  },
  {
    id: 'm-sa',
    name: 'Supermercado Alvorada',
    priceIndex: 0.92,
    rating: 4.3,
    latOffset: 0.007,
    lngOffset: 0.002,
    deliveryTime: '30-45 min',
    logo: '🛒',
    color: '#3b82f6', // blue
    addressTemplate: 'Avenida Principal, 890'
  },
  {
    id: 'm-mo',
    name: 'Mercado Organique',
    priceIndex: 1.4,
    rating: 4.7,
    latOffset: -0.002,
    lngOffset: -0.006,
    deliveryTime: '25-35 min',
    logo: '🥑',
    color: '#8b5cf6', // purple
    addressTemplate: 'Rua Bela Cintra, 2040'
  },
  {
    id: 'm-sep',
    name: 'Sacolão Economia Popular',
    priceIndex: 0.84,
    rating: 4.1,
    latOffset: -0.006,
    lngOffset: -0.003,
    deliveryTime: '35-50 min',
    logo: '💰',
    color: '#f59e0b', // amber
    addressTemplate: 'Praça da República, 12'
  }
];

function calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371; // km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = 
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c; // distance in km
}

function ChangeView({ center }: { center: [number, number] }) {
  const map = useMap();
  React.useEffect(() => {
    map.setView(center, 15);
  }, [center, map]);
  return null;
}

function createMarketIcon(logo: string, color: string, isSelected: boolean) {
  const size = isSelected ? 48 : 38;
  const border = isSelected ? '4px solid #fff' : '2.2px solid #fff';
  const shadow = isSelected ? 'box-shadow: 0 0 15px rgba(16, 185, 129, 0.7); z-index: 1000;' : 'box-shadow: 0 4px 6px rgba(0,0,0,0.1);';
  
  return L.divIcon({
    className: 'custom-market-icon',
    html: `<div style="background-color: ${color}; border: ${border}; border-radius: 50%; width: ${size}px; height: ${size}px; display: flex; align-items: center; justify-content: center; font-size: ${isSelected ? '22px' : '17px'}; ${shadow} transition: all 0.2s ease; cursor: pointer;">
      ${logo}
    </div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size],
  });
}

function getSupermarketItemPrice(itemName: string, marketPriceIndex: number, marketId: string): number {
  const n = itemName.toLowerCase();
  const presets: Record<string, { base: number }> = {
    'morango': { base: 11.40 },
    'banana': { base: 5.20 },
    'brócolis': { base: 7.70 },
    'abóbora': { base: 3.35 },
    'kit salada': { base: 17.90 },
    'salada': { base: 17.90 },
    'frango': { base: 18.20 },
    'peito de frango': { base: 18.20 },
    'ovo': { base: 14.90 },
    'ovos': { base: 14.90 },
    'aveia': { base: 5.00 },
    'iogurte': { base: 3.30 },
    'espinafre': { base: 4.20 },
    'alface': { base: 3.30 },
    'cenoura': { base: 5.00 },
    'tomate': { base: 7.40 },
    'chia': { base: 10.15 },
    'azeite': { base: 29.20 },
  };

  let basePrice = 4.20;
  const matchedKey = Object.keys(presets).find(k => n.includes(k));
  if (matchedKey) {
    basePrice = presets[matchedKey].base;
  } else {
    for (let i = 0; i < itemName.length; i++) {
      basePrice += (itemName.charCodeAt(i) % 8) * 0.55;
    }
    basePrice = Number((basePrice % 16 + 3.20).toFixed(2));
  }

  let finalPrice = basePrice * marketPriceIndex;
  const variation = ((marketId.length + itemName.length) % 10 - 5) * 0.05;
  finalPrice = Math.max(1.50, Number((finalPrice + variation).toFixed(2)));

  return finalPrice;
}

// Calculate the average local market price for an ingredient
export function getAverageLocalItemPrice(itemName: string): number {
  if (!itemName) return 0;
  const prices = SUPERMARKETS_TEMPLATES.map(tpl => getSupermarketItemPrice(itemName, tpl.priceIndex, tpl.id));
  const avg = prices.reduce((sum, p) => sum + p, 0) / prices.length;
  return Number(avg.toFixed(2));
}

// Helper to determine the standard measurement unit for an ingredient
export function getItemUnit(itemName: string): string {
  const n = itemName.toLowerCase();
  if (n.includes('morango')) return 'bandeja';
  if (n.includes('ovo') || n.includes('ovos')) return 'dúzia';
  if (n.includes('azeite')) return 'garrafa';
  if (n.includes('aveia') || n.includes('chia') || n.includes('quinoa') || n.includes('linhaça')) return 'pct';
  if (n.includes('espinafre') || n.includes('rúcula') || n.includes('couve') || n.includes('salsa') || n.includes('coentro') || n.includes('cebolinha') || n.includes('agrião')) return 'maço';
  if (n.includes('alface') || n.includes('brócolis') || n.includes('iogurte') || n.includes('kit salada') || n.includes('abacaxi') || n.includes('melão') || n.includes('melancia')) return 'unid';
  if (n.includes('frango') || n.includes('carne') || n.includes('peixe') || n.includes('salmão') || n.includes('tilápia') || n.includes('bife') || n.includes('abóbora') || n.includes('banana') || n.includes('tomate') || n.includes('cenoura') || n.includes('maçã') || n.includes('batata') || n.includes('cebola') || n.includes('alho')) return 'kg';
  return 'unid';
}

// Helper to categorize ingredients into supermarket sections
function categorizeIngredient(name: string): string {
  return categorizeToSupermarketSection(name);
}

// Helper to estimate prices per item for comparison
function getProductPrice(name: string, store: 'vida_verde' | 'hortifruti_premium'): { price: number; unit: string } {
  const n = name.toLowerCase();
  
  const presets: Record<string, { vv: number; hp: number; unit: string }> = {
    'morango': { vv: 12.90, hp: 9.90, unit: 'bandeja' }, // Morango is currently on promo at HP in this mock!
    'banana': { vv: 5.50, hp: 4.90, unit: 'kg' },
    'brócolis': { vv: 8.90, hp: 6.50, unit: 'unid' }, // Promo at HP
    'abóbora': { vv: 2.90, hp: 3.80, unit: 'kg' },  // Promo at VV
    'kit salada': { vv: 19.90, hp: 15.90, unit: 'unid' }, // Promo at HP
    'salada': { vv: 19.90, hp: 15.90, unit: 'unid' },
    'frango': { vv: 18.90, hp: 17.50, unit: 'kg' },
    'peito de frango': { vv: 18.90, hp: 17.50, unit: 'kg' },
    'ovo': { vv: 15.90, hp: 14.50, unit: 'dúzia' },
    'ovos': { vv: 15.90, hp: 14.50, unit: 'dúzia' },
    'aveia': { vv: 4.95, hp: 5.20, unit: 'pacote' },
    'iogurte': { vv: 3.50, hp: 3.20, unit: 'unid' },
    'espinafre': { vv: 4.50, hp: 3.90, unit: 'maço' },
    'alface': { vv: 3.50, hp: 3.20, unit: 'unid' },
    'cenoura': { vv: 5.20, hp: 4.80, unit: 'kg' },
    'tomate': { vv: 7.90, hp: 6.90, unit: 'kg' },
    'chia': { vv: 9.80, hp: 10.50, unit: 'pacote' },
    'azeite': { vv: 29.90, hp: 28.50, unit: 'garrafa' },
  };

  const matchedKey = Object.keys(presets).find(k => n.includes(k));
  if (matchedKey) {
    const val = presets[matchedKey];
    return {
      price: store === 'vida_verde' ? val.vv : val.hp,
      unit: val.unit
    };
  }

  // Consistent deterministic price generator based on character codes
  let basePrice = 4.20;
  for (let i = 0; i < name.length; i++) {
    basePrice += (name.charCodeAt(i) % 8) * 0.55;
  }
  basePrice = Number((basePrice % 16 + 3.20).toFixed(2));

  if (store === 'vida_verde') {
    return { price: basePrice, unit: 'unid/kg' };
  } else {
    const diff = (name.length % 3 === 0) ? -0.60 : (name.length % 2 === 0) ? 0.40 : -0.20;
    const finalPrice = Math.max(1.80, Number((basePrice + diff).toFixed(2)));
    return { price: finalPrice, unit: 'unid/kg' };
  }
}

// Color palette for supermarket section distribution chart
export const CATEGORY_CHART_COLORS: Record<string, string> = {
  'Hortifrúti': '#10B981',
  'Laticínios & Ovos': '#3B82F6',
  'Carnes, Aves & Peixes': '#F43F5E',
  'Grãos, Cereais & Padaria': '#8B5CF6',
  'Mercearia & Temperos': '#F59E0B',
  'Bebidas & Outros': '#64748B',
};

interface CustomCategoryTooltipProps {
  active?: boolean;
  payload?: any[];
  label?: string;
}

function CustomCategoryCostTooltip({ active, payload }: CustomCategoryTooltipProps) {
  if (active && payload && payload.length) {
    const data = payload[0].payload;
    return (
      <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md p-3.5 rounded-2xl shadow-xl border border-slate-200/80 dark:border-slate-800 text-xs space-y-2 min-w-[200px] z-50">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800/80 pb-2">
          <div className="flex items-center gap-2 font-bold text-slate-800 dark:text-white">
            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: data.color }} />
            <span className="truncate">{data.category}</span>
          </div>
          <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
            {data.count} {data.count === 1 ? 'item' : 'itens'}
          </span>
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
            <span>Custo Total Estimado:</span>
            <span className="font-mono font-black text-slate-900 dark:text-white text-sm">
              R$ {data.total.toFixed(2)}
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>Participação na Lista:</span>
            <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
              {data.percent}% do total
            </span>
          </div>
          {data.selected > 0 && (
            <div className="flex items-center justify-between text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
              <span>No Carrinho:</span>
              <span className="font-mono font-bold">R$ {data.selected.toFixed(2)}</span>
            </div>
          )}
          {data.pending > 0 && (
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span>Restante a Comprar:</span>
              <span className="font-mono font-bold">R$ {data.pending.toFixed(2)}</span>
            </div>
          )}
        </div>
      </div>
    );
  }
  return null;
}

export function ShoppingListView({ mealPlan }: ShoppingListViewProps) {
  const { t, language } = useTranslation();
  const [activeTab, setActiveTab] = useState<'list' | 'scheduler' | 'monitor' | 'pantry_forecast' | 'compare' | 'promos'>('list');
  const [chartViewMode, setChartViewMode] = useState<'total' | 'status'>('total');
  const [checkedItems, setCheckedItems] = useLocalStorage<Record<string, boolean>>('nutri-shopping-checked', {});
  const [customItems, setCustomItems] = useLocalStorage<{
    id?: string;
    name: string;
    quantity?: string;
    category?: string;
    checked: boolean;
    addedAt?: string;
    source?: string;
    predictedSpoilDate?: string;
    daysUntilSpoil?: number;
  }[]>('nutri-shopping-custom-items', []);
  const [budgetLimit, setBudgetLimit] = useLocalStorage<number>('nutri-budget-limit', 150);
  const [substitutedItemsMap, setSubstitutedItemsMap] = useLocalStorage<Record<string, string>>('nutri-shopping-substitutions-map', {});
  const [appliedSubstitutions, setAppliedSubstitutions] = useLocalStorage<SmartBudgetSubstitution[]>('nutri-applied-substitutions', []);
  const [haveAtHomeMap, setHaveAtHomeMap] = useLocalStorage<Record<string, boolean>>(SHOPPING_HAVE_AT_HOME_KEY, {});
  const [homeFilterMode, setHomeFilterMode] = useState<'all' | 'to_buy' | 'have_at_home'>('all');
  const [pantryItems, setPantryItems] = useState<PantryItem[]>(() => {
    try {
      const raw = safeGet('nutri_pantry_items');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [newCustomName, setNewCustomName] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});
  const [speakingPromoId, setSpeakingPromoId] = useState<string | null>(null);
  const [recentlyConfirmedMap, setRecentlyConfirmedMap] = useState<Record<string, boolean>>({});
  const [progressJustConfirmed, setProgressJustConfirmed] = useState(false);
  const [selectedDishTarget, setSelectedDishTarget] = useState<SelectedShoppingDishTarget | null>(null);
  const confirmTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  useEffect(() => {
    return () => {
      Object.values(confirmTimersRef.current).forEach((timerId) => clearTimeout(timerId));
    };
  }, []);

  const triggerItemConfirmAnimation = (confirmKey: string) => {
    if (confirmTimersRef.current[confirmKey]) {
      clearTimeout(confirmTimersRef.current[confirmKey]);
    }
    setRecentlyConfirmedMap((prev) => ({ ...prev, [confirmKey]: true }));
    setProgressJustConfirmed(true);

    confirmTimersRef.current[confirmKey] = setTimeout(() => {
      setRecentlyConfirmedMap((prev) => {
        const next = { ...prev };
        delete next[confirmKey];
        return next;
      });
      delete confirmTimersRef.current[confirmKey];
    }, 950);

    if (confirmTimersRef.current.__progress) {
      clearTimeout(confirmTimersRef.current.__progress);
    }
    confirmTimersRef.current.__progress = setTimeout(() => {
      setProgressJustConfirmed(false);
    }, 950);
  };

  // Sync automatically if external components (e.g. MealPlanView or PantryScanner) update storage
  useEffect(() => {
    const handleUpdate = () => {
      try {
        const raw = safeGet('nutri-shopping-custom-items');
        if (raw) setCustomItems(JSON.parse(raw));
        const rawChecked = safeGet('nutri-shopping-checked');
        if (rawChecked) setCheckedItems(JSON.parse(rawChecked));
        const rawPantry = safeGet('nutri_pantry_items');
        if (rawPantry) setPantryItems(JSON.parse(rawPantry));
        const rawHaveAtHome = safeGet(SHOPPING_HAVE_AT_HOME_KEY);
        if (rawHaveAtHome) {
          const parsedHave = JSON.parse(rawHaveAtHome);
          setHaveAtHomeMap((prev) =>
            JSON.stringify(prev) === JSON.stringify(parsedHave) ? prev : parsedHave
          );
        }
      } catch (e) {}
    };
    window.addEventListener('nutri:shopping-list-updated', handleUpdate);
    window.addEventListener('nutri:pantry-updated', handleUpdate);
    return () => {
      window.removeEventListener('nutri:shopping-list-updated', handleUpdate);
      window.removeEventListener('nutri:pantry-updated', handleUpdate);
    };
  }, [setCustomItems, setCheckedItems, setHaveAtHomeMap]);

  // Geolocation and suggested markets states
  const [userCoords, setUserCoords] = useState<[number, number]>(DEFAULT_CENTER);
  const [isLocating, setIsLocating] = useState(false);
  const [locationSource, setLocationSource] = useState<'default' | 'gps' | 'preset'>('default');
  const [locationName, setLocationName] = useState('São Paulo, SP (Padrão)');
  const [selectedMarketId, setSelectedMarketId] = useState<string>('m-vv');

  // Voice Recognition states
  const [isListening, setIsListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const recognitionRef = useRef<any>(null);

  // Consolidate all ingredients across the weekly meal plan with aggregated quantities & supermarket sections
  const consolidatedWeekly = useMemo(() => {
    return consolidateWeeklyMealPlanIngredients(mealPlan, {
      pantryItems,
      haveAtHomeMap,
      autoMarkPantryAsHome: false,
      substitutedItemsMap,
    });
  }, [mealPlan, pantryItems, haveAtHomeMap, substitutedItemsMap]);

  // Combine consolidated weekly ingredients and customItems into a unified list
  const allListItems = useMemo(() => {
    const list = consolidatedWeekly.items.map((item) => {
      const displayName = item.name;
      return {
        name: displayName,
        normalizedKey: item.normalizedKey,
        section: item.section,
        checked: !!checkedItems[displayName] || !!checkedItems[item.normalizedKey],
        haveAtHome: item.haveAtHome,
        inPantry: item.inPantry,
        pantryMatchQuantity: item.pantryMatchQuantity,
        occurrences: item.occurrences,
        recipesUsed: item.recipesUsed,
        isCustom: false,
        source: undefined as string | undefined,
        daysUntilSpoil: undefined as number | undefined,
        predictedSpoilDate: undefined as string | undefined,
        quantity: item.consolidatedQuantity,
      };
    });

    const customs = customItems.map((item) => {
      const normKey = normalizeConsolidationKey(item.name);
      return {
        name: item.name,
        normalizedKey: normKey,
        section: categorizeToSupermarketSection(item.name),
        checked: item.checked,
        haveAtHome: !!haveAtHomeMap[normKey] || !!haveAtHomeMap[item.name],
        inPantry: false,
        pantryMatchQuantity: undefined as string | undefined,
        occurrences: 1,
        recipesUsed: [] as typeof list[number]['recipesUsed'],
        isCustom: true,
        source: item.source,
        daysUntilSpoil: item.daysUntilSpoil,
        predictedSpoilDate: item.predictedSpoilDate,
        quantity: item.quantity,
      };
    });

    const finalItems = [...list];
    customs.forEach((c) => {
      const existing = finalItems.find(
        (f) => f.normalizedKey === c.normalizedKey || f.name.toLowerCase() === c.name.toLowerCase()
      );
      if (!existing) {
        finalItems.push(c);
      }
    });

    return finalItems;
  }, [consolidatedWeekly, checkedItems, customItems, haveAtHomeMap]);

  // Group items by supermarket section, respecting search & home filter mode
  const groupedItems = useMemo(() => {
    const groups: Record<string, typeof allListItems> = {};

    const filtered = allListItems.filter((item) => {
      const matchesSearch = item.name.toLowerCase().includes(searchQuery.toLowerCase());
      if (!matchesSearch) return false;
      if (homeFilterMode === 'to_buy') return !item.haveAtHome;
      if (homeFilterMode === 'have_at_home') return item.haveAtHome;
      return true;
    });

    filtered.forEach((item) => {
      const sec = item.section || categorizeIngredient(item.name);
      if (!groups[sec]) {
        groups[sec] = [];
      }
      groups[sec].push(item);
    });

    return groups;
  }, [allListItems, searchQuery, homeFilterMode]);

  // Ordered supermarket section keys that currently have items
  const orderedSectionKeys = useMemo(() => {
    const orderMap = new Map<string, number>(SUPERMARKET_SECTIONS.map((s) => [s.id, s.order]));
    return Object.keys(groupedItems).sort((a, b) => {
      return (orderMap.get(a) ?? 99) - (orderMap.get(b) ?? 99);
    });
  }, [groupedItems]);

  // Progress & home counts calculations
  const totalCount = allListItems.length;
  const haveAtHomeCount = allListItems.filter((i) => i.haveAtHome).length;
  const toBuyCount = totalCount - haveAtHomeCount;
  const completedCount = allListItems.filter((i) => i.checked || i.haveAtHome).length;
  const progressPercent = totalCount === 0 ? 0 : Math.round((completedCount / totalCount) * 100);

  // Cost calculation based on average local prices, excluding items already owned at home from pending spend
  const costEstimation = useMemo(() => {
    let totalListCost = 0;
    let selectedIngredientsCost = 0;
    let pendingIngredientsCost = 0;
    let homeSavedCost = 0;

    const itemPriceMap: Record<string, { price: number; unit: string }> = {};

    allListItems.forEach((item) => {
      const avgPrice = getAverageLocalItemPrice(item.name);
      const unit = getItemUnit(item.name);
      itemPriceMap[item.name] = { price: avgPrice, unit };

      totalListCost += avgPrice;
      if (item.haveAtHome) {
        homeSavedCost += avgPrice;
      } else if (item.checked) {
        selectedIngredientsCost += avgPrice;
      } else {
        pendingIngredientsCost += avgPrice;
      }
    });

    const averagePerItem = allListItems.length > 0 ? totalListCost / allListItems.length : 0;
    const selectedCount = allListItems.filter((i) => i.checked && !i.haveAtHome).length;
    const itemsCount = allListItems.length;

    // Category cost breakdown
    const categoryTotals: Record<string, { total: number; selected: number; count: number }> = {};
    allListItems.forEach((item) => {
      const cat = item.section || categorizeIngredient(item.name);
      const price = itemPriceMap[item.name]?.price || 0;
      if (!categoryTotals[cat]) {
        categoryTotals[cat] = { total: 0, selected: 0, count: 0 };
      }
      categoryTotals[cat].total += price;
      categoryTotals[cat].count += 1;
      if (item.checked) {
        categoryTotals[cat].selected += price;
      }
    });

    // Prepare formatted data for recharts bar chart
    const chartData = Object.entries(categoryTotals)
      .filter(([_, info]) => info.total > 0)
      .map(([cat, info]) => {
        const shortName =
          cat === 'Grãos, Cereais & Padaria'
            ? 'Grãos & Pães'
            : cat === 'Carnes, Aves & Peixes'
            ? 'Carnes & Peixes'
            : cat === 'Laticínios & Ovos'
            ? 'Laticínios'
            : cat === 'Mercearia & Temperos'
            ? 'Mercearia'
            : cat === 'Bebidas & Outros'
            ? 'Bebidas'
            : cat;
        const total = Number(info.total.toFixed(2));
        const selected = Number(info.selected.toFixed(2));
        const pending = Number(Math.max(0, info.total - info.selected).toFixed(2));
        const percent = totalListCost > 0 ? Math.round((total / totalListCost) * 100) : 0;
        return {
          category: cat,
          shortName,
          total,
          selected,
          pending,
          count: info.count,
          percent,
          color: CATEGORY_CHART_COLORS[cat] || '#0EA5E9',
        };
      })
      .sort((a, b) => b.total - a.total);

    return {
      totalListCost: Number(totalListCost.toFixed(2)),
      selectedIngredientsCost: Number(selectedIngredientsCost.toFixed(2)),
      pendingIngredientsCost: Number(pendingIngredientsCost.toFixed(2)),
      homeSavedCost: Number(homeSavedCost.toFixed(2)),
      averagePerItem: Number(averagePerItem.toFixed(2)),
      selectedCount,
      totalCount: itemsCount,
      itemPriceMap,
      categoryTotals,
      chartData,
    };
  }, [allListItems]);

  // Toggle "Já possuo em casa" state
  const toggleHaveAtHome = (normalizedKey: string, itemName: string) => {
    const current =
      typeof haveAtHomeMap[normalizedKey] === 'boolean'
        ? haveAtHomeMap[normalizedKey]
        : !!haveAtHomeMap[itemName];
    const nextVal = !current;
    vibrate(nextVal ? [12, 24] : 10);
    playSfx(nextVal ? 'success' : 'tap');
    if (nextVal) {
      triggerItemConfirmAnimation(normalizedKey);
    }
    setHaveAtHomeMap((prev) => ({
      ...prev,
      [normalizedKey]: nextVal,
      [itemName]: nextVal,
    }));
  };

  // Mark all ingredients matched in Pantry as "Já possuo em casa"
  const handleSyncPantryAsHome = () => {
    vibrate(15);
    playSfx('success');
    setHaveAtHomeMap((prev) => {
      const next = { ...prev };
      consolidatedWeekly.items.forEach((item) => {
        if (item.inPantry) {
          next[item.normalizedKey] = true;
          next[item.name] = true;
        }
      });
      return next;
    });
  };

  // Toggle item check state with animated confirmation feedback
  const toggleItem = (name: string, isCustom: boolean, normalizedKey?: string) => {
    const confirmKey = normalizedKey || normalizeConsolidationKey(name);
    const wasChecked = isCustom
      ? !!customItems.find((item) => item.name === name)?.checked
      : !!checkedItems[name] || !!checkedItems[confirmKey];
    const nextChecked = !wasChecked;

    vibrate(nextChecked ? [12, 24] : 10);
    playSfx(nextChecked ? 'success' : 'tap');

    if (nextChecked) {
      triggerItemConfirmAnimation(confirmKey);
    } else if (recentlyConfirmedMap[confirmKey]) {
      setRecentlyConfirmedMap((prev) => {
        const next = { ...prev };
        delete next[confirmKey];
        return next;
      });
    }

    if (isCustom) {
      setCustomItems(prev => prev.map(item => 
        item.name === name ? { ...item, checked: !item.checked } : item
      ));
    } else {
      setCheckedItems(prev => ({
        ...prev,
        [name]: !prev[name]
      }));
    }
  };

  // Add custom healthy item
  const handleAddCustom = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!newCustomName.trim()) return;

    vibrate(15);
    playSfx('pop');
    
    const capitalized = newCustomName.trim().charAt(0).toUpperCase() + newCustomName.trim().slice(1);
    
    // Check if duplicate
    if (allListItems.some(i => i.name.toLowerCase() === capitalized.toLowerCase())) {
      setNewCustomName('');
      return;
    }

    setCustomItems(prev => [...prev, { name: capitalized, checked: false }]);
    setNewCustomName('');
  };

  // Remove custom item
  const handleRemoveCustom = (name: string) => {
    vibrate(10);
    playSfx('scratch');
    setCustomItems(prev => prev.filter(i => i.name !== name));
  };

  // Clear all items / reset
  const handleClearAll = () => {
    vibrate(20);
    playSfx('scratch');
    setCheckedItems({});
    setCustomItems([]);
    setSubstitutedItemsMap({});
    setAppliedSubstitutions([]);
    setHaveAtHomeMap({});
  };

  // Smart Budget Substitutions Handlers
  const handleApplySubstitution = (substitution: SmartBudgetSubstitution) => {
    // If original item exists in customItems, update it
    setCustomItems(prev => prev.map(it => {
      if (it.name.toLowerCase() === substitution.originalItem.toLowerCase()) {
        return { ...it, name: substitution.substituteItem };
      }
      return it;
    }));

    // Update substituted items map for mealPlan ingredients
    setSubstitutedItemsMap(prev => ({
      ...prev,
      [substitution.originalItem]: substitution.substituteItem
    }));

    setAppliedSubstitutions(prev => {
      if (!prev.some(s => s.id === substitution.id || s.originalItem.toLowerCase() === substitution.originalItem.toLowerCase())) {
        return [...prev, substitution];
      }
      return prev;
    });
  };

  const handleApplyAllSubstitutions = (subs: SmartBudgetSubstitution[]) => {
    subs.forEach(s => handleApplySubstitution(s));
  };

  const handleUndoSubstitution = (substitution: SmartBudgetSubstitution) => {
    setCustomItems(prev => prev.map(it => {
      if (it.name.toLowerCase() === substitution.substituteItem.toLowerCase()) {
        return { ...it, name: substitution.originalItem };
      }
      return it;
    }));

    setSubstitutedItemsMap(prev => {
      const next = { ...prev };
      delete next[substitution.originalItem];
      Object.keys(next).forEach(k => {
        if (next[k] === substitution.substituteItem) {
          delete next[k];
        }
      });
      return next;
    });

    setAppliedSubstitutions(prev => prev.filter(s => s.id !== substitution.id && s.substituteItem !== substitution.substituteItem));
  };

  // Add predicted pantry items directly to customItems list
  const handleAddItemFromPantry = (name: string) => {
    const capitalized = name.trim().charAt(0).toUpperCase() + name.trim().slice(1);
    if (allListItems.some(i => i.name.toLowerCase() === capitalized.toLowerCase())) return;
    setCustomItems(prev => [...prev, { name: capitalized, checked: false }]);
  };

  const handleAddMultipleItemsFromPantry = (names: string[]) => {
    const existingLower = new Set(allListItems.map(i => i.name.toLowerCase()));
    const newToAdd: { name: string; checked: boolean }[] = [];
    names.forEach(name => {
      const cap = name.trim().charAt(0).toUpperCase() + name.trim().slice(1);
      if (!existingLower.has(cap.toLowerCase())) {
        newToAdd.push({ name: cap, checked: false });
        existingLower.add(cap.toLowerCase());
      }
    });
    if (newToAdd.length > 0) {
      setCustomItems(prev => [...prev, ...newToAdd]);
    }
  };

  // Voice Recognition handlers
  const startVoiceListening = () => {
    const SpeechRecognitionAPI = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognitionAPI) {
      alert("Reconhecimento de voz não é suportado pelo seu navegador.");
      return;
    }

    vibrate(15);
    playSfx('tap');
    setVoiceError(null);

    try {
      const rec = new SpeechRecognitionAPI();
      rec.lang = language || 'pt-BR';
      rec.continuous = false;
      rec.interimResults = false;

      rec.onstart = () => {
        setIsListening(true);
      };

      rec.onresult = (event: any) => {
        const resultIndex = event.resultIndex;
        const transcript = event.results[resultIndex][0].transcript;
        if (transcript && transcript.trim()) {
          processDictatedItems(transcript);
        }
      };

      rec.onerror = (event: any) => {
        console.warn("Erro no reconhecimento de voz:", event.error);
        setIsListening(false);
        if (event.error === 'not-allowed') {
          setVoiceError("Permissão de microfone negada.");
          alert("Permissão de acesso ao microfone negada. Ative nas configurações do navegador.");
        } else {
          setVoiceError(`Erro: ${event.error}`);
        }
      };

      rec.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = rec;
      rec.start();
    } catch (err) {
      console.warn(err);
      setIsListening(false);
      setVoiceError("Falha ao iniciar microfone.");
    }
  };

  const stopVoiceListening = () => {
    vibrate(10);
    playSfx('scratch');
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (e) {
        console.warn(e);
      }
    }
    setIsListening(false);
  };

  const processDictatedItems = (text: string) => {
    // Splits text into multiple items
    // Replace " e " with a comma, " ou " with a comma, " e/ou " with a comma
    let cleanedText = text
      .replace(/\s+e\s+/gi, ',')
      .replace(/\s+ou\s+/gi, ',')
      .replace(/\s+e\/ou\s+/gi, ',');
      
    const items = cleanedText.split(',').map(item => item.trim()).filter(Boolean);
    
    if (items.length === 0) return;

    vibrate(30);
    playSfx('crystal');

    const addedNames: string[] = [];
    setCustomItems(prev => {
      const updated = [...prev];
      items.forEach(rawItem => {
        const capitalized = rawItem.charAt(0).toUpperCase() + rawItem.slice(1);
        const alreadyExists = allListItems.some(existing => existing.name.toLowerCase() === capitalized.toLowerCase()) ||
                              updated.some(existing => existing.name.toLowerCase() === capitalized.toLowerCase());
        
        if (!alreadyExists) {
          updated.push({ name: capitalized, checked: false });
          addedNames.push(capitalized);
        }
      });
      return updated;
    });

    if (addedNames.length > 0) {
      alert(`Adicionado por voz: ${addedNames.join(', ')}`);
    } else {
      alert("Nenhum item novo detectado ou os itens já existem na lista.");
    }
  };

  // Dynamic suggestions block based on list content
  const smartRecommendation = useMemo(() => {
    const listLower = allListItems.map(i => i.name.toLowerCase());
    const hasFruit = listLower.some(n => n.includes('banana') || n.includes('morango') || n.includes('maçã') || n.includes('uva') || n.includes('laranja'));
    const hasYogurt = listLower.some(n => n.includes('iogurte') || n.includes('leite') || n.includes('coalhada'));
    const hasSalad = listLower.some(n => n.includes('alface') || n.includes('folha') || n.includes('rúcula') || n.includes('espinafre') || n.includes('tomate') || n.includes('pepino'));
    const hasMeat = listLower.some(n => n.includes('frango') || n.includes('carne') || n.includes('peixe') || n.includes('bife'));

    if (hasFruit || hasYogurt) {
      return {
        text: 'Sugerimos adicionar Aveia em Flocos Orgânica e Sementes de Chia para complementar suas fibras e dar mais saciedade nas refeições com frutas ou iogurte!',
        itemsToAdd: ['Aveia em Flocos Orgânica', 'Sementes de Chia'],
        reason: 'Saciedade & Fibras 🌾'
      };
    }
    if (hasSalad || hasMeat) {
      return {
        text: 'Detectamos preparos de vegetais ou proteínas. Sugerimos adicionar Azeite de Oliva Extra Virgem para temperos mais saudáveis e gorduras benéficas para o coração.',
        itemsToAdd: ['Azeite de Oliva Extra Virgem'],
        reason: 'Gorduras Saudáveis 🫒'
      };
    }
    return {
      text: 'Recomendamos adicionar Ovos Caipiras Orgânicos à sua lista! É a melhor fonte proteica limpa e versátil para complementar qualquer dieta fitness.',
      itemsToAdd: ['Ovos Caipiras Orgânicos'],
      reason: 'Proteína Coringa 🥚'
    };
  }, [allListItems]);

  const handleAddSuggestedItems = (items: string[]) => {
    vibrate(15);
    playSfx('crystal');
    const toAdd = items.filter(item => 
      !allListItems.some(existing => existing.name.toLowerCase() === item.toLowerCase())
    );
    if (toAdd.length > 0) {
      setCustomItems(prev => [
        ...prev, 
        ...toAdd.map(name => ({ name, checked: false }))
      ]);
    }
  };

  // Comparisons Store Basket Math
  const comparisonResults = useMemo(() => {
    let vvTotal = 0;
    let hpTotal = 0;
    
    const itemsPriceList = allListItems.map(item => {
      const priceVV = getProductPrice(item.name, 'vida_verde');
      const priceHP = getProductPrice(item.name, 'hortifruti_premium');
      
      vvTotal += priceVV.price;
      hpTotal += priceHP.price;

      return {
        name: item.name,
        priceVV: priceVV.price,
        unitVV: priceVV.unit,
        priceHP: priceHP.price,
        unitHP: priceHP.unit,
        cheaper: priceVV.price < priceHP.price ? 'vida_verde' : priceVV.price > priceHP.price ? 'hortifruti_premium' : 'tie'
      };
    });

    const isVVCheaper = vvTotal < hpTotal;
    const savings = Math.abs(vvTotal - hpTotal);

    return {
      itemsPriceList,
      vvTotal,
      hpTotal,
      winner: isVVCheaper ? 'Sacolão Vida Verde' : 'Hortifruti Premium',
      savings: savings.toFixed(2),
      isVVCheaper
    };
  }, [allListItems]);

  // Dynamic suggestedMarkets memo incorporating user geolocation
  const suggestedMarkets = useMemo(() => {
    const [userLat, userLng] = userCoords;
    const computed = SUPERMARKETS_TEMPLATES.map(tpl => {
      const marketLat = userLat + tpl.latOffset;
      const marketLng = userLng + tpl.lngOffset;
      const distanceNum = calculateDistance(userLat, userLng, marketLat, marketLng);
      
      let totalPrice = 0;
      const items = allListItems.map(item => {
        const price = getSupermarketItemPrice(item.name, tpl.priceIndex, tpl.id);
        totalPrice += price;
        return {
          name: item.name,
          price,
          checked: item.checked
        };
      });

      return {
        ...tpl,
        coordinates: { lat: marketLat, lng: marketLng },
        distanceNum,
        distance: distanceNum.toFixed(2),
        totalPrice,
        items,
        address: tpl.addressTemplate
      };
    });

    // Find winners
    let cheapest = computed[0];
    let closest = computed[0];
    
    computed.forEach(m => {
      if (m.totalPrice < cheapest.totalPrice) cheapest = m;
      if (m.distanceNum < closest.distanceNum) closest = m;
    });

    // Best value (balanced price vs distance score)
    const avgPrice = computed.reduce((sum, m) => sum + m.totalPrice, 0) / computed.length;
    const avgDist = computed.reduce((sum, m) => sum + m.distanceNum, 0) / computed.length;
    
    let bestValue = computed[0];
    let bestScore = Infinity;
    
    computed.forEach(m => {
      const priceScore = m.totalPrice / (avgPrice || 1);
      const distScore = m.distanceNum / (avgDist || 1);
      const score = priceScore * 0.65 + distScore * 0.35;
      if (score < bestScore) {
        bestScore = score;
        bestValue = m;
      }
    });

    return {
      markets: computed,
      cheapest,
      closest,
      bestValue
    };
  }, [userCoords, allListItems]);

  const activeMarket = useMemo(() => {
    return suggestedMarkets.markets.find(m => m.id === selectedMarketId) || suggestedMarkets.markets[0];
  }, [suggestedMarkets, selectedMarketId]);

  const handleGetCurrentLocation = () => {
    if (!navigator.geolocation) {
      alert("Geolocalização não é suportada por este navegador.");
      return;
    }
    setIsLocating(true);
    vibrate(10);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setUserCoords([lat, lng]);
        setLocationSource('gps');
        setLocationName('Minha Localização (GPS)');
        setIsLocating(false);
        vibrate(30);
        playSfx('success');
      },
      (err) => {
        console.warn(err);
        setIsLocating(false);
        alert("Não foi possível acessar seu GPS (pode estar bloqueado pelo navegador). Escolha uma das regiões predefinidas!");
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSelectPreset = (preset: typeof PRESET_LOCATIONS[0]) => {
    vibrate(10);
    playSfx('tap');
    setUserCoords(preset.coords);
    setLocationSource('preset');
    setLocationName(preset.name);
  };

  // Audio Promotion announcer
  const handleHearPromo = async (promo: typeof PARTNER_PROMOTIONS[0]) => {
    if (speakingPromoId === promo.id) {
      stopSpeech();
      setSpeakingPromoId(null);
      return;
    }
    vibrate(10);
    setSpeakingPromoId(promo.id);
    await speak(promo.voiceIntro, {
      voice: 'Aoede',
      onEnded: () => setSpeakingPromoId(null),
      onError: () => setSpeakingPromoId(null)
    });
  };

  const toggleCategoryCollapse = (cat: string) => {
    setCollapsedCategories(prev => ({
      ...prev,
      [cat]: !prev[cat]
    }));
  };

  return (
    <div className="w-full max-w-4xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-20">
      
      {/* Header Banner */}
      <div className="w-full bg-gradient-to-br from-emerald-600 via-teal-600 to-emerald-700 text-white p-8 rounded-[36px] shadow-lg relative overflow-hidden">
        <div className="absolute right-0 bottom-0 translate-y-8 translate-x-8 opacity-10">
          <ShoppingBag className="w-48 h-48" />
        </div>
        <div className="relative z-10 space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-white/20 rounded-full text-xs font-bold uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5 animate-pulse text-amber-300" />
            Inteligência de Compras
          </div>
          <h2 className="text-3xl md:text-4xl font-serif font-black tracking-tight leading-tight">
            Economize e Coma Bem
          </h2>
          <p className="text-sm text-emerald-50 max-w-xl font-medium leading-relaxed">
            {SHOW_EXTRAS
              ? 'Organize sua lista baseada no seu plano de nutrição diário, compare preços em tempo real entre estabelecimentos cadastrados e confira ofertas exclusivas de parceiros.'
              : 'Organize sua lista baseada no seu plano de nutrição diário e planeje suas compras e despensa da semana.'}
          </p>
        </div>
      </div>

      {/* Tabs Navigation */}
      <div className="flex overflow-x-auto hide-scrollbar bg-slate-100 dark:bg-slate-800/80 p-1.5 rounded-[24px] shadow-inner gap-1">
        {[
          { id: 'list', label: 'Lista Inteligente', icon: <CheckCircle2 className="w-4 h-4" /> },
          { id: 'scheduler', label: 'Agendador Semanal', icon: <Calendar className="w-4 h-4 text-amber-500" /> },
          ...(SHOW_EXTRAS ? [{ id: 'monitor', label: 'Monitor de Preços & IA', icon: <Sparkles className="w-4 h-4" /> }] : []),
          { id: 'pantry_forecast', label: 'Previsão de Despensa', icon: <History className="w-4 h-4" /> },
          ...(SHOW_EXTRAS
            ? [
                { id: 'compare', label: 'Comparar Preços', icon: <ArrowLeftRight className="w-4 h-4" /> },
                { id: 'promos', label: 'Promoções de Parceiros', icon: <Percent className="w-4 h-4" /> }
              ]
            : [])
        ].map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => {
                vibrate(5);
                playSfx('tap');
                setActiveTab(tab.id as any);
              }}
              className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-2xl text-xs md:text-sm font-extrabold transition-all outline-none border-none cursor-pointer ${
                active 
                  ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-md scale-[1.01]' 
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {tab.icon}
              <span className="hidden sm:inline">{tab.label}</span>
              <span className="sm:hidden">{tab.label.split(' ')[0]}</span>
            </button>
          );
        })}
      </div>

      {/* SEARCH AND ACTIONS CONTROLS */}
      {activeTab !== 'promos' && totalCount > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
          <div className="md:col-span-8 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Pesquisar ingredientes..."
              className="w-full pl-10 pr-4 py-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl text-sm outline-none focus:ring-2 focus:ring-emerald-500 dark:text-white transition-all shadow-sm"
            />
          </div>
          <div className="md:col-span-4 flex flex-wrap justify-end gap-2">
            <button
              onClick={() => {
                vibrate(10);
                playSfx('tap');
                let exportText = "MINHA LISTA DE COMPRAS - NUTRIAI\n";
                exportText += "=================================\n\n";
                Object.entries(groupedItems).forEach(([cat, items]) => {
                  if (items.length > 0) {
                    const catTotal = items.reduce((acc, it) => acc + (costEstimation.itemPriceMap[it.name]?.price || 0), 0);
                    exportText += `[ ${cat.toUpperCase()} ] (Est. R$ ${catTotal.toFixed(2)})\n`;
                    items.forEach(item => {
                      const itemData = costEstimation.itemPriceMap[item.name];
                      const priceStr = itemData ? ` (~R$ ${itemData.price.toFixed(2)}/${itemData.unit})` : '';
                      exportText += `  [${item.checked ? 'X' : ' '}] ${item.name}${priceStr}\n`;
                    });
                    exportText += "\n";
                  }
                });
                exportText += `---------------------------------\n`;
                exportText += `Custo Total Estimado: R$ ${costEstimation.totalListCost.toFixed(2)}\n`;
                if (costEstimation.selectedCount > 0) {
                  exportText += `Selecionados (${costEstimation.selectedCount}): R$ ${costEstimation.selectedIngredientsCost.toFixed(2)}\n`;
                  exportText += `Restante: R$ ${costEstimation.pendingIngredientsCost.toFixed(2)}\n`;
                }
                exportText += `Gerado por NutriAI - Inteligência Nutricional\n`;

                const blob = new Blob([exportText], { type: 'text/plain;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = `Lista_de_Compras_NutriAI_${new Date().toISOString().split('T')[0]}.txt`;
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                URL.revokeObjectURL(url);
              }}
              className="px-3 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-900/30 rounded-2xl border border-slate-200 dark:border-slate-800 transition-all cursor-pointer inline-flex items-center gap-1.5 shadow-sm"
              title="Baixar lista em arquivo de texto (.txt)"
            >
              <FileText className="w-3.5 h-3.5 text-emerald-500" /> Baixar TXT
            </button>
            <button
              onClick={async () => {
                vibrate(15);
                playSfx('success');
                try {
                  const { jsPDF } = await import('jspdf');
                  const doc = new jsPDF();
                  
                  doc.setFillColor(16, 185, 129);
                  doc.rect(0, 0, 210, 30, 'F');
                  
                  doc.setTextColor(255, 255, 255);
                  doc.setFontSize(18);
                  doc.setFont('helvetica', 'bold');
                  doc.text("NutriAI - Lista de Compras Inteligente", 14, 19);
                  
                  doc.setTextColor(100, 100, 100);
                  doc.setFontSize(10);
                  doc.text(`Data: ${new Date().toLocaleDateString()} | Total Estimado: R$ ${costEstimation.totalListCost.toFixed(2)}`, 14, 38);

                  let y = 46;
                  Object.entries(groupedItems).forEach(([cat, items]) => {
                    if (items.length > 0) {
                      if (y > 270) {
                        doc.addPage();
                        y = 20;
                      }
                      doc.setFillColor(240, 253, 244);
                      doc.rect(14, y, 182, 8, 'F');
                      doc.setTextColor(16, 185, 129);
                      doc.setFontSize(11);
                      doc.setFont('helvetica', 'bold');
                      doc.text(cat, 18, y + 6);
                      y += 12;

                      items.forEach(item => {
                        if (y > 280) {
                          doc.addPage();
                          y = 20;
                        }
                        const itemData = costEstimation.itemPriceMap[item.name];
                        const priceStr = itemData ? ` (~R$ ${itemData.price.toFixed(2)}/${itemData.unit})` : '';
                        
                        doc.setTextColor(50, 50, 50);
                        doc.setFontSize(10);
                        doc.setFont('helvetica', 'normal');
                        const checkChar = item.checked ? '[X]' : '[  ]';
                        doc.text(`${checkChar} ${item.name}${priceStr}`, 20, y);
                        y += 7;
                      });
                      y += 4;
                    }
                  });

                  if (y > 260) doc.addPage();
                  y += 6;
                  doc.setDrawColor(200, 200, 200);
                  doc.line(14, y, 196, y);
                  y += 8;
                  doc.setTextColor(16, 185, 129);
                  doc.setFontSize(12);
                  doc.setFont('helvetica', 'bold');
                  doc.text(`Custo Total Estimado: R$ ${costEstimation.totalListCost.toFixed(2)}`, 14, y);
                  y += 6;
                  doc.setTextColor(120, 120, 120);
                  doc.setFontSize(9);
                  doc.text("Valores estimados com base nos preços médios do comércio local. Gerado por NutriAI.", 14, y);

                  doc.save(`Lista_de_Compras_NutriAI_${new Date().toISOString().split('T')[0]}.pdf`);
                } catch (err) {
                  console.error("Erro ao gerar PDF", err);
                  alert("Não foi possível gerar o arquivo PDF. Tente usar a opção Baixar TXT ou Copiar Lista.");
                }
              }}
              className="px-3 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 rounded-2xl shadow-md shadow-emerald-600/20 transition-all cursor-pointer inline-flex items-center gap-1.5"
              title="Gerar e baixar documento em PDF formatado"
            >
              <Download className="w-3.5 h-3.5" /> Baixar PDF
            </button>
            <button
              onClick={() => {
                vibrate(10);
                playSfx('tap');
                let exportText = "🛒 *Minha Lista de Compras - NutriAI*\n\n";
                Object.entries(groupedItems).forEach(([cat, items]) => {
                  if (items.length > 0) {
                    const catTotal = items.reduce((acc, it) => acc + (costEstimation.itemPriceMap[it.name]?.price || 0), 0);
                    exportText += `📦 *${cat}* (Est. R$ ${catTotal.toFixed(2)})\n`;
                    items.forEach(item => {
                      const itemData = costEstimation.itemPriceMap[item.name];
                      const priceStr = itemData ? ` (~R$ ${itemData.price.toFixed(2)}/${itemData.unit})` : '';
                      exportText += `- [${item.checked ? 'x' : ' '}] ${item.name}${priceStr}\n`;
                    });
                    exportText += "\n";
                  }
                });
                exportText += `💰 *Custo Total Estimado:* R$ ${costEstimation.totalListCost.toFixed(2)}\n`;
                if (costEstimation.selectedCount > 0) {
                  exportText += `🛒 *Selecionados no Carrinho (${costEstimation.selectedCount} itens):* R$ ${costEstimation.selectedIngredientsCost.toFixed(2)}\n`;
                  exportText += `⏳ *Restante a Comprar:* R$ ${costEstimation.pendingIngredientsCost.toFixed(2)}\n`;
                }
                exportText += `📍 Preços médios estimados com base no comércio local.\n`;
                navigator.clipboard.writeText(exportText)
                  .then(() => { vibrate(30); playSfx('success'); })
                  .catch(() => alert("Erro ao copiar a lista."));
              }}
              className="px-4 py-3 text-xs font-black text-white bg-emerald-600 hover:bg-emerald-700 rounded-2xl shadow-lg shadow-emerald-600/20 transition-all cursor-pointer inline-flex items-center gap-2"
              title="Copiar texto formatado para a área de transferência"
            >
              <FileText className="w-4 h-4" /> Copiar para WhatsApp
            </button>
            <button
              onClick={handleClearAll}
              className="px-3 py-2.5 text-xs font-bold text-rose-500 hover:text-white hover:bg-rose-500 rounded-2xl border border-rose-200 dark:border-rose-950 transition-all cursor-pointer inline-flex items-center gap-1.5 shadow-sm"
              title="Limpar todos os itens da lista"
            >
              <Trash2 className="w-3.5 h-3.5" /> Limpar
            </button>
          </div>
        </div>
      )}

      {/* MAIN VIEWPORT PANELS */}
      <div className="min-h-[300px]">
        {/* LIST EMPTY FALLBACK */}
        {totalCount === 0 && activeTab !== 'promos' && (
          <div className="text-center py-16 bg-white dark:bg-slate-900/40 rounded-[32px] border border-slate-100 dark:border-slate-800/80 p-8 space-y-4">
            <ShoppingBag className="w-16 h-16 mx-auto text-slate-300 dark:text-slate-700" />
            <h3 className="font-serif text-2xl font-bold text-slate-700 dark:text-slate-300">Sua Lista Está Vazia</h3>
            <p className="text-slate-500 dark:text-slate-400 text-sm max-w-md mx-auto leading-relaxed">
              Adicione receitas no plano alimentar semanal para povoar sua lista de ingredientes de forma automática, ou adicione itens saudáveis avulsos abaixo!
            </p>
            
            <div className="max-w-md mx-auto pt-4">
              <form onSubmit={handleAddCustom} className="flex gap-2">
                <input
                  type="text"
                  value={newCustomName}
                  onChange={(e) => setNewCustomName(e.target.value)}
                  placeholder="Ex: Peito de Frango, Banana, Aveia..."
                  className="flex-1 min-w-0 px-4 py-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <button
                  type="button"
                  data-malu-voice-id="Aoede"
                  onClick={isListening ? stopVoiceListening : startVoiceListening}
                  className={`p-3 rounded-2xl transition-all cursor-pointer flex items-center justify-center shrink-0 border-none ${
                    isListening 
                      ? 'bg-rose-500 hover:bg-rose-600 text-white animate-pulse' 
                      : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-600 dark:bg-indigo-950/30 dark:hover:bg-indigo-900/40 dark:text-indigo-400'
                  }`}
                  title="Ditar itens para a lista"
                >
                  {isListening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                </button>
                <button
                  type="submit"
                  className="px-4 py-3 sm:px-6 bg-emerald-500 hover:bg-emerald-600 text-white rounded-2xl font-bold text-xs shrink-0 flex items-center gap-1.5 transition-all outline-none"
                >
                  <Plus className="w-4 h-4" />
                  <span className="hidden sm:inline">Adicionar</span>
                </button>
              </form>
              {isListening && (
                <div className="mt-2 text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-2 justify-center font-bold animate-pulse">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block animate-ping" />
                  Ouvindo... Dite um ou mais itens (Ex: "banana, maçã e aveia")
                </div>
              )}
              {voiceError && (
                <div className="mt-2 text-xs text-rose-500 flex items-center gap-1 justify-center font-bold">
                  <AlertCircle className="w-3.5 h-3.5" />
                  {voiceError}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 1: LISTA INTELIGENTE */}
        {activeTab === 'list' && totalCount > 0 && (
          <div className="space-y-6">
            
            {/* AI Budget & Price Monitor Section */}
            {SHOW_EXTRAS && (
              <BudgetPriceMonitor
                items={allListItems.map(i => ({ name: i.name, checked: i.checked }))}
                budgetLimit={budgetLimit}
                onBudgetLimitChange={setBudgetLimit}
                appliedSubstitutions={appliedSubstitutions}
                onApplySubstitution={handleApplySubstitution}
                onApplyAllSubstitutions={handleApplyAllSubstitutions}
                onUndoSubstitution={handleUndoSubstitution}
                userLocationName={locationName}
              />
            )}

            {/* AI Pantry Depletion Predictor & Budget-Aware Restock */}
            <PantryDepletionPredictor
              shoppingItems={allListItems.map(i => ({ name: i.name, checked: i.checked }))}
              currentTotalCost={costEstimation.totalListCost}
              budgetLimit={budgetLimit}
              onAddItemToShoppingList={handleAddItemFromPantry}
              onAddMultipleItemsToShoppingList={handleAddMultipleItemsFromPantry}
            />

            {/* Progress Card */}
            <div
              data-testid="shopping-progress-card"
              className={`bg-white dark:bg-slate-900/60 rounded-[32px] p-6 shadow-sm border transition-colors duration-300 flex flex-col sm:flex-row items-center justify-between gap-6 ${
                progressJustConfirmed
                  ? 'border-emerald-300 dark:border-emerald-700/70'
                  : 'border-slate-100 dark:border-slate-800/80'
              }`}
            >
              <div className="space-y-1 text-center sm:text-left">
                <div className="flex items-center justify-center sm:justify-start gap-2">
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Seu Progresso de Compras</p>
                  {(progressJustConfirmed || progressPercent === 100) && (
                    <motion.span
                      key={progressPercent === 100 ? 'complete' : 'updated'}
                      data-testid="shopping-progress-confirm-status"
                      initial={{ opacity: 0, y: 2 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2 }}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{progressPercent === 100 ? 'Lista concluída!' : 'Progresso atualizado'}</span>
                    </motion.span>
                  )}
                </div>
                <h4 className="font-serif text-2xl font-black text-slate-800 dark:text-white tabular-nums">
                  {completedCount} de {totalCount} itens adquiridos
                </h4>
              </div>
              <div className="flex items-center gap-4 w-full sm:w-auto">
                <div className="flex-1 sm:w-40 bg-slate-100 dark:bg-slate-800 rounded-full h-3 overflow-hidden">
                  <div 
                    className="bg-emerald-500 h-full transition-all duration-500 ease-out" 
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
                <motion.span
                  key={progressPercent}
                  initial={progressJustConfirmed ? { scale: 1.15 } : false}
                  animate={{ scale: 1 }}
                  transition={{ duration: 0.25 }}
                  className="font-mono font-black text-xl text-emerald-600 dark:text-emerald-400 tabular-nums"
                >
                  {progressPercent}%
                </motion.span>
              </div>
            </div>

            {/* Estimated Cost Summary Card based on average local prices */}
            <div className="bg-gradient-to-br from-white to-emerald-50/40 dark:from-slate-900/80 dark:to-emerald-950/20 rounded-[32px] p-6 shadow-sm border border-emerald-100/80 dark:border-emerald-900/40 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-emerald-100/60 dark:border-emerald-900/30 pb-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 dark:bg-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400 font-bold shrink-0">
                    <DollarSign className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="font-serif font-black text-slate-800 dark:text-white text-lg leading-tight">
                        Estimativa de Custo Local
                      </h4>
                      <span className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                        Média Regional
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                      {SHOW_EXTRAS
                        ? 'Calculado com base na média de preços de sacolões e mercados da sua região'
                        : 'Estimativa calculada com base nos valores médios dos itens da sua lista'}
                    </p>
                  </div>
                </div>
                
                <div className="text-left sm:text-right">
                  <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">Média por item</span>
                  <span className="text-sm font-mono font-black text-slate-700 dark:text-slate-200">
                    ~R$ {costEstimation.averagePerItem.toFixed(2)}
                  </span>
                </div>
              </div>

              {/* Key Metrics Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* Selected / In-cart Cost */}
                <div className={`p-4 rounded-2xl border transition-all ${
                  costEstimation.selectedCount > 0 
                    ? 'bg-emerald-500/10 dark:bg-emerald-500/15 border-emerald-300 dark:border-emerald-700/60 shadow-sm' 
                    : 'bg-white/60 dark:bg-slate-800/40 border-slate-200/80 dark:border-slate-800'
                }`}>
                  <div className="flex items-center justify-between text-slate-400 mb-1">
                    <span className="text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                      Itens Selecionados
                    </span>
                    <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      {costEstimation.selectedCount}/{costEstimation.totalCount}
                    </span>
                  </div>
                  <div className="text-2xl font-mono font-black text-emerald-600 dark:text-emerald-400">
                    R$ {costEstimation.selectedIngredientsCost.toFixed(2)}
                  </div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 font-medium">
                    {costEstimation.selectedCount === 0 
                      ? 'Marque itens na lista para calcular' 
                      : `${Math.round((costEstimation.selectedIngredientsCost / (costEstimation.totalListCost || 1)) * 100)}% do orçamento total`}
                  </p>
                </div>

                {/* Total Estimated List Cost */}
                <div className="p-4 rounded-2xl bg-white/80 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 shadow-sm">
                  <div className="flex items-center justify-between text-slate-400 mb-1">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Total Estimado da Lista
                    </span>
                    <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                      {costEstimation.totalCount} itens
                    </span>
                  </div>
                  <div className="text-2xl font-mono font-black text-slate-800 dark:text-white">
                    R$ {costEstimation.totalListCost.toFixed(2)}
                  </div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 font-medium">
                    Para todos os ingredientes planejados
                  </p>
                </div>

                {/* Pending / Remaining Cost */}
                <div className="p-4 rounded-2xl bg-white/60 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
                  <div className="flex items-center justify-between text-slate-400 mb-1">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                      Restante a Comprar
                    </span>
                    <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                      {costEstimation.totalCount - costEstimation.selectedCount} pendentes
                    </span>
                  </div>
                  <div className="text-2xl font-mono font-black text-slate-600 dark:text-slate-300">
                    R$ {costEstimation.pendingIngredientsCost.toFixed(2)}
                  </div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 font-medium">
                    Falta adquirir no carrinho
                  </p>
                </div>
              </div>

              {/* Category subtotal breakdown */}
              {Object.keys(costEstimation.categoryTotals).length > 0 && (
                <div className="pt-2 flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mr-1">
                    Subtotais:
                  </span>
                  {Object.entries(costEstimation.categoryTotals).map(([cat, info]) => (
                    <span 
                      key={cat}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white dark:bg-slate-800/80 border border-slate-200/60 dark:border-slate-700/60 text-[11px] font-semibold text-slate-600 dark:text-slate-300 shadow-xs"
                    >
                      <span>{cat}:</span>
                      <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        R$ {info.total.toFixed(2)}
                      </span>
                      {info.selected > 0 && (
                        <span className="text-[9px] text-emerald-500 font-bold">
                          (R$ {info.selected.toFixed(2)} sel.)
                        </span>
                      )}
                    </span>
                  ))}
                </div>
              )}

              {/* Category Cost Distribution Recharts Bar Chart */}
              {costEstimation.chartData.length > 0 && (
                <div className="pt-4 border-t border-emerald-100/60 dark:border-emerald-900/30 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-xl bg-emerald-500/10 dark:bg-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
                        <BarChart3 className="w-4 h-4" />
                      </div>
                      <div>
                        <h5 className="text-xs font-bold text-slate-800 dark:text-white uppercase tracking-wider">
                          Distribuição de Custos por Categoria
                        </h5>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">
                          Hortifrúti, Proteínas, Grãos e outros grupos da lista
                        </p>
                      </div>
                    </div>

                    {/* View Mode Switcher */}
                    <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100/80 dark:bg-slate-800/80 border border-slate-200/50 dark:border-slate-700/50 self-start sm:self-auto">
                      <button
                        type="button"
                        onClick={() => setChartViewMode('total')}
                        className={`px-3 py-1 text-[11px] font-bold rounded-lg transition-all border-none cursor-pointer ${
                          chartViewMode === 'total'
                            ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-xs'
                            : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 bg-transparent'
                        }`}
                      >
                        Total por Grupo
                      </button>
                      <button
                        type="button"
                        onClick={() => setChartViewMode('status')}
                        className={`px-3 py-1 text-[11px] font-bold rounded-lg transition-all border-none cursor-pointer ${
                          chartViewMode === 'status'
                            ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-xs'
                            : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 bg-transparent'
                        }`}
                      >
                        No Carrinho vs Pendente
                      </button>
                    </div>
                  </div>

                  {/* Recharts Bar Chart Container */}
                  <div className="w-full h-64 min-h-[256px] pt-1">
                    <ResponsiveContainer width="100%" height="100%">
                      <RechartsBarChart
                        data={costEstimation.chartData}
                        margin={{ top: 12, right: 12, left: -16, bottom: 6 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#94a3b8" strokeOpacity={0.15} />
                        <XAxis 
                          dataKey="shortName" 
                          tick={{ fontSize: 11, fill: '#64748b', fontWeight: 600 }}
                          tickLine={false}
                          axisLine={{ stroke: '#cbd5e1', strokeOpacity: 0.3 }}
                        />
                        <YAxis 
                          tick={{ fontSize: 10, fill: '#94a3b8', fontFamily: 'monospace' }}
                          tickLine={false}
                          axisLine={false}
                          tickFormatter={(val) => `R$${val}`}
                        />
                        <RechartsTooltip content={<CustomCategoryCostTooltip />} cursor={{ fill: 'rgba(16, 185, 129, 0.06)' }} />
                        {chartViewMode === 'total' ? (
                          <Bar 
                            dataKey="total" 
                            name="Custo Total"
                            radius={[8, 8, 0, 0]} 
                            maxBarSize={48}
                          >
                            {costEstimation.chartData.map((entry, index) => (
                              <Cell key={`cell-${index}`} fill={entry.color} />
                            ))}
                          </Bar>
                        ) : (
                          <>
                            <Bar 
                              dataKey="selected" 
                              name="No Carrinho" 
                              stackId="costStack"
                              fill="#10B981" 
                              maxBarSize={48} 
                            />
                            <Bar 
                              dataKey="pending" 
                              name="Pendente" 
                              stackId="costStack"
                              fill="#94A3B8" 
                              radius={[8, 8, 0, 0]} 
                              maxBarSize={48} 
                            />
                          </>
                        )}
                      </RechartsBarChart>
                    </ResponsiveContainer>
                  </div>

                  {/* Interactive Category Chips Legend */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {costEstimation.chartData.map((item) => (
                      <div
                        key={item.category}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white dark:bg-slate-800/80 border border-slate-200/60 dark:border-slate-700/60 text-[11px] font-medium text-slate-700 dark:text-slate-300 shadow-xs"
                      >
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                        <span className="font-semibold">{item.shortName}:</span>
                        <span className="font-mono font-bold text-slate-900 dark:text-white">
                          R$ {item.total.toFixed(2)}
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono">({item.percent}%)</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Proactive Replenishment Alert Banner if items exist */}
            {customItems.some((i) => i.source === 'proactive-replenishment') && (
              <div
                id="shopping-proactive-replenishment-badge-banner"
                data-testid="shopping-proactive-replenishment-badge-banner"
                className="bg-gradient-to-r from-teal-500/15 via-emerald-500/10 to-teal-600/10 dark:from-teal-950/40 dark:via-emerald-950/20 dark:to-teal-900/30 border border-teal-300 dark:border-teal-700/60 rounded-[28px] p-4.5 shadow-sm flex items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-teal-600 text-white shadow-md shadow-teal-600/20 shrink-0">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div>
                    <h5 className="font-bold text-slate-800 dark:text-white flex items-center gap-2">
                      <span>{t('shopping_proactive_banner_title', 'Itens de Reposição Proativa')}</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-100 text-teal-800 dark:bg-teal-900/60 dark:text-teal-200">
                        {customItems.filter((i) => i.source === 'proactive-replenishment').length}{' '}
                        {customItems.filter((i) => i.source === 'proactive-replenishment').length === 1
                          ? 'item'
                          : 'itens'}
                      </span>
                    </h5>
                    <p className="text-slate-600 dark:text-slate-400 text-[11px] mt-0.5">
                      {t(
                        'shopping_proactive_banner_desc',
                        'Quantidades calculadas automaticamente com base no histórico de consumo e itens com validade próxima na sua Despensa.'
                      )}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Custom item quick adder */}
            <div className="bg-white dark:bg-slate-900/60 rounded-[32px] p-6 border border-slate-100 dark:border-slate-800/80 shadow-sm space-y-3">
              <label className="text-xs font-bold text-slate-400 uppercase tracking-widest block">Adicionar Novo Alimento Avulso</label>
              <form onSubmit={handleAddCustom} className="flex gap-2">
                <input
                  type="text"
                  value={newCustomName}
                  onChange={(e) => setNewCustomName(e.target.value)}
                  placeholder="Ex: Ovos, Abacate, Whey Protein..."
                  className="flex-1 min-w-0 px-4 py-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <button
                  type="button"
                  data-malu-voice-id="Aoede"
                  onClick={isListening ? stopVoiceListening : startVoiceListening}
                  className={`p-3 rounded-2xl transition-all cursor-pointer flex items-center justify-center shrink-0 border-none ${
                    isListening 
                      ? 'bg-rose-500 hover:bg-rose-600 text-white animate-pulse' 
                      : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-600 dark:bg-indigo-950/30 dark:hover:bg-indigo-900/40 dark:text-indigo-400'
                  }`}
                  title="Ditar itens para a lista"
                >
                  {isListening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                </button>
                <button
                  type="submit"
                  className="px-4 py-3 sm:px-6 bg-emerald-500 hover:bg-emerald-600 text-white rounded-2xl font-bold text-xs shrink-0 flex items-center gap-1.5 transition-all outline-none border-none"
                >
                  <Plus className="w-4 h-4" />
                  <span className="hidden sm:inline">Adicionar</span>
                </button>
              </form>
              {isListening && (
                <div className="mt-2 text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-2 justify-center font-bold animate-pulse">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block animate-ping" />
                  Ouvindo... Dite um ou mais itens (Ex: "ovos, abacate e couve")
                </div>
              )}
              {voiceError && (
                <div className="mt-2 text-xs text-rose-500 flex items-center gap-1 justify-center font-bold">
                  <AlertCircle className="w-3.5 h-3.5" />
                  {voiceError}
                </div>
              )}
            </div>

            {/* Consolidated Weekly Summary & Filter Controls */}
            <div
              data-testid="weekly-consolidation-summary"
              className="bg-white dark:bg-slate-900/60 rounded-[28px] p-5 border border-emerald-200/70 dark:border-emerald-900/50 shadow-sm space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <PackageCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="font-serif font-bold text-slate-900 dark:text-white text-base">
                      Lista Consolidada do Plano Semanal
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {consolidatedWeekly.totalRecipesScanned} receitas unificadas · {toBuyCount} a comprar · {haveAtHomeCount} já possui em casa
                      {costEstimation.homeSavedCost > 0 && (
                        <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                          {' '}· Economia de ~R$ {costEstimation.homeSavedCost.toFixed(2)}
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                {consolidatedWeekly.items.some((i) => i.inPantry && !i.haveAtHome) && (
                  <button
                    type="button"
                    data-testid="btn-sync-pantry-home"
                    onClick={handleSyncPantryAsHome}
                    className="px-3.5 py-2 rounded-xl bg-teal-50 dark:bg-teal-900/40 hover:bg-teal-100 text-teal-700 dark:text-teal-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer border border-teal-300/60 dark:border-teal-700/60 shrink-0"
                  >
                    <Home className="w-3.5 h-3.5" />
                    <span>Marcar Despensa como "Já Tenho"</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {[
                  { id: 'all', label: `Todos (${totalCount})` },
                  { id: 'to_buy', label: `Faltam Comprar (${toBuyCount})` },
                  { id: 'have_at_home', label: `Já Possuo em Casa (${haveAtHomeCount})` },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    data-testid={`btn-home-filter-${f.id}`}
                    onClick={() => setHomeFilterMode(f.id as any)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                      homeFilterMode === f.id
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : 'bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
                {haveAtHomeCount > 0 && homeFilterMode !== 'to_buy' && (
                  <button
                    type="button"
                    data-testid="btn-hide-stock-from-list"
                    onClick={() => setHomeFilterMode('to_buy')}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 hover:bg-rose-100 cursor-pointer flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Ocultar Itens em Estoque ({haveAtHomeCount})</span>
                  </button>
                )}
              </div>
            </div>

            {/* Categorized Supermarket Sections Folders */}
            <div className="space-y-4">
              {orderedSectionKeys.length === 0 ? (
                <div className="text-center py-8 bg-white dark:bg-slate-900/40 rounded-[28px] border border-slate-100 dark:border-slate-800 text-sm text-slate-500 dark:text-slate-400">
                  Nenhum ingrediente encontrado para o filtro selecionado.
                </div>
              ) : (
                orderedSectionKeys.map((category) => {
                  const isCollapsed = collapsedCategories[category];
                  const items = groupedItems[category] || [];
                  const sectionMeta = SUPERMARKET_SECTIONS.find((s) => s.id === category);
                  const checkedInCat = items.filter((i) => i.checked || i.haveAtHome).length;

                  return (
                    <div
                      key={category}
                      data-testid={`supermarket-section-${category}`}
                      className="bg-white dark:bg-slate-900/40 rounded-[28px] border border-slate-100 dark:border-slate-800/80 overflow-hidden shadow-sm transition-all"
                    >
                      {/* Folder Header */}
                      <button
                        onClick={() => toggleCategoryCollapse(category)}
                        className="w-full px-6 py-4 flex items-center justify-between hover:bg-slate-50/50 dark:hover:bg-slate-800/20 text-left border-none outline-none cursor-pointer transition-colors"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-full bg-emerald-500/10 dark:bg-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400 font-bold">
                            {sectionMeta?.icon || '📦'}
                          </div>
                          <div>
                            <h4 className="font-serif font-bold text-slate-800 dark:text-white text-base leading-tight">
                              {category}
                            </h4>
                            <div className="flex items-center gap-2 text-[10px] text-slate-400 font-medium font-mono">
                              <span>
                                {checkedInCat} de {items.length} resolvidos
                              </span>
                              <span>•</span>
                              <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                                Est. R$ {(costEstimation.categoryTotals[category]?.total || 0).toFixed(2)}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="text-slate-400">
                          {isCollapsed ? <ChevronDown className="w-5 h-5" /> : <ChevronUp className="w-5 h-5" />}
                        </div>
                      </button>

                      {/* Folder Items */}
                      <AnimatePresence initial={false}>
                        {!isCollapsed && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.25 }}
                            className="border-t border-slate-100 dark:border-slate-800/60 overflow-hidden"
                          >
                            <ul className="divide-y divide-slate-100 dark:divide-slate-800/60">
                              {items.map((item, idx) => {
                                const itemPricing = costEstimation.itemPriceMap[item.name];
                                const isJustConfirmed = !!recentlyConfirmedMap[item.normalizedKey];
                                return (
                                  <li
                                    key={`${item.normalizedKey}-${idx}`}
                                    data-testid={`shopping-row-${item.normalizedKey}`}
                                    className={`group flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-6 py-3 transition-colors duration-300 ${
                                      isJustConfirmed && item.checked
                                        ? 'bg-emerald-50/80 dark:bg-emerald-950/30'
                                        : item.haveAtHome
                                        ? 'bg-emerald-50/40 dark:bg-emerald-950/15'
                                        : 'hover:bg-slate-50/20 dark:hover:bg-slate-800/10'
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      data-testid={`shopping-item-toggle-${item.normalizedKey}`}
                                      aria-pressed={item.checked}
                                      onClick={() => toggleItem(item.name, item.isCustom, item.normalizedKey)}
                                      className="flex-1 flex items-center gap-3 text-left border-none outline-none bg-transparent cursor-pointer min-w-0 min-h-[44px] py-1"
                                    >
                                      <AnimatedShoppingCheckmark
                                        checked={item.checked}
                                        justConfirmed={isJustConfirmed}
                                        itemKey={item.normalizedKey}
                                      />
                                      <div className="min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                          <span
                                            className={`text-sm font-semibold truncate transition-all duration-200 ${
                                              item.checked || item.haveAtHome
                                                ? 'text-slate-400 line-through'
                                                : 'text-slate-700 dark:text-slate-200'
                                            }`}
                                          >
                                            {item.name}
                                          </span>
                                          {isJustConfirmed && item.checked && (
                                            <motion.span
                                              key="inline-confirmed"
                                              data-testid={`item-confirm-feedback-${item.normalizedKey}`}
                                              initial={{ opacity: 0, x: -4 }}
                                              animate={{ opacity: 1, x: 0 }}
                                              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                                              className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap shrink-0"
                                            >
                                              {t('shopping_item_confirmed', 'Confirmado')}
                                            </motion.span>
                                          )}
                                          {item.quantity && (
                                            <span
                                              data-testid={`consolidated-qty-${item.normalizedKey}`}
                                              className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-mono font-bold shrink-0"
                                            >
                                              {item.quantity}
                                            </span>
                                          )}
                                          {item.occurrences > 1 && (
                                            <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 rounded">
                                              {item.occurrences}x no plano
                                            </span>
                                          )}
                                          {item.inPantry && (
                                            <span className="text-[10px] font-semibold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 px-1.5 py-0.5 rounded">
                                              Na despensa{item.pantryMatchQuantity ? ` (${item.pantryMatchQuantity})` : ''}
                                            </span>
                                          )}
                                        </div>
                                        {item.recipesUsed && item.recipesUsed.length > 0 && (
                                          <p className="text-[10px] text-slate-400 truncate mt-0.5">
                                            Receitas: {Array.from(new Set(item.recipesUsed.map((r) => r.recipeName))).slice(0, 2).join(', ')}
                                            {new Set(item.recipesUsed.map((r) => r.recipeName)).size > 2
                                              ? ` +${new Set(item.recipesUsed.map((r) => r.recipeName)).size - 2}`
                                              : ''}
                                          </p>
                                        )}
                                      </div>

                                      {item.source === 'proactive-replenishment' ? (
                                        <span
                                          data-testid="shopping-item-proactive-origin"
                                          className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800/60 px-2 py-0.5 rounded-md whitespace-nowrap shrink-0 tabular-nums"
                                        >
                                          <Sparkles className="w-3 h-3 text-teal-600 dark:text-teal-400" />
                                          <span>{t('shopping_origin_proactive', 'Reposição Proativa (Consumo Histórico)')}</span>
                                          {item.quantity && (
                                            <span className="px-1 bg-teal-100/80 dark:bg-teal-900/80 rounded text-[10px] text-teal-900 dark:text-teal-100 font-bold">
                                              {item.quantity}
                                            </span>
                                          )}
                                          {typeof item.daysUntilSpoil === 'number'
                                            ? item.daysUntilSpoil <= 0
                                              ? ` · ${t('today_or_expired', 'Vence hoje')}`
                                              : ` · ${item.daysUntilSpoil}d`
                                            : ''}
                                        </span>
                                      ) : item.source === 'expiration-intelligence' ? (
                                        <span
                                          data-testid="shopping-item-exp-intel-origin"
                                          className="text-[11px] text-amber-700 dark:text-amber-400 font-medium whitespace-nowrap shrink-0 tabular-nums"
                                        >
                                          · {t('shopping_origin_exp_intel', 'Reposição (Inteligência de Validade)')}
                                          {typeof item.daysUntilSpoil === 'number'
                                            ? item.daysUntilSpoil <= 0
                                              ? ` · ${t('today_or_expired', 'Vence hoje')}`
                                              : ` · ${item.daysUntilSpoil}d`
                                            : ''}
                                        </span>
                                      ) : (
                                        item.isCustom && (
                                          <span className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-400 text-[8px] rounded font-bold uppercase tracking-wider shrink-0">
                                            Avulso
                                          </span>
                                        )
                                      )}
                                    </button>

                                    <div className="flex items-center gap-2 shrink-0 ml-auto sm:ml-3">
                                      <button
                                        type="button"
                                        data-testid={`btn-suggest-dishes-${item.normalizedKey}`}
                                        onClick={() => {
                                          vibrate(8);
                                          playSfx('tap');
                                          setSelectedDishTarget({
                                            name: item.name,
                                            normalizedKey: item.normalizedKey,
                                            section: item.section,
                                            quantity: item.quantity,
                                            recipesUsed: item.recipesUsed,
                                          });
                                        }}
                                        className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer border bg-amber-50/80 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 border-amber-200/80 dark:border-amber-800/50 hover:border-amber-400 whitespace-nowrap shrink-0 min-h-[36px]"
                                        title="Ver sugestões de pratos com este item para evitar desperdício"
                                      >
                                        <ChefHat className="w-3.5 h-3.5" />
                                        <span>{t('shopping_item_dishes_btn', 'Pratos')}</span>
                                      </button>

                                      <button
                                        type="button"
                                        data-testid={`btn-have-at-home-${item.normalizedKey}`}
                                        aria-pressed={item.haveAtHome}
                                        onClick={() => toggleHaveAtHome(item.normalizedKey, item.name)}
                                        className={`px-2.5 py-1 rounded-xl text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer border min-h-[36px] ${
                                          item.haveAtHome
                                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                                            : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                                        }`}
                                        title="Marcar ou desmarcar que você já possui este item em casa"
                                      >
                                        <Home className="w-3 h-3" />
                                        <span>{item.haveAtHome ? 'Já tenho em casa' : 'Já tenho'}</span>
                                      </button>

                                      {itemPricing && (
                                        <span
                                          className={`text-xs font-mono font-bold px-2 py-0.5 rounded-lg transition-all ${
                                            item.checked || item.haveAtHome
                                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200/50 dark:border-emerald-800/40'
                                              : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                                          }`}
                                        >
                                          ~R$ {itemPricing.price.toFixed(2)}
                                          <span className="text-[10px] text-slate-400 ml-0.5">/{itemPricing.unit}</span>
                                        </span>
                                      )}

                                      {item.isCustom && (
                                        <button
                                          onClick={() => handleRemoveCustom(item.name)}
                                          className="p-1 text-slate-400 hover:text-rose-500 transition-colors cursor-pointer opacity-0 group-hover:opacity-100 focus:opacity-100 border-none bg-transparent outline-none"
                                          title="Excluir item"
                                        >
                                          <Trash2 className="w-4 h-4" />
                                        </button>
                                      )}
                                    </div>
                                  </li>
                                );
                              })}
                            </ul>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })
              )}
            </div>

            {/* Smart recommendation block */}
            <div className="bg-emerald-500/5 dark:bg-emerald-500/10 border border-emerald-100 dark:border-emerald-900/30 rounded-[32px] p-6 space-y-4 shadow-sm">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-emerald-500/15 flex items-center justify-center text-emerald-500 shrink-0">
                  <Sparkles className="w-5 h-5 animate-pulse" />
                </div>
                <div>
                  <h5 className="font-bold text-slate-900 dark:text-white text-sm">IA Sugestão Nutricional Inteligente</h5>
                  <span className="text-[10px] bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 rounded font-black uppercase tracking-wider">
                    {smartRecommendation.reason}
                  </span>
                </div>
              </div>
              
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed font-semibold">
                {smartRecommendation.text}
              </p>

              <div className="flex flex-wrap gap-2 pt-2">
                {smartRecommendation.itemsToAdd.map(item => {
                  const isAlreadyAdded = allListItems.some(existing => existing.name.toLowerCase() === item.toLowerCase());
                  return (
                    <button
                      key={item}
                      disabled={isAlreadyAdded}
                      onClick={() => handleAddSuggestedItems([item])}
                      className={`px-4 py-2 rounded-xl text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1 ${
                        isAlreadyAdded 
                          ? 'bg-slate-100 text-slate-400 dark:bg-slate-800' 
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-emerald-500/10'
                      }`}
                    >
                      {isAlreadyAdded ? (
                        <>
                          <Check className="w-3.5 h-3.5" /> Adicionado
                        </>
                      ) : (
                        <>
                          <Plus className="w-3.5 h-3.5" /> Adicionar {item}
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

          </div>
        )}

        {/* TAB 2: MONITOR DE PREÇOS & SUGESTÕES ECONÔMICAS IA */}
        {SHOW_EXTRAS && activeTab === 'monitor' && (
          <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-300">
            <BudgetPriceMonitor
              items={allListItems.map(i => ({ name: i.name, checked: i.checked }))}
              budgetLimit={budgetLimit}
              onBudgetLimitChange={setBudgetLimit}
              appliedSubstitutions={appliedSubstitutions}
              onApplySubstitution={handleApplySubstitution}
              onApplyAllSubstitutions={handleApplyAllSubstitutions}
              onUndoSubstitution={handleUndoSubstitution}
              userLocationName={locationName}
            />

            <PantryDepletionPredictor
              shoppingItems={allListItems.map(i => ({ name: i.name, checked: i.checked }))}
              currentTotalCost={costEstimation.totalListCost}
              budgetLimit={budgetLimit}
              onAddItemToShoppingList={handleAddItemFromPantry}
              onAddMultipleItemsToShoppingList={handleAddMultipleItemsFromPantry}
            />
          </div>
        )}

        {/* TAB SCHEDULER: SMART SHOPPING SCHEDULER */}
        {activeTab === 'scheduler' && (
          <SmartShoppingScheduler
            mealPlan={mealPlan}
            profile={null}
            onNavigateToShoppingList={() => setActiveTab('list')}
          />
        )}

        {/* TAB 3: PREVISÃO DE DESPENSA & REPOSIÇÃO INTELIGENTE (IA) */}
        {activeTab === 'pantry_forecast' && (
          <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-300">
            <PantryDepletionPredictor
              shoppingItems={allListItems.map(i => ({ name: i.name, checked: i.checked }))}
              currentTotalCost={costEstimation.totalListCost}
              budgetLimit={budgetLimit}
              onAddItemToShoppingList={handleAddItemFromPantry}
              onAddMultipleItemsToShoppingList={handleAddMultipleItemsFromPantry}
            />

            {/* Quick summary of current shopping list items vs predicted essentials */}
            <div className="bg-white dark:bg-slate-900/60 rounded-[28px] p-6 shadow-sm border border-slate-100 dark:border-slate-800/80 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <span className="p-2 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                    <History className="w-4 h-4" />
                  </span>
                  <h4 className="font-serif font-black text-slate-800 dark:text-white text-base">
                    Como a Previsão de Despensa Funciona
                  </h4>
                </div>
                <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                  NutriAI Smart Inventory
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-slate-600 dark:text-slate-300 font-medium">
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 space-y-1.5">
                  <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-full bg-indigo-500 text-white flex items-center justify-center text-[10px] font-black">1</span>
                    <span>Análise do Histórico</span>
                  </div>
                  <p className="text-slate-500 dark:text-slate-400 text-[11px] leading-relaxed">
                    A IA analisa a frequência em que os alimentos aparecem no seu cardápio e calcula a taxa diária média de esgotamento.
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 space-y-1.5">
                  <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-full bg-indigo-500 text-white flex items-center justify-center text-[10px] font-black">2</span>
                    <span>Checagem Orçamentária</span>
                  </div>
                  <p className="text-slate-500 dark:text-slate-400 text-[11px] leading-relaxed">
                    Antes de sugerir, a IA verifica se a inclusão do item mantém sua lista dentro do teto de gastos configurado (R$ {budgetLimit.toFixed(2)}).
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 space-y-1.5">
                  <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-full bg-indigo-500 text-white flex items-center justify-center text-[10px] font-black">3</span>
                    <span>Reposição em 1 Toque</span>
                  </div>
                  <p className="text-slate-500 dark:text-slate-400 text-[11px] leading-relaxed">
                    Adicione itens que estão acabando diretamente à sua lista de compras com um clique, sem esquecer nenhum ingrediente vital.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: COMPARADOR DE ESTABELECIMENTOS GEOLOCALIZADO */}
        {SHOW_EXTRAS && activeTab === 'compare' && totalCount > 0 && (
          <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-300">
            
            {/* Geolocation Controls Card */}
            <div className="bg-white dark:bg-slate-900/60 rounded-[28px] p-6 shadow-sm border border-slate-100 dark:border-slate-800/80 space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Compass className="w-5 h-5 text-emerald-500 animate-spin" style={{ animationDuration: '6s' }} />
                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Sua Localização de Busca</span>
                  </div>
                  <h4 className="font-serif text-lg font-black text-slate-800 dark:text-white flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-rose-500 shrink-0" />
                    {locationName}
                  </h4>
                  <p className="text-[10px] text-slate-400 font-medium">
                    Coordenadas: {userCoords[0].toFixed(4)}, {userCoords[1].toFixed(4)} • {locationSource === 'gps' ? 'Obtido via Satélite' : locationSource === 'preset' ? 'Região Selecionada' : 'Localização Padrão'}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={handleGetCurrentLocation}
                    disabled={isLocating}
                    className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 dark:disabled:bg-slate-800 text-white disabled:text-slate-400 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-all outline-none border-none cursor-pointer"
                  >
                    <Navigation className={`w-3.5 h-3.5 ${isLocating ? 'animate-bounce' : ''}`} />
                    {isLocating ? 'Obtendo GPS...' : 'Usar Meu GPS'}
                  </button>

                  <div className="relative group">
                    <select
                      onChange={(e) => {
                        const preset = PRESET_LOCATIONS.find(p => p.name === e.target.value);
                        if (preset) handleSelectPreset(preset);
                      }}
                      value={locationName}
                      className="px-4 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-xl font-bold text-xs outline-none border-none cursor-pointer transition-all pr-8 appearance-none"
                    >
                      <option disabled value="">Alterar Região...</option>
                      {PRESET_LOCATIONS.map(p => (
                        <option key={p.name} value={p.name}>{p.name}</option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-400 absolute right-2.5 top-3.5 pointer-events-none" />
                  </div>
                </div>
              </div>
            </div>

            {/* Price/Distance Recommendation Badges */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Cheapest */}
              <div 
                onClick={() => {
                  vibrate(10);
                  setSelectedMarketId(suggestedMarkets.cheapest.id);
                }}
                className={`p-5 rounded-[24px] border cursor-pointer transition-all hover:scale-[1.02] ${
                  selectedMarketId === suggestedMarkets.cheapest.id 
                    ? 'border-emerald-500 bg-emerald-500/5 dark:bg-emerald-500/10' 
                    : 'border-slate-100 dark:border-slate-800/80 bg-white/40'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[9px] font-black uppercase text-emerald-600 dark:text-emerald-400 tracking-wider">💰 Mais Econômico</span>
                  <span className="text-xs">⭐ {suggestedMarkets.cheapest.rating}</span>
                </div>
                <h5 className="font-bold text-slate-800 dark:text-white text-sm truncate">{suggestedMarkets.cheapest.name}</h5>
                <div className="mt-2 flex items-baseline justify-between">
                  <span className="text-lg font-black text-emerald-600 dark:text-emerald-400">R$ {suggestedMarkets.cheapest.totalPrice.toFixed(2)}</span>
                  <span className="text-[10px] text-slate-400 font-mono font-bold">{suggestedMarkets.cheapest.distance} km</span>
                </div>
              </div>

              {/* Closest */}
              <div 
                onClick={() => {
                  vibrate(10);
                  setSelectedMarketId(suggestedMarkets.closest.id);
                }}
                className={`p-5 rounded-[24px] border cursor-pointer transition-all hover:scale-[1.02] ${
                  selectedMarketId === suggestedMarkets.closest.id 
                    ? 'border-blue-500 bg-blue-500/5 dark:bg-blue-500/10' 
                    : 'border-slate-100 dark:border-slate-800/80 bg-white/40'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[9px] font-black uppercase text-blue-600 dark:text-blue-400 tracking-wider">📍 Mais Próximo</span>
                  <span className="text-xs">⭐ {suggestedMarkets.closest.rating}</span>
                </div>
                <h5 className="font-bold text-slate-800 dark:text-white text-sm truncate">{suggestedMarkets.closest.name}</h5>
                <div className="mt-2 flex items-baseline justify-between">
                  <span className="text-lg font-black text-blue-600 dark:text-blue-400">R$ {suggestedMarkets.closest.totalPrice.toFixed(2)}</span>
                  <span className="text-[10px] text-slate-400 font-mono font-bold">{suggestedMarkets.closest.distance} km</span>
                </div>
              </div>

              {/* Best Value */}
              <div 
                onClick={() => {
                  vibrate(10);
                  setSelectedMarketId(suggestedMarkets.bestValue.id);
                }}
                className={`p-5 rounded-[24px] border cursor-pointer transition-all hover:scale-[1.02] ${
                  selectedMarketId === suggestedMarkets.bestValue.id 
                    ? 'border-purple-500 bg-purple-500/5 dark:bg-purple-500/10' 
                    : 'border-slate-100 dark:border-slate-800/80 bg-white/40'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[9px] font-black uppercase text-purple-600 dark:text-purple-400 tracking-wider">💎 Custo-Benefício</span>
                  <span className="text-xs">⭐ {suggestedMarkets.bestValue.rating}</span>
                </div>
                <h5 className="font-bold text-slate-800 dark:text-white text-sm truncate">{suggestedMarkets.bestValue.name}</h5>
                <div className="mt-2 flex items-baseline justify-between">
                  <span className="text-lg font-black text-purple-600 dark:text-purple-400">R$ {suggestedMarkets.bestValue.totalPrice.toFixed(2)}</span>
                  <span className="text-[10px] text-slate-400 font-mono font-bold">{suggestedMarkets.bestValue.distance} km</span>
                </div>
              </div>
            </div>

            {/* Map and Active Market Detail Column Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              
              {/* Interactive Leaflet Map Box */}
              <div className="lg:col-span-7 bg-white dark:bg-slate-900/60 rounded-[32px] p-4 shadow-sm border border-slate-100 dark:border-slate-800/80 overflow-hidden flex flex-col min-h-[380px] lg:min-h-[460px] relative z-0">
                <div className="flex items-center justify-between mb-3 px-2">
                  <div className="space-y-0.5">
                    <h5 className="font-bold text-slate-800 dark:text-white text-sm">Mapa de Mercados Próximos</h5>
                    <p className="text-[10px] text-slate-400 font-medium">Preços de sacolão geolocalizados em tempo real</p>
                  </div>
                  <Compass className="w-4 h-4 text-slate-400 shrink-0" />
                </div>
                
                <div className="flex-1 rounded-[24px] overflow-hidden relative border border-slate-100 dark:border-slate-800/80 h-[300px] lg:h-auto">
                  <MapContainer 
                    center={userCoords} 
                    zoom={15} 
                    zoomControl={true}
                    className="w-full h-full"
                    style={{ height: '100%', width: '100%' }}
                  >
                    <TileLayer
                      attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                      url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                    />
                    <ChangeView center={userCoords} />
                    
                    {suggestedMarkets.markets.map((store) => (
                      <Marker 
                        key={store.id}
                        position={[store.coordinates.lat, store.coordinates.lng]}
                        icon={createMarketIcon(store.logo, store.color, selectedMarketId === store.id)}
                        eventHandlers={{
                          click: () => {
                            vibrate(10);
                            setSelectedMarketId(store.id);
                          },
                        }}
                      />
                    ))}
                    
                    {/* User Location Pulsing Point */}
                    <Marker 
                      position={userCoords} 
                      icon={L.divIcon({
                        className: 'user-pulse-icon',
                        html: '<div style="background-color: #3b82f6; width: 15px; height: 15px; border: 3.5px solid white; border-radius: 50%; box-shadow: 0 0 12px #3b82f6;"></div>',
                        iconSize: [20, 20],
                        iconAnchor: [10, 10],
                      })}
                    />
                  </MapContainer>
                </div>
              </div>

              {/* Markets comparison sidebar */}
              <div className="lg:col-span-5 flex flex-col gap-4">
                <div className="bg-white dark:bg-slate-900/60 rounded-[32px] p-6 shadow-sm border border-slate-100 dark:border-slate-800/80 flex-1 flex flex-col justify-between">
                  
                  <div className="space-y-4">
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-full flex items-center justify-center text-2xl shadow-inner" style={{ backgroundColor: `${activeMarket.color}20` }}>
                          {activeMarket.logo}
                        </div>
                        <div>
                          <h4 className="font-serif text-lg font-black text-slate-800 dark:text-white">{activeMarket.name}</h4>
                          <p className="text-[10px] text-slate-400 font-semibold">{activeMarket.address}</p>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold uppercase tracking-wider">
                        {activeMarket.deliveryTime}
                      </span>
                    </div>

                    <div className="py-4 border-y border-slate-100 dark:border-slate-800/60 grid grid-cols-2 gap-4">
                      <div>
                        <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Preço da Cesta</span>
                        <p className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
                          R$ {activeMarket.totalPrice.toFixed(2)}
                        </p>
                      </div>
                      <div>
                        <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Distância</span>
                        <p className="text-xl font-black text-slate-700 dark:text-slate-300 mt-1">
                          {activeMarket.distance} km
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest block">Avaliação & Informações</span>
                      <div className="flex items-center gap-4 text-xs font-semibold text-slate-600 dark:text-slate-300">
                        <div className="flex items-center gap-1">
                          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                          <span>{activeMarket.rating}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                          <span>Parceiro Verificado</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="pt-6 space-y-2">
                    <button
                      onClick={() => {
                        vibrate(15);
                        playSfx('crystal');
                        const marketTabBtn = document.getElementById('dashboard-tab-market') || document.querySelector('[data-id="market"]');
                        if (marketTabBtn instanceof HTMLElement) {
                          marketTabBtn.click();
                        }
                      }}
                      className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-2xl transition-all shadow-md shadow-emerald-500/10 flex items-center justify-center gap-2 outline-none border-none cursor-pointer"
                    >
                      <ShoppingCart className="w-4 h-4" />
                      Pedir pelo NutriMarket
                    </button>
                    <p className="text-[9px] text-center text-slate-400 font-semibold italic">
                      Economize combustível! Compre direto de casa com frete grátis via cupom "FITNESS".
                    </p>
                  </div>

                </div>
              </div>

            </div>

            {/* List side by side pricing table with Selected Market highlighted */}
            <div className="bg-white dark:bg-slate-900/40 rounded-[32px] border border-slate-100 dark:border-slate-800/80 shadow-sm overflow-hidden">
              <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex justify-between items-center">
                <div>
                  <h4 className="font-serif text-lg font-black text-slate-800 dark:text-white">Lista de Preços Detalhada: {activeMarket.name}</h4>
                  <p className="text-[10px] text-slate-400">Valores unitários simulados com base no índice regional e distância do GPS.</p>
                </div>
                <Info className="w-5 h-5 text-slate-400" />
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800 text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
                    <tr>
                      <th className="px-6 py-4">Ingrediente</th>
                      <th className="px-6 py-4 text-center">Categoria</th>
                      <th className="px-6 py-4 text-center">Preço Estimado</th>
                      <th className="px-6 py-4 text-center">Cesta Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-sm">
                    {activeMarket.items.map((item, i) => {
                      const avgOther = suggestedMarkets.markets
                        .filter(m => m.id !== activeMarket.id)
                        .reduce((sum, m) => sum + m.items[i].price, 0) / (suggestedMarkets.markets.length - 1);
                      const isCheaper = item.price < avgOther;

                      return (
                        <tr key={i} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/10 transition-colors">
                          <td className="px-6 py-4">
                            <span className="font-bold text-slate-700 dark:text-slate-200 block">{item.name}</span>
                          </td>
                          <td className="px-6 py-4 text-center">
                            <span className="text-[10px] font-bold text-slate-400 capitalize px-2 py-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                              {categorizeIngredient(item.name)}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-center font-bold text-slate-600 dark:text-slate-300">
                            R$ {item.price.toFixed(2)}
                          </td>
                          <td className="px-6 py-4 text-center">
                            {isCheaper ? (
                              <span className="inline-flex items-center gap-1 text-[10px] bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-bold px-2 py-0.5 rounded-full">
                                ✓ Economia de R$ {(avgOther - item.price).toFixed(2)}
                              </span>
                            ) : (
                              <span className="text-[10px] text-slate-400 font-semibold">Preço Padrão</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

          </div>
        )}

        {/* TAB 3: PROMOÇÕES ATIVAS DE PARCEIROS */}
        {SHOW_EXTRAS && activeTab === 'promos' && (
          <div className="space-y-6">
            
            {/* Promo Intro */}
            <div className="text-center space-y-2 max-w-xl mx-auto py-2">
              <h3 className="font-serif text-2xl font-black text-slate-800 dark:text-white">Alimentos Saudáveis com Descontos Reais</h3>
              <p className="text-xs text-slate-400 dark:text-slate-500 leading-relaxed">
                Nossos parceiros locais Sacolão Vida Verde e Hortifruti Premium oferecem descontos em alimentos frescos diariamente. Adicione diretamente à sua lista com um toque.
              </p>
            </div>

            {/* Promos Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {PARTNER_PROMOTIONS.map((promo) => {
                const isAlreadyInList = allListItems.some(item => item.name.toLowerCase() === promo.name.toLowerCase());
                const isSpeaking = speakingPromoId === promo.id;

                return (
                  <div 
                    key={promo.id}
                    className="bg-white dark:bg-slate-900/40 rounded-[32px] border border-slate-100 dark:border-slate-800/80 shadow-sm p-6 overflow-hidden flex gap-4 hover:shadow-lg transition-all"
                  >
                    <div className="relative w-28 h-28 rounded-2xl overflow-hidden shrink-0 bg-slate-100">
                      <img 
                        src={promo.image} 
                        alt={promo.name} 
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                      <span className="absolute top-2 left-2 bg-rose-500 text-white px-2 py-0.5 rounded-lg text-[9px] font-black uppercase tracking-wider shadow-sm">
                        {promo.discount}
                      </span>
                    </div>

                    <div className="flex-1 flex flex-col justify-between">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[9px] text-emerald-600 font-extrabold uppercase tracking-wider">{promo.category}</span>
                          <span className="text-[9px] text-slate-400 font-medium">{promo.storeName}</span>
                        </div>
                        <h4 className="font-serif text-base font-black text-slate-800 dark:text-white leading-tight">{promo.name}</h4>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed font-semibold">{promo.description}</p>
                      </div>

                      <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800/60 mt-2">
                        <div className="leading-tight">
                          <span className="text-[10px] text-slate-400 line-through block">De R$ {promo.originalPrice.toFixed(2)}</span>
                          <span className="text-base font-black text-emerald-600 dark:text-emerald-400 block">
                            R$ {promo.promoPrice.toFixed(2)} <span className="text-[10px] text-slate-400 font-normal">/{promo.unit}</span>
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            data-malu-voice-id="Aoede"
                            onClick={() => handleHearPromo(promo)}
                            className={`p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-center transition-all cursor-pointer ${
                              isSpeaking 
                                ? 'bg-amber-100 border-amber-300 text-amber-600 dark:bg-amber-950/20' 
                                : 'bg-slate-50 text-slate-500 hover:text-emerald-600 hover:bg-emerald-50/30'
                            }`}
                            title="Ouvir descrição por voz"
                          >
                            <Volume2 className={`w-4 h-4 ${isSpeaking ? 'animate-pulse' : ''}`} />
                          </button>

                          <button
                            onClick={() => {
                              vibrate(15);
                              playSfx('crystal');
                              setCustomItems(prev => [...prev, { name: promo.name, checked: false }]);
                            }}
                            disabled={isAlreadyInList}
                            className={`p-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shrink-0 outline-none border-none ${
                              isAlreadyInList 
                                ? 'bg-slate-100 text-slate-400 dark:bg-slate-800' 
                                : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-emerald-500/10'
                            }`}
                          >
                            {isAlreadyInList ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                            <span>{isAlreadyInList ? 'Na Lista' : 'Lista'}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Smart Tip */}
            <div className="bg-amber-500/5 dark:bg-amber-500/10 border border-amber-100/30 dark:border-amber-900/30 rounded-[32px] p-6 flex gap-4 items-start">
              <Info className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h5 className="font-bold text-slate-900 dark:text-white text-xs">Por que comprar com nossos parceiros?</h5>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed font-semibold">
                  Alimentos orgânicos e sazonais possuem até 3x mais fitonutrientes e minerais em comparação com alimentos comuns estocados em câmaras frias industriais. Com o NutriMarket, você apoia agricultores locais e garante ingredientes frescos e saudáveis direto na sua mesa em minutos!
                </p>
              </div>
            </div>

          </div>
        )}
      </div>

      <ItemDishSuggestionsModal
        item={selectedDishTarget}
        mealPlan={mealPlan}
        onClose={() => setSelectedDishTarget(null)}
      />
    </div>
  );
}
