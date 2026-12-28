import React, { useState } from 'react';
import { ArrowRight, Check, Globe, HeartPulse, Sparkles } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { PLANS } from './Pricing';

interface PublicLandingPageProps {
  onLogin: () => void;
}

const BRAND_NAME = 'NutriAI';
const CURRENCY_LABEL = 'R$';

const FEATURES = [
  {
    title: 'Plano alimentar',
    description: 'Cardápios organizados para suas metas e rotina.',
    descriptionEn: 'Meal plans organized around your goals and routine.',
    icon: HeartPulse,
  },
  {
    title: 'Chef Nuci AI',
    description: 'Ideias e orientação culinária para o seu dia a dia.',
    descriptionEn: 'Cooking ideas and guidance for your everyday meals.',
    icon: Sparkles,
  },
  {
    title: 'Analisador de prato',
    description: 'Entenda sua refeição com análise por foto.',
    descriptionEn: 'Understand your meal with photo-based analysis.',
    icon: Check,
  },
  {
    title: 'Treino',
    description: 'Rotinas de exercícios alinhadas aos seus objetivos.',
    descriptionEn: 'Exercise routines aligned with your goals.',
    icon: HeartPulse,
  },
  {
    title: 'Evolução',
    description: 'Acompanhe registros e progresso ao longo do tempo.',
    descriptionEn: 'Follow your records and progress over time.',
    icon: ArrowRight,
  },
];

export function PublicLandingPage({ onLogin }: PublicLandingPageProps) {
  const { language, changeLanguage } = useLanguage();
  const isEn = language.startsWith('en');
  const [annual, setAnnual] = useState(false);
  const heroFeatures = isEn
    ? ['Meal plan', 'Chef Nuci AI', 'Plate analyzer', 'Workout']
    : ['Plano alimentar', 'Chef Nuci AI', 'Analisador de prato', 'Treino'];

  const setNextLanguage = () => {
    void changeLanguage(isEn ? 'pt-BR' : 'en-US');
  };

  return (
    <main className="min-h-screen bg-[#f4f9f6] text-slate-900">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <a href="#inicio" className="text-xl font-black tracking-tight text-emerald-800" translate="no">{BRAND_NAME}</a>
        <nav className="flex items-center gap-3">
          <a href="#planos" className="hidden text-sm font-bold text-slate-600 hover:text-emerald-700 sm:inline">
            {isEn ? 'Plans' : 'Planos'}
          </a>
          <button
            type="button"
            onClick={setNextLanguage}
            className="inline-flex min-h-10 items-center gap-2 rounded-full border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700"
            aria-label={isEn ? 'Mudar idioma para português' : 'Switch language to English'}
          >
            <Globe className="h-4 w-4" />
            {isEn ? 'English' : 'Português'}
          </button>
          <button
            type="button"
            onClick={onLogin}
            className="min-h-10 rounded-full bg-emerald-700 px-5 text-sm font-extrabold text-white hover:bg-emerald-800"
          >
            {isEn ? 'Sign in' : 'Entrar'}
          </button>
        </nav>
      </header>

      <section id="inicio" className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-20 pt-12 sm:px-8 md:grid-cols-2 md:pb-28 md:pt-20">
        <div>
          <p className="mb-5 inline-flex rounded-full bg-emerald-100 px-4 py-2 text-xs font-extrabold uppercase tracking-wide text-emerald-800">
            {isEn ? 'Nutrition, movement and progress' : 'Alimentação, movimento e evolução'}
          </p>
          <h1 className="max-w-2xl text-4xl font-black leading-tight tracking-tight sm:text-5xl md:text-6xl">
            {isEn ? 'Your health routine, with NutriAI by your side.' : 'Uma rotina mais saudável, com o NutriAI ao seu lado.'}
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-slate-600">
            {isEn
              ? 'Plan meals, explore recipes with Chef Nuci, analyze your plate, move with guided workouts and follow your progress in one app.'
              : 'Planeje refeições, descubra receitas com a Chef Nuci, analise seu prato, treine com orientação e acompanhe sua evolução em um só app.'}
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <button type="button" onClick={onLogin} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-emerald-700 px-6 font-extrabold text-white hover:bg-emerald-800">
              {isEn ? 'Create account or sign in' : 'Entrar ou criar conta'} <ArrowRight className="h-4 w-4" />
            </button>
            <a href="#planos" className="inline-flex min-h-12 items-center rounded-full border border-emerald-800/20 bg-white px-6 font-extrabold text-emerald-900 hover:bg-emerald-50">
              {isEn ? 'See plans' : 'Conhecer planos'}
            </a>
          </div>
        </div>
        <div className="rounded-[2rem] bg-gradient-to-br from-emerald-700 to-teal-900 p-7 text-white shadow-2xl sm:p-10">
          <p className="text-sm font-bold uppercase tracking-widest text-emerald-100">{isEn ? 'NutriAI in your routine' : 'NutriAI na sua rotina'}</p>
          <h2 className="mt-3 text-3xl font-black">{isEn ? 'Everything connected to your goals.' : 'Tudo conectado às suas metas.'}</h2>
          <p className="mt-4 leading-relaxed text-emerald-50/90">
            {isEn
              ? 'Practical tools to support your choices, with information you can review in your profile.'
              : 'Recursos práticos para apoiar suas escolhas, com informações que você acompanha no seu perfil.'}
          </p>
          <div className="mt-7 grid grid-cols-2 gap-3">
            {heroFeatures.map((feature) => (
              <div key={feature} className="rounded-2xl border border-white/15 bg-white/10 p-4 text-sm font-bold">
                {feature}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-white py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-black uppercase tracking-widest text-emerald-700">{isEn ? 'Tools for your routine' : 'Recursos para sua rotina'}</p>
            <h2 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">{isEn ? 'Simple ways to stay on track.' : 'Recursos para cuidar de cada etapa.'}</h2>
          </div>
          <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {FEATURES.map(({ title, description, descriptionEn, icon: Icon }) => (
              <article key={title} className="rounded-3xl border border-slate-100 bg-[#f8fbf9] p-5">
                <Icon className="h-6 w-6 text-emerald-700" />
                <h3 className="mt-4 font-extrabold">{isEn ? title === 'Plano alimentar' ? 'Meal plan' : title === 'Treino' ? 'Workout' : title === 'Evolução' ? 'Progress' : title === 'Analisador de prato' ? 'Plate analyzer' : 'Chef Nuci AI' : title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{isEn ? descriptionEn : description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="planos" aria-labelledby="planos-title" className="scroll-mt-8 py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-black uppercase tracking-widest text-emerald-700">{isEn ? 'Plans' : 'Planos'}</p>
            <h2 id="planos-title" className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">{isEn ? 'Choose what fits your moment.' : 'Escolha o plano ideal para você.'}</h2>
            <p className="mt-3 text-slate-600">{isEn ? 'Subscriptions are currently paused.' : 'As assinaturas estão pausadas no momento.'}</p>
            <div className="mt-6 inline-flex rounded-full border border-slate-200 bg-white p-1">
              <button type="button" onClick={() => setAnnual(false)} className={`rounded-full px-5 py-2 text-sm font-bold ${annual ? 'text-slate-600' : 'bg-emerald-700 text-white'}`} aria-pressed={!annual}>{isEn ? 'Monthly' : 'Mensal'}</button>
              <button type="button" onClick={() => setAnnual(true)} className={`rounded-full px-5 py-2 text-sm font-bold ${annual ? 'bg-emerald-700 text-white' : 'text-slate-600'}`} aria-pressed={annual}>{isEn ? 'Annual' : 'Anual'}</button>
            </div>
          </div>
          <div className="mt-9 grid gap-5 md:grid-cols-3">
            {PLANS.map((plan) => (
              <article key={plan.id} className="flex flex-col rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
                <h3 className="text-xl font-black">{isEn ? plan.shortNameEn : plan.shortName}</h3>
                <p className="mt-2 min-h-12 text-sm text-slate-600">{isEn ? plan.summaryEn : plan.summary}</p>
                <p className="mt-5 text-3xl font-black text-emerald-800" translate="no">
                  {CURRENCY_LABEL} {annual ? plan.annualPriceLabel : plan.monthlyPriceLabel}
                  <span className="ml-1 text-sm font-bold text-slate-500">{annual ? (isEn ? '/year' : '/ano') : (isEn ? '/month' : '/mês')}</span>
                </p>
                {!annual && (
                  <p className="mt-1 text-sm font-bold text-emerald-700">
                    {isEn ? 'First month R$ 5.90, then monthly price' : '1º mês por R$ 5,90; depois, valor mensal'}
                  </p>
                )}
                <ul className="mt-5 flex-1 space-y-2 text-sm text-slate-700">
                  {(isEn ? plan.features.filter((feature) => feature.included).map((feature) => feature.labelEn) : plan.features.filter((feature) => feature.included).map((feature) => feature.label)).slice(0, 4).map((feature) => (
                    <li key={feature} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />{feature}</li>
                  ))}
                </ul>
                <button type="button" disabled className="mt-7 min-h-12 cursor-not-allowed rounded-full bg-slate-100 px-5 text-sm font-extrabold text-slate-500" aria-disabled="true">
                  {isEn ? 'Subscription paused' : 'Assinatura pausada'}
                </button>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-white py-16">
        <div className="mx-auto max-w-3xl px-5 sm:px-8">
          <h2 className="text-3xl font-black">{isEn ? 'Frequently asked questions' : 'Dúvidas frequentes'}</h2>
          <div className="mt-6 space-y-5">
            <div><h3 className="font-extrabold">{isEn ? 'Can I subscribe now?' : 'Posso assinar agora?'}</h3><p className="mt-1 text-sm text-slate-600">{isEn ? 'Subscriptions are paused; plan buttons do not open checkout.' : 'As assinaturas estão pausadas; os botões de planos não abrem checkout.'}</p></div>
            <div><h3 className="font-extrabold">{isEn ? 'What does NutriAI include?' : 'O que encontro no NutriAI?'}</h3><p className="mt-1 text-sm text-slate-600">{isEn ? 'Meal planning, Chef Nuci AI, plate analysis, workouts and progress tracking.' : 'Plano alimentar, Chef Nuci AI, analisador de prato, treino e acompanhamento da evolução.'}</p></div>
            <div><h3 className="font-extrabold">{isEn ? 'How do I access the app?' : 'Como acesso o aplicativo?'}</h3><p className="mt-1 text-sm text-slate-600">{isEn ? 'Sign in or create an account to continue.' : 'Entre ou crie uma conta para continuar.'}</p></div>
          </div>
        </div>
      </section>

      <footer className="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-8 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <span translate="no">© {new Date().getFullYear()} {BRAND_NAME}</span>
        <div className="flex gap-5">
          <a className="underline hover:text-emerald-800" href="/termos.html">{isEn ? 'Terms' : 'Termos'}</a>
          <a className="underline hover:text-emerald-800" href="/privacidade.html">{isEn ? 'Privacy' : 'Privacidade'}</a>
        </div>
      </footer>
    </main>
  );
}
