import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Dumbbell, Sparkles, Volume2, ArrowUpRight, Trophy } from 'lucide-react';
import { UserProfile } from '../types';
import { playSfx, vibrate } from '../lib/sensory';
import { speak, stopSpeech } from '../lib/speech';
import { useLanguage } from '../contexts/LanguageContext';

interface DailyWorkoutTipCardProps {
  profile: UserProfile | null;
  onNavigate: (tabId: string) => void;
}

export function DailyWorkoutTipCard({ profile, onNavigate }: DailyWorkoutTipCardProps) {
  const { language } = useLanguage();
  const isEn = String(language || 'pt-BR').toLowerCase().startsWith('en');
  const [isSpeaking, setIsSpeaking] = useState(false);

  const fitnessLevel = (profile?.fitnessLevel || profile?.experienceLevel || 'intermediario').toLowerCase();
  const displayLevel = isEn
    ? (fitnessLevel.includes('iniciante') || fitnessLevel.includes('beginner')
        ? 'Beginner'
        : fitnessLevel.includes('avancado') || fitnessLevel.includes('advanced')
          ? 'Advanced'
          : 'Intermediate')
    : (fitnessLevel.includes('iniciante') || fitnessLevel.includes('beginner')
        ? 'Iniciante'
        : fitnessLevel.includes('avancado') || fitnessLevel.includes('advanced')
          ? 'Avançado'
          : 'Intermediário');
  
  // Tailor tip based on fitness level with complete didactic explanation
  const getTipContent = () => {
    if (fitnessLevel.includes('iniciante') || fitnessLevel.includes('beginner')) {
      return isEn
        ? {
            title: 'Beginner Workout Tip • Execution, Tempo & Joint Protection',
            tip: 'Why it works: controlling a 3-second lowering phase and lifting in 1–2 seconds strengthens tendons and increases time under tension without overloading shoulders, knees, or lower back. Step by step: brace your core before each rep, keep steady breathing (exhale on exertion), and use a comfortable range of motion. Common mistake to avoid: rushing reps with momentum to lift heavier — stop 2 reps before failure if posture breaks down.',
            category: 'Foundations & Posture',
            recs: '3 sets of 10–12 reps • 3s lowering / 1s lift tempo • 60–90s rest'
          }
        : {
            title: 'Dica de Treino para Iniciantes • Execução, Cadência e Proteção Articular',
            tip: 'Por quê funciona: controlar a descida por 3 segundos e subir em 1 a 2 segundos fortalece tendões e aumenta o tempo sob tensão sem sobrecarregar ombros, joelhos ou lombar. Passo a passo: estabilize o abdômen antes de iniciar cada repetição, mantenha a respiração contínua (solte o ar no esforço) e use amplitude confortável. Erro comum a evitar: apressar as repetições com impulso para pegar mais peso — pare 2 repetições antes da falha se a postura ceder.',
            category: 'Fundamentos & Postura',
            recs: '3 séries de 10–12 repetições • Cadência 3s descida / 1s subida • Descanso de 60–90s'
          };
    } else if (fitnessLevel.includes('avancado') || fitnessLevel.includes('advanced')) {
      return isEn
        ? {
            title: 'Advanced Workout Tip • Smart Overload & Muscle Recovery',
            tip: 'Why it works: techniques like rest-pause or drop sets concentrate mechanical and metabolic stimulus on the final set without multiplying injury risk from excessive volume. Step by step: perform opening sets with clean technique up to RPE 8 and apply the intensifier only on the final exercise of the muscle group. Common mistake to avoid: pushing past joint tolerance or neglecting sleep and hydration; if sharp pain occurs, drop load by 15% or switch to a guided machine.',
            category: 'Peak Intensity',
            recs: '4 controlled sets • RPE 8–9 • Intensity technique on final set only • 90s rest'
          }
        : {
            title: 'Dica de Treino Avançado • Sobrecarga Inteligente e Recuperação Muscular',
            tip: 'Por quê funciona: técnicas como pausa-descanso ou drop-set concentram o estímulo metabólico e mecânico na última série sem multiplicar lesões pelo volume excessivo. Passo a passo: execute as primeiras séries com técnica limpa até RPE 8 e aplique a técnica intensificadora apenas no exercício final do grupo muscular. Erro comum a evitar: somar carga acima do limite articular ou ignorar sono/hidratação; em qualquer dor aguda, reduza 15% da carga ou substitua por movimento guiado.',
            category: 'Intensidade Máxima',
            recs: '4 séries controladas • RPE 8–9 • Técnica de intensidade só na última série • Descanso 90s'
          };
    } else {
      return isEn
        ? {
            title: 'Intermediate Workout Tip • Steady Progression & Micro-Overload',
            tip: 'Why it works: adding 1–2 reps or ~2 kg only after completing every set with full control drives continuous strength and hypertrophy gains without plateauing. Step by step: log your current load, stabilize shoulder blades and core, and take a real 60–75s rest between sets. Common mistake to avoid: shortening range of motion when weight increases — repeat the same weight with clean form and respect joint fatigue.',
            category: 'Load Progression',
            recs: '3–4 sets of 8–12 reps • 2s–3s tempo • 60–75s rest'
          }
        : {
            title: 'Dica de Treino Intermediário • Progressão Contínua e Micro-Sobrecarga',
            tip: 'Por quê funciona: evoluir 1 a 2 repetições ou ~2 kg somente depois de completar todas as séries com controle gera adaptação contínua de força e hipertrofia sem estagnação. Passo a passo: anote sua carga atual, estabilize escápulas e core e mantenha pausa real entre séries (60–75s). Erro comum a evitar: encurtar a amplitude quando o peso sobe — prefira repetir a mesma carga com execução limpa e respeite sinais de fadiga articular.',
            category: 'Progressão de Carga',
            recs: '3–4 séries de 8–12 repetições • Cadência 2s–3s • Descanso 60–75s'
          };
    }
  };

  const tipData = getTipContent();

  const handleSpeak = () => {
    if (isSpeaking) {
      stopSpeech();
      setIsSpeaking(false);
      return;
    }
    playSfx('tap');
    vibrate(20);
    setIsSpeaking(true);

    const speechText = `${tipData.title}. ${tipData.tip}. ${isEn ? 'Recommendation:' : 'Recomendação:'} ${tipData.recs}.`;
    speak(speechText, {
      voice: 'Aoede',
      lang: language || 'pt-BR',
      onEnded: () => setIsSpeaking(false),
      onError: () => setIsSpeaking(false),
    });
  };

  return (
    <div className="card-premium p-6 sm:p-7 rounded-[32px] w-full border border-emerald-500/30 bg-gradient-to-br from-[#151B23] via-[#1A232F] to-[#0F141A] shadow-xl relative overflow-hidden space-y-4">
      {/* Background glow */}
      <div className="absolute top-0 right-0 w-64 h-64 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />

      <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="p-3.5 rounded-2xl bg-gradient-to-br from-emerald-500/20 to-teal-500/10 text-emerald-400 border border-emerald-500/30 shrink-0">
            <Dumbbell className="w-6 h-6 animate-bounce" />
          </div>
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold uppercase tracking-wider border border-emerald-500/30 flex items-center gap-1">
                <Sparkles className="w-3 h-3" /> {tipData.category}
              </span>
              <span className="text-xs text-slate-400 font-semibold">
                {isEn ? 'Profile:' : 'Perfil:'} <strong className="text-white capitalize">{displayLevel}</strong>
              </span>
            </div>
            <h3 className="text-lg sm:text-xl font-display font-bold text-white tracking-tight">
              {tipData.title}
            </h3>
          </div>
        </div>

        {/* Voice button */}
        <motion.button
          data-malu-voice-id="Aoede"
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          onClick={handleSpeak}
          className={`px-4 py-2.5 rounded-2xl text-xs font-bold flex items-center gap-2 border shadow-md transition-all cursor-pointer shrink-0 ${
            isSpeaking
              ? 'bg-red-500 text-white border-red-500 animate-pulse'
              : 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border-emerald-500/40'
          }`}
          title={isEn ? 'Listen with Malu (Aoede)' : 'Ouvir com Malu (Aoede)'}
        >
          <Volume2 className="w-4 h-4" />
          <span>{isSpeaking ? (isEn ? 'Stop Voice' : 'Parar Voz') : (isEn ? 'Listen with Malu' : 'Ouvir com Malu')}</span>
        </motion.button>
      </div>

      <p className="text-sm text-[#B5BDC9] leading-relaxed relative z-10">
        "{tipData.tip}"
      </p>

      <div className="pt-3 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 relative z-10">
        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400">
          <Trophy className="w-4 h-4 text-emerald-400" />
          <span>{tipData.recs}</span>
        </div>

        <motion.button
          whileHover={{ x: 3 }}
          whileTap={{ scale: 0.97 }}
          onClick={() => {
            playSfx('tap');
            vibrate(10);
            onNavigate('trainer');
          }}
          className="text-xs font-bold text-teal-300 hover:text-white flex items-center gap-1.5 cursor-pointer bg-teal-500/10 hover:bg-teal-500/20 px-3.5 py-2 rounded-xl transition-all border border-teal-500/30"
        >
          <span>{isEn ? 'Open Personal Trainer' : 'Abrir Treinador Pessoal'}</span>
          <ArrowUpRight className="w-4 h-4" />
        </motion.button>
      </div>
    </div>
  );
}
