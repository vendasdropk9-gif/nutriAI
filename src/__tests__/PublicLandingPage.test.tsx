import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../components/Pricing', () => ({
  PLANS: [
    { id: 'essencial', shortName: 'Essencial', shortNameEn: 'Essential', summary: 'Plano alimentar e treino', summaryEn: 'Meal plan and workouts', monthlyPriceLabel: '19,90', annualPriceLabel: '199', features: [{ included: true, label: 'Plano alimentar', labelEn: 'Meal plan' }] },
    { id: 'pro', shortName: 'Pro', shortNameEn: 'Pro', summary: 'Chef Malu e análise de prato', summaryEn: 'Chef Malu and plate analysis', monthlyPriceLabel: '34,90', annualPriceLabel: '349', features: [{ included: true, label: 'Chef Malu IA', labelEn: 'Chef Malu AI' }] },
    { id: 'elite', shortName: 'Elite', shortNameEn: 'Elite', summary: 'Recursos avançados', summaryEn: 'Advanced features', monthlyPriceLabel: '54,90', annualPriceLabel: '549', features: [{ included: true, label: 'Relatórios de evolução', labelEn: 'Progress reports' }] },
  ],
}));

import { PublicLandingPage } from '../components/PublicLandingPage';

describe('PublicLandingPage', () => {
  it('presents the app and paused plan prices without linking to checkout', () => {
    const onLogin = vi.fn();
    render(<PublicLandingPage onLogin={onLogin} />);

    expect(screen.getByRole('heading', { name: /Uma rotina mais saudável/ })).toBeDefined();
    const plans = screen.getByRole('region', { name: /Escolha o plano ideal/ });
    expect(within(plans).getByText('R$ 19,90')).toBeDefined();
    expect(within(plans).getByText('R$ 34,90')).toBeDefined();
    expect(within(plans).getByText('R$ 54,90')).toBeDefined();
    expect(within(plans).getAllByRole('button', { name: 'Assinatura pausada' }).every((button) => (button as HTMLButtonElement).disabled)).toBe(true);
    expect(screen.queryByRole('link', { name: /checkout|kiwify/i })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(onLogin).toHaveBeenCalledOnce();
  });

  it('updates plan periods and prices when the annual toggle is selected', () => {
    render(<PublicLandingPage onLogin={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Anual' }));

    const plans = screen.getByRole('region', { name: /Escolha o plano ideal/ });
    expect(within(plans).getByText('R$ 199')).toBeDefined();
    expect(within(plans).getByText('R$ 349')).toBeDefined();
    expect(within(plans).getByText('R$ 549')).toBeDefined();
    expect(within(plans).queryByText('1º mês por R$ 5,90; depois, valor mensal')).toBeNull();
  });
});
