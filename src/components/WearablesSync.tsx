import React, { useState, useEffect } from 'react';
import { 
  Watch, Activity, Heart, Flame, Moon, RefreshCw, CheckCircle2, 
  Smartphone, Zap, ShieldCheck, AlertCircle, Sparkles, Sliders, Play, Square, Footprints
} from 'lucide-react';
import { useLocalStorage } from '../hooks/useLocalStorage';
import { useHealthDataSync } from '../hooks/useHealthDataSync';
import { playSfx, vibrate } from '../lib/sensory';
import { resolveAutoLocale } from '../lib/speech';

import { useLanguage } from '../contexts/LanguageContext';

interface WearableDevice {
  id: string;
  name: string;
  brand: 'apple' | 'google' | 'fitbit' | 'garmin' | 'samsung';
  connected: boolean;
  lastSync: string;
  batteryLevel?: number;
  iconColor: string;
}

const INITIAL_DEVICES: WearableDevice[] = [
  { id: 'apple_health', name: 'Apple Health Kit (iPhone/Watch)', brand: 'apple', connected: false, lastSync: 'Nunca', iconColor: 'text-rose-500' },
  { id: 'google_fit', name: 'Google Fit / Health Connect', brand: 'google', connected: false, lastSync: 'Nunca', iconColor: 'text-sky-500' },
  { id: 'fitbit', name: 'Fitbit Sense / Charge', brand: 'fitbit', connected: false, lastSync: 'Nunca', iconColor: 'text-teal-500' },
  { id: 'garmin', name: 'Garmin Connect (Forerunner/Fenix)', brand: 'garmin', connected: false, lastSync: 'Nunca', iconColor: 'text-blue-600' },
  { id: 'samsung', name: 'Samsung Health (Galaxy Watch)', brand: 'samsung', connected: false, lastSync: 'Nunca', iconColor: 'text-indigo-500' }
];

export function WearablesSync() {
  const { language } = useLanguage();
  const isEn = Boolean(language?.toLowerCase().startsWith('en'));
  const [devices, setDevices] = useLocalStorage<WearableDevice[]>('nutri-wearables-devices-v2', INITIAL_DEVICES);
  
  // Device Hardware Sensor & Pedometer Auto Sync Hook
  const {
    steps,
    activeCalories,
    distanceKm,
    isSensorActive,
    isSyncing: isHealthSyncing,
    lastSyncedAt,
    sensorType,
    autoSync,
    startSensorTracking,
    stopSensorTracking,
    syncToUserProfile,
    setAutoSync
  } = useHealthDataSync();

  const [heartRate] = useLocalStorage<number>('nutri-wearable-hr-v2', 0);
  const [sleepHours] = useLocalStorage<number>('nutri-wearable-sleep-v2', 0);
  const [isManualSyncing, setIsManualSyncing] = useState(false);

  const formatLastSync = (val: string) => {
    if (!isEn) return val;
    if (val === 'Nunca') return 'Never';
    if (val === 'Sincronizado agora') return 'Synced just now';
    if (val === 'Desconectado') return 'Disconnected';
    return val;
  };

  const toggleDevice = (id: string) => {
    playSfx('tap');
    vibrate(12);
    setDevices(devices.map(d => {
      if (d.id === id) {
        const nextConnected = !d.connected;
        return {
          ...d,
          connected: nextConnected,
          lastSync: nextConnected ? 'Sincronizado agora' : 'Desconectado'
        };
      }
      return d;
    }));
  };

  const handleSyncTelemetry = async () => {
    setIsManualSyncing(true);
    playSfx('tap');
    vibrate(20);

    await syncToUserProfile();

    setTimeout(() => {
      setIsManualSyncing(false);
      playSfx('success');
      vibrate([20, 80, 20]);
    }, 800);
  };

  const toggleSensorTracking = () => {
    playSfx('tap');
    vibrate(15);
    if (isSensorActive) {
      stopSensorTracking();
    } else {
      startSensorTracking();
    }
  };

  return (
    <div className="w-full max-w-4xl mx-auto p-6 bg-white dark:bg-slate-800 rounded-3xl border border-slate-200 dark:border-slate-700 shadow-xl space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-700 pb-4">
        <div className="flex items-center gap-3 w-full">
          <div className="p-3 rounded-2xl bg-sky-500/10 text-sky-600 dark:text-sky-400 shrink-0">
            <Watch className="w-6 h-6" />
          </div>
          <div className="w-full min-w-0">
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-800 dark:text-slate-100 flex flex-wrap items-center gap-2">
              {isEn ? 'Wearables & Sensors Sync' : 'Sincronização com Wearables & Sensores'}
              <span className="px-2.5 py-0.5 rounded-full bg-sky-500/15 text-sky-600 dark:text-sky-400 text-xs font-bold flex items-center gap-1 shrink-0">
                <span className="w-2 h-2 rounded-full bg-sky-400 animate-ping" />
                {isEn ? 'Live Telemetry' : 'Dados ao Vivo'}
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isEn
                ? 'Connect Apple Watch, Galaxy Watch, Garmin, or Google Fit to receive steps, heart rate, and calories automatically.'
                : 'Conecte o Apple Watch, Galaxy Watch, Garmin, Google Fit e receba passos, batimentos e calorias automaticamente.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <button
            onClick={toggleSensorTracking}
            className={`px-4 py-2.5 rounded-full font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer ${
              isSensorActive
                ? 'bg-emerald-500 text-white shadow-emerald-500/20 hover:bg-emerald-600'
                : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-600'
            }`}
          >
            {isSensorActive ? <Square className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            <span>
              {isSensorActive
                ? (isEn ? 'Sensors Active (Walking)' : 'Sensores Ativos (Passeando)')
                : (isEn ? 'Enable Sensors (Walking)' : 'Ativar Sensores (Passeando)')}
            </span>
          </button>

          <button
            onClick={handleSyncTelemetry}
            disabled={isManualSyncing || isHealthSyncing}
            className="px-5 py-2.5 rounded-full bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 active:scale-95 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-sky-500/25 transition-all cursor-pointer disabled:opacity-60 w-full sm:w-auto text-center"
          >
            <RefreshCw className={`w-4 h-4 ${isManualSyncing || isHealthSyncing ? 'animate-spin' : ''}`} />
            <span>
              {isManualSyncing || isHealthSyncing
                ? (isEn ? 'Syncing Profile...' : 'Sincronizando Perfil...')
                : (isEn ? 'Sync Health' : 'Sincronizar Saúde')}
            </span>
          </button>
        </div>
      </div>

      {/* Sensor Status Banner */}
      <div className="p-3.5 rounded-2xl bg-sky-50 dark:bg-sky-950/40 border border-sky-100 dark:border-sky-900/50 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5">
          <Footprints className="w-4 h-4 text-sky-500 shrink-0" />
          <span className="font-semibold text-slate-700 dark:text-slate-200">
            {isEn ? 'Motion Sensor: ' : 'Sensor de Movimento: '}
            <strong className="text-sky-600 dark:text-sky-400 capitalize">
              {sensorType === 'accelerometer'
                ? (isEn ? 'Hardware Accelerometer' : 'Acelerômetro Hardware')
                : sensorType === 'simulated'
                ? (isEn ? 'Step Simulation' : 'Simulação de Passos')
                : (isEn ? 'Inactive' : 'Inativo')}
            </strong>
          </span>
        </div>
        <div className="flex items-center gap-3 font-medium text-slate-500 dark:text-slate-400">
          <span>{isEn ? 'Distance: ' : 'Distância: '}<strong className="text-slate-800 dark:text-slate-100">{distanceKm} km</strong></span>
          <span>•</span>
          <span>{isEn ? 'Auto-Sync:' : 'Sincronização Automática:'} <strong className="text-emerald-600 dark:text-emerald-400">{autoSync ? (isEn ? 'Enabled' : 'Ativado') : (isEn ? 'Disabled' : 'Desativado')}</strong></span>
        </div>
      </div>

      {/* Real-time Telemetry Dashboard Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-sky-50/80 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/40 space-y-1">
          <div className="flex items-center justify-between text-sky-600 dark:text-sky-400">
            <span className="text-[11px] font-bold uppercase tracking-wider">{isEn ? 'Daily Steps' : 'Passos Diários'}</span>
            <Activity className="w-4 h-4" />
          </div>
          <div className="text-2xl font-black text-slate-800 dark:text-slate-100">
            {steps.toLocaleString(resolveAutoLocale())}
          </div>
          <p className="text-[10px] text-slate-500 dark:text-slate-400">
            {isEn ? 'Goal: 10,000 steps' : 'Meta: 10.000 passos'} ({Math.min(100, Math.round((steps / 10000) * 100))}%)
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/40 space-y-1">
          <div className="flex items-center justify-between text-rose-600 dark:text-rose-400">
            <span className="text-[11px] font-bold uppercase tracking-wider">{isEn ? 'Active Burn' : 'Gasto Ativo'}</span>
            <Flame className="w-4 h-4" />
          </div>
          <div className="text-2xl font-black text-slate-800 dark:text-slate-100">
            {activeCalories} <span className="text-xs font-bold text-slate-400">kcal</span>
          </div>
          <p className="text-[10px] text-slate-500 dark:text-slate-400">
            {isEn ? 'Calculated via hardware accelerometer' : 'Calculado via aceleração do hardware'}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/40 space-y-1">
          <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400">
            <span className="text-[11px] font-bold uppercase tracking-wider">{isEn ? 'Resting HR' : 'Frequência Repouso'}</span>
            <Heart className="w-4 h-4 text-rose-500" />
          </div>
          <div className="text-2xl font-black text-slate-800 dark:text-slate-100">
            {heartRate > 0 ? (
              <>
                {heartRate} <span className="text-xs font-bold text-slate-400">BPM</span>
              </>
            ) : (
              '—'
            )}
          </div>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">
            {heartRate > 0
              ? (isEn ? 'Latest synced reading' : 'Última medição sincronizada')
              : (isEn ? 'No reading yet' : 'Sem medição ainda')}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-indigo-50/80 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/40 space-y-1">
          <div className="flex items-center justify-between text-indigo-600 dark:text-indigo-400">
            <span className="text-[11px] font-bold uppercase tracking-wider">{isEn ? 'Restorative Sleep' : 'Sono Restaurador'}</span>
            <Moon className="w-4 h-4" />
          </div>
          <div className="text-2xl font-black text-slate-800 dark:text-slate-100">
            {sleepHours > 0 ? (
              <>
                {sleepHours} <span className="text-xs font-bold text-slate-400">{isEn ? 'Hours' : 'Horas'}</span>
              </>
            ) : (
              '—'
            )}
          </div>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">
            {sleepHours > 0
              ? (isEn ? 'Latest logged sleep' : 'Último sono registrado')
              : (isEn ? 'No entry yet' : 'Sem registro ainda')}
          </p>
        </div>
      </div>

      {/* Wearable Platforms Connection List */}
      <div className="space-y-3">
        <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
          {isEn ? 'Configured Platforms & Devices' : 'Plataformas & Dispositivos Configurados'}
        </h3>

        <div className="space-y-2.5">
          {devices.map(device => (
            <div
              key={device.id}
              className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-all w-full"
            >
              <div className="flex items-center gap-3 w-full min-w-0">
                <div className={`p-2.5 rounded-xl bg-white dark:bg-slate-800 shadow-sm shrink-0 ${device.iconColor}`}>
                  <Watch className="w-5 h-5" />
                </div>
                <div className="min-w-0 w-full">
                  <h4 className="font-extrabold text-sm text-slate-800 dark:text-slate-100 truncate">
                    {device.name}
                  </h4>
                  <span className="text-[11px] text-slate-400 flex flex-wrap items-center gap-1.5 mt-0.5">
                    <span className="truncate">{isEn ? 'Last sync: ' : 'Última sincronização: '}{formatLastSync(device.lastSync)}</span>
                    {device.batteryLevel && (
                      <>
                        <span>•</span>
                        <span>{isEn ? 'Battery: ' : 'Bateria: '}{device.batteryLevel}%</span>
                      </>
                    )}
                  </span>
                </div>
              </div>

              <button
                onClick={() => toggleDevice(device.id)}
                className={`px-4 py-2 rounded-full font-bold text-xs transition-all cursor-pointer w-full sm:w-auto flex items-center justify-center text-center shrink-0 ${
                  device.connected
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-300'
                }`}
              >
                {device.connected ? (isEn ? 'Connected' : 'Conectado') : (isEn ? 'Connect' : 'Conectar')}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
