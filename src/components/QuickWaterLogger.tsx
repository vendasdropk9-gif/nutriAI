import React from 'react';
import { motion } from 'motion/react';
import { Droplets, Plus, Undo2 } from 'lucide-react';
import { UserProfile } from '../types';
import { playSfx, vibrate } from '../lib/sensory';
import {
  appendHydrationLogToProfile,
  canAppendWaterClick,
  getTodayHydrationLogs,
  getTodayWaterMl,
  getUnifiedWaterGoalMl,
  removeLastTodayHydrationLogFromProfile,
} from '../lib/hydrationUtils';
import { useLanguage } from '../contexts/LanguageContext';

interface QuickWaterLoggerProps {
  profile: UserProfile | null;
  onUpdateProfile: (updater: (prev: UserProfile | null) => UserProfile | null) => void;
}

export function QuickWaterLogger({ profile, onUpdateProfile }: QuickWaterLoggerProps) {
  const { language } = useLanguage();
  const isEn = !language?.toLowerCase().startsWith('pt');
  const todayHydration = getTodayHydrationLogs(profile);
  const current = getTodayWaterMl(profile);
  const target = getUnifiedWaterGoalMl(profile);
  const percent = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;

  const addWater = (amount: number) => {
    if (!onUpdateProfile || !canAppendWaterClick()) return;
    onUpdateProfile(prev => appendHydrationLogToProfile(prev, amount, 'Filtrada'));
    playSfx('crystal');
    vibrate(40);
  };

  const undoLastWater = () => {
    if (!onUpdateProfile || todayHydration.length === 0) return;
    onUpdateProfile(prev => removeLastTodayHydrationLogFromProfile(prev).nextProfile);
    playSfx('tap');
    vibrate(25);
  };

  return (
    <div className="card-premium p-6 rounded-[32px] w-full border border-blue-500/20 bg-slate-900/60 shadow-lg flex items-center justify-between gap-6">
      <div className="flex items-center gap-4">
        <div className="relative w-16 h-24 bg-slate-800 rounded-b-2xl rounded-t-lg border-2 border-slate-700 overflow-hidden">
          <motion.div 
            className="absolute bottom-0 left-0 w-full bg-blue-500/80"
            initial={{ height: 0 }}
            animate={{ height: `${percent}%` }}
            transition={{ duration: 0.5, ease: "easeOut" }}
          />
          <div className="absolute inset-0 flex items-center justify-center">
             <Droplets className="w-6 h-6 text-white/50" />
          </div>
        </div>
        <div>
          <h3 className="text-sm font-bold text-slate-300">{isEn ? 'Hydration' : 'Hidratação'}</h3>
          <p className="text-2xl font-black text-white">{current}<span className="text-sm text-slate-500 font-medium">/{target}ml</span></p>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={() => addWater(250)}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-bold text-xs transition cursor-pointer"
        >
          <Plus className="w-3 h-3" /> +250ml
        </button>
        <button
          type="button"
          onClick={() => addWater(500)}
          className="flex items-center gap-2 px-4 py-2 bg-blue-700 hover:bg-blue-600 text-white rounded-xl font-bold text-xs transition cursor-pointer"
        >
          <Plus className="w-3 h-3" /> +500ml
        </button>
        {todayHydration.length > 0 && (
          <button
            type="button"
            onClick={undoLastWater}
            className="flex items-center justify-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-semibold text-[11px] transition cursor-pointer border border-slate-700"
            title={isEn ? "Undo today's last water log" : "Desfazer último registro de água de hoje"}
          >
            <Undo2 className="w-3 h-3" /> {isEn ? 'Undo' : 'Desfazer'}
          </button>
        )}
      </div>
    </div>
  );
}
