import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { ChefHat, X, Send, Mic, Sparkles, Loader2 } from 'lucide-react';
import { UserProfile } from '../types';
import { useTranslation } from '../contexts/LanguageContext';
import { playSfx, vibrate } from '../lib/sensory';
import { generateMagicRecipe } from '../lib/gemini';
import { VoicePlayButton } from './VoicePlayButton';

interface MagicRecipeFABProps {
  profile: UserProfile | null;
}

export function MagicRecipeFAB({ profile }: MagicRecipeFABProps) {
  const { t, language } = useTranslation();
  const isEn = String(language || 'pt-BR').toLowerCase().startsWith('en');
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [recipe, setRecipe] = useState<{ title: string, description: string, ingredients: string[], instructions: string[], calories: number } | null>(null);
  const [chatMessage, setChatMessage] = useState<string | null>(null);
const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus();
      playSfx('pop');
      vibrate(10);
    }
  }, [isOpen]);

  const handleGenerate = async () => {
    if (!input.trim() || isLoading) return; const q = input.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); const foodWords = /(receita|recipe|frango|chicken|carne|beef|peixe|fish|ovo|egg|omelete|omelet|arroz|rice|feijao|massa|pasta|macarrao|salada|salad|sopa|soup|bolo|cake|mousse|chocolate|banana|aveia|oat|whey|proteina|protein|almoco|lunch|jantar|dinner|cafe da manha|breakfast|lanche|snack|sobremesa|dessert|suco|juice|smoothie|iogurte|yogurt|queijo|cheese|batata|potato|legume|vegetable|fruta|fruit|amendoim|peanut|atum|tuna|salmao|salmon|quinoa|tofu|panqueca|pancake|sanduiche|sandwich|pizza|hamburguer|burger|ganho de massa|muscle|emagrecer|weight loss|low carb|vegan|vegetarian|fitness|comer|eat|fome|hungry|prato|dish|refeicao|meal|ingrediente|ingredient|cozinhar|cook)/; if (!foodWords.test(q)) { setRecipe(null); if (/(quanto custa|preco|valor|plano|assinatura|price|cost|plan|subscription)/.test(q)) setChatMessage(isEn ? 'Plans: Essential R$ 19.90/month, Pro R$ 34.90/month and Elite R$ 54.90/month, first month R$ 5.90. Annual: R$ 199, R$ 349 and R$ 549. Want a recipe too? Tell me an ingredient or goal.' : 'Os planos são: Essencial R$ 19,90/mês, Pro R$ 34,90/mês e Elite R$ 54,90/mês, com o primeiro mês por R$ 5,90. No anual: R$ 199, R$ 349 e R$ 549. Quer uma receita também? Me diga um ingrediente ou objetivo.'); else if (/(cancel|unsubscribe)/.test(q)) setChatMessage(isEn ? 'To cancel, open Profile, then Subscription, and confirm. You keep access until the end of the paid cycle.' : 'Para cancelar, abra Perfil, depois Assinatura, e confirme. Você mantém o acesso até o fim do ciclo já pago.'); else if (/(avatar|evolui|evolve)/.test(q)) setChatMessage(isEn ? 'Your avatar evolves in Workout and Evolution as you train, log meals and keep your streak.' : 'Seu avatar evolui nas abas Treino e Evolução conforme você treina, registra refeições e mantém a sequência.'); else if (/(prato|plate|foto|photo)/.test(q)) setChatMessage(isEn ? 'Open the Plate Analyzer tab, take or upload a photo of your plate, and I will estimate calories and macros.' : 'Abra a aba Analisador de prato, tire ou envie a foto do seu prato e eu estimo calorias e macros.'); else setChatMessage(isEn ? 'Hi! I am Chef Nuci. What would you like: a recipe with an ingredient you have, a meal for muscle gain, weight loss, or something quick?' : 'Oi! Eu sou a Chef Nuci. O que você deseja: uma receita com algum ingrediente que você tem, algo para ganho de massa, emagrecimento ou uma opção rápida?'); setInput(''); return; } setChatMessage(null);
    
    setIsLoading(true);
    setRecipe(null);
    playSfx('tap');
    vibrate(15);
    
    try {
      const data = await generateMagicRecipe(input, profile);
      if (data) {
        setRecipe(data);
        playSfx('success');
        vibrate([30, 50, 30]);
      }
    } catch(e) {
      console.error("Erro ao gerar receita mágica", e);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
      <div 
        className="fixed right-3.5 sm:right-5 z-40 select-none"
        style={{ bottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))' }}
      >
        <motion.button
          id="chef-magic-fab-btn"
          role="button"
          tabIndex={0}
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          whileHover={{ scale: 1.08 }}
          whileTap={{ scale: 0.92 }}
          onClick={() => { setIsOpen(true); playSfx('tap'); vibrate(15); }}
          className="w-12 h-12 sm:w-14 sm:h-14 rounded-full shadow-2xl flex items-center justify-center relative overflow-hidden bg-slate-900/95 dark:bg-slate-950/95 border-2 border-amber-500/50 hover:border-amber-400 text-amber-500 hover:text-amber-400 transition-all duration-300 cursor-pointer shadow-black/50 hover:shadow-amber-500/20 group focus:outline-none focus:ring-2 focus:ring-amber-500/50"
          aria-label={isEn ? 'Culinary Assistant & Magic Recipes' : 'Assistente Culinário e Receitas Mágicas'}
          title={isEn ? 'Culinary Assistant (Quick & Healthy Recipes)' : 'Assistente Culinário (Receitas Rápidas e Saudáveis)'}
        >
          {/* Subtle ambient inner tint on hover */}
          <div className="absolute inset-0 rounded-full bg-amber-500/5 group-hover:bg-amber-500/10 transition-colors pointer-events-none" />
          <ChefHat className="w-6 h-6 sm:w-7 sm:h-7 relative z-10 transition-transform duration-300 group-hover:scale-110 drop-shadow-[0_2px_8px_rgba(245,158,11,0.3)]" />
        </motion.button>
      </div>

      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {isOpen && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => { setIsOpen(false); playSfx('tap'); vibrate(10); }}
                className="fixed inset-0 w-full h-[100dvh] bg-[#020617]/80 backdrop-blur-sm z-[9998]"
              />
              <motion.div
                initial={{ opacity: 0, y: 50, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 50, scale: 0.95 }}
                transition={{ type: 'spring', damping: 25, stiffness: 300 }}
                className="fixed bottom-0 md:bottom-auto md:top-1/2 left-0 right-0 md:left-1/2 md:-translate-x-1/2 md:-translate-y-1/2 z-[9999] w-full md:max-w-md bg-slate-950 text-slate-100 rounded-t-[32px] md:rounded-[32px] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:p-6 md:p-8 shadow-2xl border-t md:border border-slate-800 flex flex-col items-center gap-6 max-h-[85dvh] overflow-y-auto"
              >
              <div className="w-12 h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full mb-2 md:hidden" />
              
              <div className="w-full flex items-center justify-between">
                <div className="flex items-center gap-3 text-amber-500">
                  <div className="p-2 bg-amber-50 dark:bg-amber-500/10 rounded-full">
                    <ChefHat className="w-5 h-5" />
                  </div>
                  <h3 className="font-bold font-serif text-lg text-slate-800 dark:text-white">{isEn ? 'AI Chef' : 'Chef IA'}</h3>
                </div>
                <button 
                  onClick={() => { setIsOpen(false); playSfx('tap'); vibrate(10); setRecipe(null); setInput(''); }} 
                  className="text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors p-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              
              {!recipe ? (
                <>
                  <div className="text-center w-full space-y-2 mb-2">
                    <h4 className="font-bold text-xl text-slate-800 dark:text-white font-serif">
                      {isEn ? 'What would you like to eat today?' : 'O que quer comer hoje?'}
                    </h4>
                    <p className="text-sm text-slate-500 font-medium px-4">
                      {isEn
                        ? 'Describe the dish or dessert, your fitness goal, and the ingredients you have at home.'
                        : 'Descreva a sobremesa: se é fitness, para ganhar massa, e quais ingredientes você tem em casa.'}
                    </p>
                  </div>

                  <div className="relative w-full">
                    <input
                      ref={inputRef}
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleGenerate()}
                      placeholder={isEn ? 'E.g.: Fit protein fudge with whey...' : t('magic_recipe_placeholder', 'Ex: Doce de leite fit com whey...')}
                      className="w-full bg-slate-50 dark:bg-slate-800 rounded-2xl py-4 pl-5 pr-14 outline-none text-sm border-2 border-slate-100 dark:border-slate-700 focus:border-amber-500 transition-colors shadow-inner"
                    />
                    <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                      <button data-malu-voice-id="Aoede" className="p-2 text-slate-400 hover:text-emerald-500 transition-colors">
                         <Mic className="w-4 h-4" />
                      </button>
                      <button 
                        onClick={handleGenerate}
                        disabled={!input.trim() || isLoading}
                        className="p-2 bg-amber-500 text-white rounded-xl shadow-md hover:bg-amber-600 disabled:opacity-50 transition-colors"
                      >
                        {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {chatMessage && (<div className="w-full rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm leading-relaxed text-slate-100">{chatMessage}</div>)}
<div className="w-full flex justify-center pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setIsOpen(false);
                        playSfx('tap');
                        vibrate(20);
                        window.dispatchEvent(new CustomEvent('app:openQuickDishes'));
                      }}
                      className="text-xs font-bold text-orange-600 dark:text-orange-400 hover:underline flex items-center gap-1.5 p-2 rounded-xl bg-orange-500/10 hover:bg-orange-500/20 transition-colors"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Or tap here to Generate 3 Quick Dishes' : 'Ou toque aqui para Gerar 3 Pratos Rápidos'}</span>
                    </button>
                  </div>
                </>
              ) : (
                <motion.div 
                   initial={{ opacity: 0, y: 10 }}
                   animate={{ opacity: 1, y: 0 }}
                   className="w-full flex-1 overflow-y-auto no-scrollbar space-y-6 bg-slate-950 pb-[calc(7rem+env(safe-area-inset-bottom))]"
                >
                    <div className="flex justify-between items-start gap-3">
                      <h4 className="font-bold text-2xl text-slate-800 dark:text-white leading-tight font-serif">
                        {recipe.title}
                      </h4>
                      <VoicePlayButton
                        text={isEn
                          ? `Magic Recipe: ${recipe.title}. ${recipe.description}. Ingredients: ${recipe.ingredients.join(', ')}. Instructions: ${recipe.instructions.join('. ')}. Approximately ${recipe.calories} calories. Enjoy your meal!`
                          : `Receita Mágica: ${recipe.title}. ${recipe.description}. Os ingredientes são: ${recipe.ingredients.join(', ')}. Modo de preparo: ${recipe.instructions.join('. ')}. E tem aproximadamente ${recipe.calories} calorias. Bom apetite!`}
                        size="md"
                        title={isEn ? 'Listen to recipe with Nuci voice' : 'Ouvir receita com a voz da Nuci'}
                      />
                    </div>
                    <p className="text-base text-slate-600 dark:text-slate-400 italic">
                      "{recipe.description}"
                    </p>
                    
                    <div className="bg-amber-50/50 dark:bg-amber-500/5 rounded-[24px] p-5 border border-amber-100 dark:border-amber-500/10 shadow-sm">
                       <p className="text-sm font-bold text-amber-600 dark:text-amber-500 uppercase tracking-widest mb-3 font-serif">{isEn ? 'Ingredients' : 'Ingredientes'}</p>
                       <ul className="space-y-3">
                         {recipe.ingredients.map((ing, i) => (
                           <li key={i} className="text-sm text-slate-700 dark:text-slate-300 flex items-center gap-3">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-400" /> 
                              {ing}
                           </li>
                         ))}
                       </ul>
                    </div>

                    <div className="space-y-4 px-2">
                       <p className="text-sm font-bold text-slate-500 uppercase tracking-widest">{isEn ? 'Instructions' : 'Modo de Preparo'}</p>
                       <ol className="space-y-4">
                         {recipe.instructions.map((inst, i) => (
                           <li key={i} className="text-sm text-slate-700 dark:text-slate-300 flex gap-4">
                              <span className="font-bold text-amber-500 mt-0.5 shrink-0 w-5">{i+1}.</span>
                              <span className="leading-relaxed">{inst}</span>
                           </li>
                         ))}
                       </ol>
                    </div>

                    <div className="flex items-center justify-between pt-6 border-t border-slate-100 dark:border-slate-800 font-serif">
                      <span className="text-sm font-bold text-slate-500">{isEn ? 'Calories' : 'Valor Energético'}</span>
                      <span className="text-lg font-bold text-emerald-500">{recipe.calories} kcal</span>
                    </div>
                </motion.div>
              )}
            </motion.div>
          </>
        )}
        </AnimatePresence>,
        document.body
      )}
    </>
  );
}