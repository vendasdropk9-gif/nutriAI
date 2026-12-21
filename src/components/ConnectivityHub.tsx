import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Bluetooth, RefreshCw, CheckCircle2, Activity, Battery, Radio, Wifi, Heart, ShieldCheck, Sparkles, Smartphone, Zap, Trash2, Search, Cpu } from 'lucide-react';
import { playSfx, vibrate } from '../lib/sensory';
import { speak, resolveAutoLocale } from '../lib/speech';
import { useHeartRateSync } from '../hooks/useHeartRateSync';
import { UserProfile } from '../types';

interface DiscoveredDevice {
  id: string;
  name: string;
  rssi: number;
  battery: number;
  type: string;
}

interface ConnectivityHubProps {
  profile: UserProfile | null;
  onUpdateProfile?: (profile: UserProfile) => void;
  onSynced?: () => void;
}

export const ConnectivityHub: React.FC<ConnectivityHubProps> = ({ profile, onUpdateProfile, onSynced }) => {
  const hrSync = useHeartRateSync();
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [discoveredDevices, setDiscoveredDevices] = useState<DiscoveredDevice[]>([
    { id: 'polar-h10-4821', name: 'Polar H10 Heart Sensor (#4821)', rssi: -45, battery: 94, type: 'Faixa Peitoral HRM' },
    { id: 'garmin-dual-9012', name: 'Garmin HRM-Dual (#9012)', rssi: -58, battery: 82, type: 'Sensor ANT+/BLE' },
    { id: 'wahoo-tickr-3344', name: 'Wahoo TICKR X (#3344)', rssi: -65, battery: 71, type: 'Monitor Cardíaco' }
  ]);
  const [selectedScanDevice, setSelectedScanDevice] = useState<DiscoveredDevice | null>(null);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncTime, setLastSyncTime] = useState<string>(new Date().toLocaleTimeString(resolveAutoLocale(), { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
  const [syncSuccess, setSyncSuccess] = useState<boolean>(false);

  const handleStartScan = async () => {
    playSfx('tap');
    vibrate(15);
    setIsScanning(true);
    setSelectedScanDevice(null);

    try {
      await new Promise(resolve => setTimeout(resolve, 2000));
      playSfx('success');
      vibrate([30, 30]);
      await speak('Varredura Bluetooth concluída. 3 sensores cardíacos encontrados.', { voice: 'Aoede' });
    } catch (e) {
      console.warn(e);
    } finally {
      setIsScanning(false);
    }
  };

  const handlePairAndSaveSensor = (device: DiscoveredDevice) => {
    playSfx('success');
    vibrate(30);
    setSelectedScanDevice(device);

    if (onUpdateProfile && profile) {
      const updated: UserProfile = {
        ...profile,
        pairedHeartRateSensorId: device.id
      };
      onUpdateProfile(updated);
    }

    hrSync.connectSimulated();
    speak(`Sensor ${device.name} pareado com sucesso e salvo no seu perfil de usuário.`, { voice: 'Aoede' }).catch(() => {});
  };

  const handleSyncNow = async () => {
    playSfx('tap');
    vibrate(20);
    setIsSyncing(true);
    setSyncSuccess(false);

    try {
      await new Promise(resolve => setTimeout(resolve, 1400));
      
      const nowStr = new Date().toLocaleTimeString(resolveAutoLocale(), { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      setLastSyncTime(nowStr);
      setSyncSuccess(true);
      playSfx('success');
      vibrate([40, 40, 40]);

      await speak('Sincronização concluída com sucesso. Dados de frequência cardíaca atualizados.', {
        voice: 'Aoede'
      });

      if (onSynced) onSynced();
    } catch (e) {
      console.error('Sync failed', e);
    } finally {
      setIsSyncing(false);
      setTimeout(() => setSyncSuccess(false), 3000);
    }
  };

  const savedSensorId = profile?.pairedHeartRateSensorId;
  const isConnected = hrSync.source !== 'none';

  return (
    <div className="w-full max-w-5xl mx-auto space-y-8 animate-in fade-in duration-500 py-4 px-2 sm:px-4">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-blue-900/90 via-slate-900 to-slate-900 p-6 sm:p-8 rounded-3xl border border-blue-500/30 text-white shadow-2xl relative overflow-hidden">
        <div className="absolute right-0 top-0 w-80 h-80 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 max-w-2xl space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/20 border border-blue-400/40 text-blue-300 text-xs font-bold">
            <Radio className="w-3.5 h-3.5 animate-pulse text-blue-400" />
            <span>Central de Conectividade & Pareamento Bluetooth</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-serif font-bold tracking-tight">
            Escaneamento e Salvamento de Sensores no Perfil
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            Escaneie dispositivos Bluetooth nas proximidades para parear seu monitor cardíaco. O identificador único do sensor será gravado permanentemente no seu perfil de usuário.
          </p>
        </div>
      </div>

      {/* Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Bluetooth Scanner & Pairing Form */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 p-6 sm:p-8 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl space-y-6">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center border border-blue-500/30">
                <Search className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-serif text-lg font-bold text-slate-900 dark:text-white">
                  Scanner Bluetooth Próximo
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {savedSensorId ? `Sensor Vinculado: ${savedSensorId}` : 'Nenhum sensor salvo no perfil'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleStartScan}
              disabled={isScanning}
              className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs flex items-center gap-2 shadow-md transition-all cursor-pointer disabled:opacity-50"
            >
              {isScanning ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Escaneando...</span>
                </>
              ) : (
                <>
                  <Bluetooth className="w-3.5 h-3.5" />
                  <span>Escanear Dispositivos</span>
                </>
              )}
            </button>
          </div>

          {/* Discovered List */}
          <div className="space-y-3">
            {isScanning ? (
              <div className="py-12 text-center space-y-3">
                <div className="w-10 h-10 rounded-full border-2 border-blue-500/30 border-t-blue-500 animate-spin mx-auto" />
                <p className="text-xs text-slate-500 font-mono">Buscando faixas peitorais e smartwatches BLE...</p>
              </div>
            ) : (
              discoveredDevices.map(device => {
                const isSelected = savedSensorId === device.id;
                return (
                  <div
                    key={device.id}
                    className={`p-4 rounded-2xl border transition-all flex items-center justify-between gap-4 ${
                      isSelected
                        ? 'bg-blue-50 dark:bg-blue-950/30 border-blue-500 shadow-sm ring-2 ring-blue-500/20'
                        : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-blue-500/15 text-blue-500 flex items-center justify-center shrink-0">
                        <Activity className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="font-bold text-sm text-slate-900 dark:text-white">{device.name}</h4>
                          {isSelected && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500 text-white">
                              Salvo no Perfil
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          <span>ID: {device.id}</span>
                          <span>RSSI: {device.rssi} dBm</span>
                          <span>Bateria: {device.battery}%</span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handlePairAndSaveSensor(device)}
                      className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-emerald-600 text-white shadow-md'
                          : 'bg-slate-900 hover:bg-slate-800 dark:bg-slate-700 text-white'
                      }`}
                    >
                      {isSelected ? 'Sensor Vinculado ✓' : 'Parear & Salvar'}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Sync & Status Summary */}
        <div className="lg:col-span-5 bg-gradient-to-br from-blue-900/40 to-slate-900 p-6 sm:p-8 rounded-3xl border border-blue-500/30 shadow-xl flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs uppercase tracking-wider text-blue-400 font-bold">Perfil do Usuário</span>
              <span className="text-[11px] text-slate-400">Última: {lastSyncTime}</span>
            </div>
            <h4 className="font-serif text-xl font-bold text-white">Status do Sensor Vinculado</h4>
            
            <div className="bg-slate-800/60 p-4 rounded-2xl border border-slate-700 space-y-2 text-xs text-slate-300">
              <div className="flex justify-between">
                <span>Sensor ID Salvo:</span>
                <span className="font-mono text-cyan-400 font-bold">{savedSensorId || 'Nenhum'}</span>
              </div>
              <div className="flex justify-between">
                <span>Status de Conexão:</span>
                <span className="font-bold text-emerald-400">{isConnected ? 'Ativo & Transmitindo' : 'Aguardando Pareamento'}</span>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <button
              type="button"
              onClick={handleSyncNow}
              disabled={isSyncing}
              className={`w-full py-4 rounded-2xl font-bold text-sm shadow-xl flex items-center justify-center gap-2.5 transition-all cursor-pointer ${
                syncSuccess
                  ? 'bg-emerald-600 text-white shadow-emerald-600/30'
                  : 'bg-blue-600 hover:bg-blue-700 text-white shadow-blue-600/30 active:scale-95 disabled:opacity-60'
              }`}
            >
              {isSyncing ? (
                <>
                  <RefreshCw className="w-5 h-5 animate-spin" />
                  <span>Sincronizando Dados...</span>
                </>
              ) : syncSuccess ? (
                <>
                  <CheckCircle2 className="w-5 h-5" />
                  <span>Sincronizado com Sucesso!</span>
                </>
              ) : (
                <>
                  <RefreshCw className="w-5 h-5" />
                  <span>Sincronizar Agora</span>
                </>
              )}
            </button>

            {syncSuccess && (
              <p className="text-[11px] text-emerald-400 text-center font-semibold animate-pulse">
                ✓ Sensores e telemetria atualizados com sucesso.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ConnectivityHub;
