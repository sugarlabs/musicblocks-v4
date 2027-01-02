import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { WidgetInput } from '@/@types/brick.types';

import { useWorkspaceHistoryStore } from '@/stores/history';

import { Widget } from './BrickWidget';

const baseProps = {
  fontSize: 12,
  lineHeight: 14,
  color: '#000',
  borderColor: '#000',
  backgroundColor: '#fff',
};

function renderNumberbox(widget: Extract<WidgetInput, { type: 'numberbox' }>) {
  const result = render(<Widget widget={widget} {...baseProps} />);
  const input = result.container.querySelector('input') as HTMLInputElement;
  return { ...result, input };
}

describe('NumberboxWidget bounds clamping', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useWorkspaceHistoryStore.getState().clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    cleanup();
  });

  it('clamps a value above max and syncs displayed value on blur', () => {
    const widget: Extract<WidgetInput, { type: 'numberbox' }> = {
      type: 'numberbox',
      value: 5,
      min: 0,
      max: 10,
    };
    const { input } = renderNumberbox(widget);

    fireEvent.change(input, { target: { value: '999' } });
    expect(widget.value).toBeLessThanOrEqual(10);
    expect(widget.value).toBe(10);

    fireEvent.blur(input);
    expect(input.value).toBe('10');
    expect(widget.value).toBe(10);
  });

  it('clamps a value below min (including min = 0) and syncs displayed value on blur', () => {
    const widget: Extract<WidgetInput, { type: 'numberbox' }> = {
      type: 'numberbox',
      value: 5,
      min: 0,
      max: 10,
    };
    const { input } = renderNumberbox(widget);

    fireEvent.change(input, { target: { value: '-25' } });
    expect(widget.value).toBeGreaterThanOrEqual(0);
    expect(widget.value).toBe(0);

    fireEvent.blur(input);
    expect(input.value).toBe('0');
    expect(widget.value).toBe(0);
  });

  it('clamps and syncs displayed value on Enter', () => {
    const widget: Extract<WidgetInput, { type: 'numberbox' }> = {
      type: 'numberbox',
      value: 50,
      min: 10,
      max: 100,
    };
    const { input } = renderNumberbox(widget);

    fireEvent.change(input, { target: { value: '5' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(widget.value).toBe(10);
    expect(input.value).toBe('10');
  });

  it('does not interrupt multi-digit typing before editing finishes', () => {
    const widget: Extract<WidgetInput, { type: 'numberbox' }> = {
      type: 'numberbox',
      value: 50,
      min: 10,
      max: 100,
    };
    const { input } = renderNumberbox(widget);

    fireEvent.change(input, { target: { value: '2' } });
    expect(input.value).toBe('2');

    fireEvent.change(input, { target: { value: '25' } });
    expect(input.value).toBe('25');
    expect(widget.value).toBe(25);

    fireEvent.blur(input);
    expect(input.value).toBe('25');
    expect(widget.value).toBe(25);
  });

  it('commits clamped value to history when editing finishes', () => {
    const commitSpy = vi.spyOn(useWorkspaceHistoryStore.getState(), 'commit');
    commitSpy.mockClear();
    const widget: Extract<WidgetInput, { type: 'numberbox' }> = {
      type: 'numberbox',
      value: 5,
      min: 0,
      max: 10,
    };
    const { input } = renderNumberbox(widget);

    fireEvent.change(input, { target: { value: '999' } });
    expect(commitSpy).not.toHaveBeenCalled();

    fireEvent.blur(input);
    expect(commitSpy).toHaveBeenCalledTimes(1);
    expect(widget.value).toBe(10);

    // Advancing past debounce should not trigger a duplicate commit
    vi.advanceTimersByTime(500);
    expect(commitSpy).toHaveBeenCalledTimes(1);
  });

  it('does not commit or wipe redo when clamping leaves the stored value unchanged', () => {
    const commitSpy = vi.spyOn(useWorkspaceHistoryStore.getState(), 'commit');
    commitSpy.mockClear();
    const widget: Extract<WidgetInput, { type: 'numberbox' }> = {
      type: 'numberbox',
      value: 10,
      min: 0,
      max: 10,
    };
    const { input } = renderNumberbox(widget);

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '9' } });
    vi.advanceTimersByTime(600);
    expect(commitSpy).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: '99' } });
    fireEvent.change(input, { target: { value: '999' } });
    expect(widget.value).toBe(10);
    expect(commitSpy).not.toHaveBeenCalled();

    fireEvent.blur(input);
    expect(input.value).toBe('10');
    expect(commitSpy).not.toHaveBeenCalled();

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '9' } });
    fireEvent.change(input, { target: { value: '99' } });
    fireEvent.change(input, { target: { value: '999' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(input.value).toBe('10');
    expect(commitSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(500);
    expect(commitSpy).not.toHaveBeenCalled();
  });

  it('respects one-sided min or max bounds and unbounded inputs', () => {
    const minOnly: Extract<WidgetInput, { type: 'numberbox' }> = {
      type: 'numberbox',
      value: 5,
      min: 0,
    };
    const { input: minInput, unmount: unmountMin } = renderNumberbox(minOnly);
    fireEvent.change(minInput, { target: { value: '-10' } });
    fireEvent.blur(minInput);
    expect(minOnly.value).toBe(0);
    expect(minInput.value).toBe('0');
    unmountMin();

    const maxOnly: Extract<WidgetInput, { type: 'numberbox' }> = {
      type: 'numberbox',
      value: 5,
      max: 10,
    };
    const { input: maxInput, unmount: unmountMax } = renderNumberbox(maxOnly);
    fireEvent.change(maxInput, { target: { value: '50' } });
    fireEvent.blur(maxInput);
    expect(maxOnly.value).toBe(10);
    expect(maxInput.value).toBe('10');
    unmountMax();

    const unbounded: Extract<WidgetInput, { type: 'numberbox' }> = {
      type: 'numberbox',
      value: 5,
    };
    const { input: unboundedInput } = renderNumberbox(unbounded);
    fireEvent.change(unboundedInput, { target: { value: '999' } });
    fireEvent.blur(unboundedInput);
    expect(unbounded.value).toBe(999);
    expect(unboundedInput.value).toBe('999');
  });
});

