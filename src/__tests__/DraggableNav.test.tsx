import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DraggableNav } from '../components/DraggableNav';

describe('DraggableNav - Horizontal Scroll UX & Indicators', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders all 7 primary navigation items with non-shrinking overflow-x-auto layout', () => {
    render(<DraggableNav activeTab="plan" onTabChange={vi.fn()} />);

    const expectedLabels = [
      'Plano',
      'Chef Malu IA',
      'Analisador de prato',
      'Treino',
      'Evolução',
      'Desafios',
      'Mais',
    ];

    for (const label of expectedLabels) {
      const btn = screen.getByRole('button', { name: label });
      expect(btn).toBeTruthy();
      expect(btn.className).toContain('shrink-0');
      expect(btn.className).toContain('whitespace-nowrap');
    }

    const scrollContainer = screen.getByTestId('nav-scroll-container');
    expect(scrollContainer.className).toContain('overflow-x-auto');
    expect(scrollContainer.className).not.toContain('justify-center');
  });

  it('shows left/right fades and arrow buttons according to horizontal scroll position', () => {
    render(<DraggableNav activeTab="plan" onTabChange={vi.fn()} />);
    const scrollContainer = screen.getByTestId('nav-scroll-container');

    let currentScrollLeft = 0;
    Object.defineProperty(scrollContainer, 'clientWidth', { configurable: true, value: 360 });
    Object.defineProperty(scrollContainer, 'scrollWidth', { configurable: true, value: 820 });
    Object.defineProperty(scrollContainer, 'scrollLeft', {
      configurable: true,
      get: () => currentScrollLeft,
      set: (val: number) => {
        currentScrollLeft = val;
      },
    });

    // At start: right indicator visible, left hidden
    fireEvent.scroll(scrollContainer);
    expect(screen.queryByTestId('nav-fade-left')).toBeNull();
    expect(screen.getByTestId('nav-fade-right')).toBeTruthy();

    // Middle position: both indicators visible
    currentScrollLeft = 180;
    fireEvent.scroll(scrollContainer);
    expect(screen.getByTestId('nav-fade-left')).toBeTruthy();
    expect(screen.getByTestId('nav-fade-right')).toBeTruthy();

    // At end: left visible, right hidden
    currentScrollLeft = 460;
    fireEvent.scroll(scrollContainer);
    expect(screen.getByTestId('nav-fade-left')).toBeTruthy();
    expect(screen.queryByTestId('nav-fade-right')).toBeNull();
  });

  it('scrolls active tab into view when activeTab changes and supports wheel horizontal scroll', () => {
    const scrollIntoViewMock = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoViewMock;

    const { rerender } = render(<DraggableNav activeTab="plan" onTabChange={vi.fn()} />);
    expect(scrollIntoViewMock).toHaveBeenCalledTimes(1);

    rerender(<DraggableNav activeTab="challenge" onTabChange={vi.fn()} />);
    expect(scrollIntoViewMock).toHaveBeenCalledTimes(2);

    const scrollContainer = screen.getByTestId('nav-scroll-container');
    let currentScrollLeft = 0;
    Object.defineProperty(scrollContainer, 'clientWidth', { configurable: true, value: 360 });
    Object.defineProperty(scrollContainer, 'scrollWidth', { configurable: true, value: 820 });
    Object.defineProperty(scrollContainer, 'scrollLeft', {
      configurable: true,
      get: () => currentScrollLeft,
      set: (val: number) => {
        currentScrollLeft = val;
      },
    });

    fireEvent.wheel(scrollContainer, { deltaY: 120, deltaX: 0 });
    expect(currentScrollLeft).toBe(120);
  });
});
