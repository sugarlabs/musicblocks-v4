import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Trash } from './Trash';
import { useTrashStore } from '@/stores/trash';

function domRect(x: number, y: number, w: number, h: number): DOMRect {
  return {
    x,
    y,
    left: x,
    top: y,
    width: w,
    height: h,
    right: x + w,
    bottom: y + h,
    toJSON: () => ({}),
  };
}

describe('Trash', () => {
  beforeEach(() => {
    useTrashStore.setState({ bounds: null, isHovered: false, isAcknowledging: false });
  });

  it('has an accessible name', () => {
    render(<Trash />);
    expect(screen.getByRole('img', { name: 'Trash' })).toBeTruthy();
  });

  it('is not hidden from assistive technology', () => {
    render(<Trash />);
    const el = screen.getByTestId('workspace-trash');
    expect(el.getAttribute('aria-hidden')).toBeNull();
  });

  it('preserves pointer-events-none', () => {
    render(<Trash />);
    const el = screen.getByTestId('workspace-trash');
    expect(el.className).toContain('pointer-events-none');
  });

  it('has a live region that announces hover state', () => {
    render(<Trash />);
    const liveRegion = screen.getByRole('status');
    expect(liveRegion.textContent).toBe('');

    act(() => {
      useTrashStore.setState({ isHovered: true });
    });
    expect(liveRegion.textContent).toBe('Release to delete');

    act(() => {
      useTrashStore.setState({ isHovered: false });
    });
    expect(liveRegion.textContent).toBe('');
  });

  it('updates bounds on window resize and ancestor scroll, and stops after unmount', () => {
    const { unmount } = render(<Trash />);
    const el = screen.getByTestId('workspace-trash');
    let current = domRect(100, 200, 56, 56);
    vi.spyOn(el, 'getBoundingClientRect').mockImplementation(() => current);

    act(() => {
      current = domRect(120, 240, 56, 56);
      window.dispatchEvent(new Event('resize'));
    });
    expect(useTrashStore.getState().bounds).toEqual({ x: 120, y: 240, w: 56, h: 56 });

    act(() => {
      current = domRect(120, 80, 56, 56);
      document.dispatchEvent(new Event('scroll'));
    });
    expect(useTrashStore.getState().bounds).toEqual({ x: 120, y: 80, w: 56, h: 56 });

    unmount();
    expect(useTrashStore.getState().bounds).toBeNull();

    act(() => {
      current = domRect(300, 400, 56, 56);
      window.dispatchEvent(new Event('resize'));
      document.dispatchEvent(new Event('scroll'));
    });
    expect(useTrashStore.getState().bounds).toBeNull();
  });
});
