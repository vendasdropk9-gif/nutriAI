import React, { useState, useEffect } from 'react';
import { 
  Users, Plus, Check, Heart, Shield, Sparkles, UserCheck, 
  Trash2, Share2, Copy, CheckCircle2, Dog, Baby, User, Scale, Flame,
  Droplets, Droplet
} from 'lucide-react';
import { UserProfile } from '../types';
import { useLocalStorage } from '../hooks/useLocalStorage';
import { playSfx, vibrate } from '../lib/sensory';
import { useLanguage } from '../contexts/LanguageContext';
import { localizeGoal } from '../lib/i18nHelpers';

export interface FamilyMemberProfile {
  id: string;
  name: string;
  relationship: 'main' | 'partner' | 'child' | 'elder' | 'pet';
  age: number;
  weight: number; // kg
  goal: string;
  dailyCalories: number;
  waterGoal?: number; // ml/day
  allergies: string[];
  dietaryRestrictions: string[];
  avatarUrl?: string;
  isPet?: boolean;
}

const DEFAULT_FAMILY: FamilyMemberProfile[] = [];

interface FamilyProfilesManagerProps {
  currentProfile: UserProfile | null;
  onSelectProfile?: (profile: FamilyMemberProfile) => void;
}

export function FamilyProfilesManager({ currentProfile, onSelectProfile }: FamilyProfilesManagerProps) {
  const { language } = useLanguage();
  const isEn = Boolean(language?.toLowerCase().startsWith('en'));
  const familyScope = currentProfile?.id ? currentProfile.id : 'guest';
  const [members, setMembers] = useLocalStorage<FamilyMemberProfile[]>(`nutri-family-members-${familyScope}`, DEFAULT_FAMILY);
  const [activeId, setActiveId] = useLocalStorage<string>(`nutri-active-family-id-${familyScope}`, '');
  const [showAddModal, setShowAddModal] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Form for new member
  const [newName, setNewName] = useState('');
  const [newRelationship, setNewRelationship] = useState<'partner' | 'child' | 'elder' | 'pet'>('child');
  const [newAge, setNewAge] = useState(10);
  const [newWeight, setNewWeight] = useState(35);
  const [newGoal, setNewGoal] = useState('Alimentação Equilibrada');
  const [newCalories, setNewCalories] = useState(1800);
  const [newWaterGoal, setNewWaterGoal] = useState(1500);
  const [newAllergies, setNewAllergies] = useState('');

  const activeMember = members.find(m => m.id === activeId) || members[0] || null;

  // Purge any legacy auto-seeded default/mock family profiles (Você (Principal), Ana, Lucas, Thor)
  useEffect(() => {
    const hasSeededOrMock = members.some(
      (m) =>
        (m.id === 'main_user' && m.name === 'Você (Principal)') ||
        m.name.includes('Ana') ||
        m.name.includes('Lucas') ||
        m.name.includes('Thor')
    );
    if (hasSeededOrMock) {
      const sanitized = members.filter(
        (m) =>
          !(m.id === 'main_user' && m.name === 'Você (Principal)') &&
          !m.name.includes('Ana') &&
          !m.name.includes('Lucas') &&
          !m.name.includes('Thor')
      );
      setMembers(sanitized);
      if (activeId && !sanitized.some((m) => m.id === activeId)) {
        setActiveId(sanitized[0]?.id || '');
      }
    }
  }, [members, activeId, setMembers, setActiveId]);

  const handleSwitchMember = (member: FamilyMemberProfile) => {
    playSfx('tap');
    vibrate(12);
    setActiveId(member.id);
    if (onSelectProfile) {
      onSelectProfile(member);
    }
  };

  const handleAddMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;

    playSfx('success');
    vibrate(20);

    const isPet = newRelationship === 'pet';
    const calculatedWater = isPet ? 500 : Math.round(Number(newWeight) * 35);
    const newMember: FamilyMemberProfile = {
      id: `family_${Date.now()}`,
      name: newName.trim(),
      relationship: newRelationship,
      age: Number(newAge),
      weight: Number(newWeight),
      goal: newGoal,
      dailyCalories: Number(newCalories),
      waterGoal: Number(newWaterGoal) || calculatedWater,
      allergies: newAllergies.split(',').map(a => a.trim()).filter(Boolean),
      dietaryRestrictions: [],
      isPet,
      avatarUrl: isPet 
        ? 'https://images.unsplash.com/photo-1583511655857-d19b40a7a54e?auto=format&fit=crop&q=80&w=200&h=200'
        : 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&q=80&w=200&h=200'
    };

    const updatedMembers = [...members, newMember];
    setMembers(updatedMembers);
    if (!activeId) {
      setActiveId(newMember.id);
    }
    setShowAddModal(false);
    setNewName('');
    setNewWaterGoal(1500);
  };

  const handleDeleteMember = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    playSfx('tap');
    vibrate(15);
    const remaining = members.filter(m => m.id !== id);
    setMembers(remaining);
    if (activeId === id) {
      setActiveId(remaining[0]?.id || '');
    }
  };

  const handleShareFamilyGoals = () => {
    if (members.length === 0) return;
    playSfx('tap');
    vibrate(15);
    const summaryText = members
      .map(m => `• ${m.name}: ${m.dailyCalories} ${isEn ? 'kcal/day' : 'kcal/dia'} (${localizeGoal(m.goal, isEn)})`)
      .join('\n');
    const shareMessage = isEn
      ? `👨‍👩‍👧‍👦 Family Nutrition Goals on NutriAI:\n\n${summaryText}\n\nTracked in real time with NutriAI!`
      : `👨‍👩‍👧‍👦 Metas Nutricionais da Família no NutriAI:\n\n${summaryText}\n\nAcompanhado em tempo real pelo NutriAI!`;
    
    if (navigator.clipboard) {
      navigator.clipboard.writeText(shareMessage);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    }
  };

  return (
    <div className="w-full max-w-4xl mx-auto p-6 bg-white dark:bg-slate-800 rounded-3xl border border-slate-200 dark:border-slate-700 shadow-xl space-y-6 animate-fade-in">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-700 pb-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 w-full">
          <div className="p-3 rounded-2xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 shrink-0 w-12 h-12 flex items-center justify-center">
            <Users className="w-6 h-6" />
          </div>
          <div className="min-w-0 w-full">
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-800 dark:text-slate-100 flex flex-wrap items-center gap-2">
              <span>{isEn ? 'Family & Pet Profile Management' : 'Gestão de Perfil Familiar & Pets'}</span>
              <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 text-xs font-bold">
                {members.length}{' '}
                {isEn
                  ? members.length === 1 ? 'Active Profile' : 'Active Profiles'
                  : members.length === 1 ? 'Perfil Ativo' : 'Perfis Ativos'}
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {isEn
                ? 'Manage diets, restrictions, and daily calories for the whole family in one account.'
                : 'Gerencie dietas, restrições e calorias diárias de toda a família em uma única conta.'}
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full lg:w-auto shrink-0">
          {members.length > 0 && (
            <button
              onClick={handleShareFamilyGoals}
              className="px-4 py-2.5 rounded-full bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer w-full sm:w-auto text-center"
            >
              {copiedLink ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : <Share2 className="w-4 h-4 text-indigo-500" />}
              <span>{copiedLink ? (isEn ? 'Copied!' : 'Copiado!') : (isEn ? 'Share Goals' : 'Compartilhar Metas')}</span>
            </button>
          )}

          <button
            onClick={() => { setShowAddModal(true); playSfx('tap'); }}
            className="px-4 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md w-full sm:w-auto text-center"
          >
            <Plus className="w-4 h-4" />
            <span>{isEn ? 'Add Family Member' : 'Adicionar Familiar'}</span>
          </button>
        </div>
      </div>

      {/* Empty State or Profile Cards Grid */}
      {members.length === 0 ? (
        <div className="p-8 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-3">
          <Users className="w-10 h-10 text-indigo-400/70 mx-auto" />
          <div className="space-y-1">
            <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
              {isEn ? 'No family profiles registered yet' : 'Nenhum perfil familiar cadastrado ainda'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {isEn
                ? 'You have not added any family members or pets to this account yet. Click "Add Family Member" whenever you want to register someone.'
                : 'Você ainda não adicionou familiares ou pets nesta conta. Clique em "Adicionar Familiar" quando quiser cadastrar alguém.'}
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
          {members.map(member => {
            const isActive = activeMember?.id === member.id;
            return (
              <div
                key={member.id}
                onClick={() => handleSwitchMember(member)}
                className={`relative p-4 rounded-2xl border transition-all cursor-pointer space-y-3 ${
                  isActive
                    ? 'bg-indigo-50/80 dark:bg-indigo-950/40 border-indigo-500 ring-2 ring-indigo-500/30 shadow-lg'
                    : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-indigo-300 dark:hover:border-indigo-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="relative">
                    <img
                      src={member.avatarUrl}
                      alt={member.name}
                      className="w-12 h-12 rounded-full object-cover border-2 border-white dark:border-slate-800 shadow-sm"
                    />
                    {member.isPet ? (
                      <span className="absolute -bottom-1 -right-1 p-1 rounded-full bg-amber-500 text-white text-[10px]">
                        <Dog className="w-3 h-3" />
                      </span>
                    ) : member.relationship === 'child' ? (
                      <span className="absolute -bottom-1 -right-1 p-1 rounded-full bg-sky-500 text-white text-[10px]">
                        <Baby className="w-3 h-3" />
                      </span>
                    ) : null}
                  </div>

                  {isActive && (
                    <span className="px-2 py-0.5 rounded-full bg-indigo-500 text-white text-[10px] font-bold flex items-center gap-1">
                      <UserCheck className="w-3 h-3" /> {isEn ? 'Active' : 'Ativo'}
                    </span>
                  )}

                  <button
                    onClick={(e) => handleDeleteMember(member.id, e)}
                    className="p-1 rounded-full text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-all cursor-pointer"
                    title={isEn ? 'Remove profile' : 'Remover perfil'}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div>
                  <h3 className="font-extrabold text-sm text-slate-800 dark:text-slate-100 truncate">
                    {member.name}
                  </h3>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                    {member.age} {isEn ? 'yrs' : 'anos'} • {member.weight} kg
                  </span>
                </div>

                <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800 text-[11px] space-y-1">
                  <div className="flex items-center justify-between gap-1 flex-wrap">
                    <div className="flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-bold">
                      <Flame className="w-3.5 h-3.5" />
                      <span>{member.dailyCalories} {isEn ? 'kcal/day' : 'kcal/dia'}</span>
                    </div>
                    <div className="flex items-center gap-1 text-cyan-600 dark:text-cyan-400 font-bold">
                      <Droplets className="w-3.5 h-3.5" />
                      <span>{member.waterGoal || Math.round(member.weight * 35)} {isEn ? 'ml/day' : 'ml/dia'}</span>
                    </div>
                  </div>
                  <p className="text-slate-500 dark:text-slate-400 truncate text-[10px]">
                    {localizeGoal(member.goal, isEn)}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Active Member Selected Summary Banner */}
      {activeMember && (
        <div className="p-4 rounded-2xl bg-gradient-to-r from-indigo-900 to-slate-900 text-white flex flex-col sm:flex-row items-center justify-between gap-4 shadow-lg">
          <div className="flex items-center gap-3">
            <img
              src={activeMember.avatarUrl}
              alt={activeMember.name}
              className="w-12 h-12 rounded-full object-cover border-2 border-indigo-400"
            />
            <div>
              <span className="text-[10px] text-indigo-300 font-bold uppercase tracking-wider block">
                {isEn ? 'Currently Selected Profile' : 'Perfil Selecionado Atualmente'}
              </span>
              <h4 className="text-base font-extrabold text-white flex items-center gap-2">
                <span>{activeMember.name}</span>
                <span className="text-xs font-normal text-indigo-200">({localizeGoal(activeMember.goal, isEn)})</span>
              </h4>
            </div>
          </div>

          <div className="flex items-center gap-4 text-xs font-semibold text-indigo-100 flex-wrap sm:flex-nowrap">
            <div className="text-center">
              <span className="block text-[10px] text-indigo-300">{isEn ? 'Allergies' : 'Alergias'}</span>
              <span>{activeMember.allergies.length > 0 ? activeMember.allergies.join(', ') : (isEn ? 'None' : 'Nenhuma')}</span>
            </div>
            <div className="h-8 w-px bg-indigo-700/60" />
            <div className="text-center">
              <span className="block text-[10px] text-indigo-300">{isEn ? 'Recommended Calories' : 'Calorias Recomendadas'}</span>
              <span className="text-emerald-400 font-bold">{activeMember.dailyCalories} kcal</span>
            </div>
            <div className="h-8 w-px bg-indigo-700/60" />
            <div className="text-center">
              <span className="block text-[10px] text-indigo-300">{isEn ? 'Water Goal' : 'Meta de Água'}</span>
              <span className="text-cyan-300 font-bold">{activeMember.waterGoal || Math.round(activeMember.weight * 35)} ml</span>
            </div>
          </div>
        </div>
      )}

      {/* Modal Adicionar Familiar */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-6 shadow-2xl space-y-4">
            <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100">
              {isEn ? 'Register New Family Member or Pet' : 'Cadastrar Novo Familiar ou Pet'}
            </h3>

            <form onSubmit={handleAddMember} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-600 dark:text-slate-300 font-bold mb-1">
                  {isEn ? 'Member Name' : 'Nome do Integrante'}
                </label>
                <input
                  type="text"
                  required
                  placeholder={isEn ? 'E.g., Maria (Partner) or Rex (Dog)' : 'Ex: Maria (Cônjuge) ou Rex (Dog)'}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 font-bold mb-1">
                    {isEn ? 'Relationship' : 'Vínculo'}
                  </label>
                  <select
                    value={newRelationship}
                    onChange={(e) => setNewRelationship(e.target.value as any)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                  >
                    <option value="partner">{isEn ? 'Partner' : 'Cônjuge'}</option>
                    <option value="child">{isEn ? 'Child' : 'Filho(a) / Criança'}</option>
                    <option value="elder">{isEn ? 'Senior' : 'Idoso(a)'}</option>
                    <option value="pet">{isEn ? 'Pet (Dog/Cat)' : 'Pet (Cão/Gato)'}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 font-bold mb-1">
                    {isEn ? 'Age (Years)' : 'Idade (Anos)'}
                  </label>
                  <input
                    type="number"
                    value={newAge}
                    onChange={(e) => setNewAge(Number(e.target.value))}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 font-bold mb-1">
                    {isEn ? 'Weight (kg)' : 'Peso (kg)'}
                  </label>
                  <input
                    type="number"
                    value={newWeight}
                    onChange={(e) => setNewWeight(Number(e.target.value))}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 font-bold mb-1">
                    {isEn ? 'Calories / day' : 'Calorias / dia'}
                  </label>
                  <input
                    type="number"
                    value={newCalories}
                    onChange={(e) => setNewCalories(Number(e.target.value))}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-slate-600 dark:text-slate-300 font-bold flex items-center gap-1">
                    <Droplets className="w-3.5 h-3.5 text-cyan-500" />
                    {isEn ? 'Daily Water Goal (ml)' : 'Meta Diária de Água (ml)'}
                  </label>
                  <button
                    type="button"
                    onClick={() => setNewWaterGoal(Math.round(newWeight * 35))}
                    className="text-[10px] text-cyan-600 dark:text-cyan-400 hover:underline cursor-pointer font-medium"
                  >
                    {isEn ? `Suggest by weight (~${Math.round(newWeight * 35)}ml)` : `Sugerir pelo peso (~${Math.round(newWeight * 35)}ml)`}
                  </button>
                </div>
                <input
                  type="number"
                  step="50"
                  value={newWaterGoal}
                  onChange={(e) => setNewWaterGoal(Number(e.target.value))}
                  placeholder={isEn ? 'E.g., 2000' : 'Ex: 2000'}
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                />
                <div className="flex gap-1.5 mt-1.5 flex-wrap">
                  {[1200, 1500, 2000, 2500, 3000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setNewWaterGoal(preset)}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition cursor-pointer ${
                        newWaterGoal === preset
                          ? 'bg-cyan-600 text-white shadow-sm'
                          : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                      }`}
                    >
                      {preset}ml
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-300 font-bold mb-1">
                  {isEn ? 'Allergies (comma-separated)' : 'Alergias (separadas por vírgula)'}
                </label>
                <input
                  type="text"
                  placeholder={isEn ? 'E.g., Peanuts, Lactose, Food dye' : 'Ex: Amendoim, Lactose, Corante'}
                  value={newAllergies}
                  onChange={(e) => setNewAllergies(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                />
              </div>

              <div className="pt-3 flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="flex-1 py-2.5 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold hover:bg-slate-200 cursor-pointer"
                >
                  {isEn ? 'Cancel' : 'Cancelar'}
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer shadow-md"
                >
                  {isEn ? 'Save Member' : 'Salvar Integrante'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
