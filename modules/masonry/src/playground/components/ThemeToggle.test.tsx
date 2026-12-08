import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { THEME_STORAGE_KEY, useThemeStore } from '../stores/theme';
import { ThemeToggle } from './ThemeToggle';

describe('ThemeToggle', () => {
  let matchesMedia = false;

  beforeEach(() => {
    matchesMedia = false;
    localStorage.clear();
    document.documentElement.className = '';
    document.documentElement.removeAttribute('style');

    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: matchesMedia,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    useThemeStore.setState({ preference: 'system', resolvedTheme: 'light' });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
    document.documentElement.className = '';
    document.documentElement.removeAttribute('style');
  });

  it('renders light, dark, and system buttons', () => {
    render(<ThemeToggle />);

    expect(screen.getByRole('group', { name: 'Theme mode' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Switch to light mode' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Switch to dark mode' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Switch to system mode' })).toBeTruthy();
  });

  it('marks only the system button as pressed when OS is dark and preference is system', () => {
    matchesMedia = true;
    useThemeStore.setState({ preference: 'system', resolvedTheme: 'dark' });

    render(<ThemeToggle />);

    expect(
      screen.getByRole('button', { name: 'Switch to system mode' }).getAttribute('aria-pressed'),
    ).toBe('true');
    expect(
      screen.getByRole('button', { name: 'Switch to light mode' }).getAttribute('aria-pressed'),
    ).toBe('false');
    expect(
      screen.getByRole('button', { name: 'Switch to dark mode' }).getAttribute('aria-pressed'),
    ).toBe('false');
  });

  it('updates preference and pressed state when clicking each option', () => {
    matchesMedia = true;

    render(<ThemeToggle />);

    const lightButton = screen.getByRole('button', { name: 'Switch to light mode' });
    const darkButton = screen.getByRole('button', { name: 'Switch to dark mode' });
    const systemButton = screen.getByRole('button', { name: 'Switch to system mode' });

    fireEvent.click(darkButton);
    expect(useThemeStore.getState().preference).toBe('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(darkButton.getAttribute('aria-pressed')).toBe('true');
    expect(lightButton.getAttribute('aria-pressed')).toBe('false');
    expect(systemButton.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(lightButton);
    expect(useThemeStore.getState().preference).toBe('light');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    expect(lightButton.getAttribute('aria-pressed')).toBe('true');
    expect(darkButton.getAttribute('aria-pressed')).toBe('false');
    expect(systemButton.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(systemButton);
    expect(useThemeStore.getState().preference).toBe('system');
    expect(useThemeStore.getState().resolvedTheme).toBe('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('system');
    expect(systemButton.getAttribute('aria-pressed')).toBe('true');
    expect(lightButton.getAttribute('aria-pressed')).toBe('false');
    expect(darkButton.getAttribute('aria-pressed')).toBe('false');
  });
});
