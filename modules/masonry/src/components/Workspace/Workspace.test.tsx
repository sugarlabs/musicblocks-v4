// Component smoke test for the Workspace's palette drag wiring. Renders into jsdom via React
// Testing Library. interact.js pointer choreography (real pointerdown/move/up sequences) is not
// reproducible reliably under jsdom, so drag start/move/end behavior itself is covered by the
// pure-function tests in useDragFromPalette.test.tsx and exercised manually via the playground;
// this file verifies the pieces mount and react to the drag store correctly.

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import interact from 'interactjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PaletteConfig } from '@/@types/palette.types';
import type { TowerStatementNode } from '@/@types/tower.types';
import type { TowerState } from '@/@types/workspace.types';

import { makeEmptyStatement, makeEmptyValue } from '@/mocks/tower';
import { useActionMenuStore } from '@/stores/actionMenu';
import { useBrickLayoutStore } from '@/stores/brick';
import { useWorkspaceScaleStore } from '@/stores/scale';
import { useConnectionPreviewStore } from '@/stores/connection-preview';
import { usePaletteDragStore } from '@/stores/palette';
import { useTrashStore } from '@/stores/trash';
import { useWorkspaceViewportStore } from '@/stores/viewport';
import { useWorkspaceStore } from '@/stores/workspace';
import { createBrickModel, wrapAsRootNode } from '@/utils/brick-model-factory';
import { DEFAULT_SCALE_LEVEL, FOLD_TOGGLE_SELECTOR, MAX_SCALE_LEVEL } from '@/utils/constants';

import { Workspace } from './Workspace';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  usePaletteDragStore.setState({ dragged: null });
  useActionMenuStore.setState({ brickId: null });
  useWorkspaceStore.setState({
    towers: {},
    selectedBrickId: null,
  });
  useTrashStore.setState({ bounds: null, isHovered: false });
  useBrickLayoutStore.setState({ coords: {}, mounted: {}, positioned: {} });
  useWorkspaceViewportStore.setState({ offset: { x: 0, y: 0 } });
  useConnectionPreviewStore.setState({ activeTarget: null, isValid: false, snapPosition: null });
  useWorkspaceScaleStore.setState({ level: DEFAULT_SCALE_LEVEL });
});

// -------------------------------------------------------------------------------------------------
// Fixtures
// -------------------------------------------------------------------------------------------------

/** Deterministic stub for the icon component slot. */
const StubIcon = (props: { className?: string; style?: React.CSSProperties }) => (
  <span data-testid="stub-icon" {...props} />
);

const paletteConfig: PaletteConfig = {
  classifications: [
    {
      name: 'Music',
      icon: StubIcon,
      categories: [
        {
          name: 'Rhythm',
          icon: StubIcon,
          color: '#123456',
          bricks: [
            {
              id: 'r1',
              name: 'Note',
              description: 'play a note',
              brick: {
                kind: 'statement',
                widget: { type: 'label', text: 'Note' },
                colorsDefault: {
                  background: '#e07a5f',
                  foreground: '#ffffff',
                  border: '#00000033',
                },
                tooltipText: 'play a note',
              },
            },
          ],
        },
      ],
    },
  ],
};

/** Builds a one-brick tower the same way a palette drop does, so the canvas holds something. */
function makeTower(id: string): TowerState {
  const entry = paletteConfig.classifications[0].categories[0].bricks[0];

  return { id, root: wrapAsRootNode(createBrickModel(entry.brick)), position: { x: 0, y: 0 } };
}

/**
 * A two-brick tower whose cavity holds the second brick, so a fold has something to hide.
 *
 * Both bricks are marked mounted up front: `TowerBrick` renders nothing until they are, and the
 * point of the fold test is what the canvas lists, not when the layout pass gets to it.
 */
function makeNestingTower(id: string, folded = false): TowerState {
  const outer = makeEmptyStatement(`${id}-outer`, 0, true);
  const inner = makeEmptyStatement(`${id}-inner`, 0, false);

  outer.nestedNext = inner;
  inner.prev = outer;
  outer.model.isNestingFolded = folded;

  useBrickLayoutStore.getState().setMounted({ [outer.model.id]: true, [inner.model.id]: true });

  return { id, root: outer, position: { x: 0, y: 0 } };
}

/**
 * A one-brick tower whose single argument slot holds a numberbox value brick, so the canvas has a
 * real `<input>` for the typing guard to be tested against.
 */
function makeTowerWithInput(id: string): TowerState {
  const root = makeEmptyStatement(`${id}-root`, 1);
  const value = makeEmptyValue(`${id}-value`);

  root.args[0] = value;
  value.parent = root;

  useBrickLayoutStore.getState().setMounted({ [root.model.id]: true, [value.model.id]: true });

  return { id, root, position: { x: 0, y: 0 } };
}

/** The wrapper a brick's highlight rides on, inside the element that seats it in the tower. */
function highlightLayerOf(container: HTMLElement, brickId: string) {
  return container.querySelector<HTMLElement>(`[data-id="${brickId}"]`)
    ?.firstElementChild as HTMLElement;
}

/** The ids of the bricks the canvas has actually put in the DOM. */
function renderedBrickIds(container: HTMLElement) {
  return Array.from(container.querySelectorAll<HTMLElement>('[data-id]')).map(
    (el) => el.dataset.id,
  );
}

/** The fold toggle on the named brick, or null when that brick has none. */
function foldToggleOf(container: HTMLElement, brickId: string) {
  return container.querySelector<HTMLButtonElement>(
    `[data-id="${brickId}"] ${FOLD_TOGGLE_SELECTOR}`,
  );
}

/** The Trash's positioning node, or null while it is off the canvas. */
function queryTrash(container: HTMLElement) {
  return container.querySelector<HTMLElement>('[data-testid="workspace-trash"]');
}

/** The node a pan moves, holding everything drawn in canvas coordinates. */
function queryViewport(container: HTMLElement) {
  return container.querySelector<HTMLElement>('[data-testid="workspace-viewport"]');
}

/** The row the canvas controls are anchored in, bottom right of the canvas. */
function queryControls(container: HTMLElement) {
  return container.querySelector<HTMLElement>('[data-testid="workspace-controls"]');
}

// -------------------------------------------------------------------------------------------------

describe('Workspace', () => {
  it('renders the palette with drag-source slots and binds the drag hook without crashing', () => {
    const { container } = render(<Workspace config={{ palette: paletteConfig }} />);

    // The palette slot carries the delegated drag-source markup the hook binds against.
    const slot = container.querySelector('.palette-brick-slot');
    expect(slot).not.toBeNull();
    expect(slot?.getAttribute('data-brick-id')).toBe('r1');
  });

  it('keeps the drag ghost mounted but hidden and empty while no drag is active', () => {
    const { container } = render(<Workspace config={{ palette: paletteConfig }} />);

    const ghost = container.querySelector('.pointer-events-none.absolute.z-50');
    expect(ghost).not.toBeNull();
    // Hidden until the drag hook reveals it, and empty until the store carries a payload.
    expect((ghost as HTMLElement).style.display).toBe('none');
    expect(ghost?.childElementCount).toBe(0);
  });

  it('mounts a brick preview inside the ghost while the drag store holds a payload', () => {
    const { container } = render(<Workspace config={{ palette: paletteConfig }} />);
    const entry = paletteConfig.classifications[0].categories[0].bricks[0];

    act(() => {
      usePaletteDragStore.getState().startDrag(entry);
    });

    const ghost = container.querySelector('.pointer-events-none.absolute.z-50');
    expect(ghost?.childElementCount).toBeGreaterThan(0);

    act(() => {
      usePaletteDragStore.getState().endDrag();
    });

    expect(ghost?.childElementCount).toBe(0);
  });

  it('clears the active drag from the store when the Workspace unmounts mid-drag', () => {
    const { unmount } = render(<Workspace config={{ palette: paletteConfig }} />);
    const entry = paletteConfig.classifications[0].categories[0].bricks[0];

    // Simulate a drag left in flight: interact's `end` listener never fires once the Workspace
    // is gone, so the hook's effect cleanup must clear the (module-global) store itself.
    act(() => {
      usePaletteDragStore.getState().startDrag(entry);
    });

    unmount();

    expect(usePaletteDragStore.getState().dragged).toBeNull();
  });

  it('selects a brick, clears it from the background, and clears it with Escape', () => {
    const { container } = render(<Workspace config={{ palette: paletteConfig }} />);
    const tower = makeNestingTower('selection');

    act(() => {
      useWorkspaceStore.getState().createTower(tower);
    });

    const canvas = container.querySelector('[data-testid="workspace-canvas"]') as HTMLElement;
    const brick = container.querySelector('[data-id="selection-outer"]') as HTMLElement;

    fireEvent.click(brick);
    expect(useWorkspaceStore.getState().selectedBrickId).toBe('selection-outer');

    fireEvent.click(canvas);
    expect(useWorkspaceStore.getState().selectedBrickId).toBeNull();

    fireEvent.click(brick);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(useWorkspaceStore.getState().selectedBrickId).toBeNull();
  });

  it('clears the selection from the pan layer, not just the canvas beneath it', () => {
    // Regression: the viewport covers the canvas, so on empty background the pointer lands on the
    // viewport and the canvas' own handler never sees the press.
    const { container } = render(<Workspace config={{ palette: paletteConfig }} />);

    act(() => {
      useWorkspaceStore.getState().createTower(makeNestingTower('pan-layer'));
    });

    const brick = container.querySelector('[data-id="pan-layer-outer"]') as HTMLElement;
    fireEvent.click(brick);
    expect(useWorkspaceStore.getState().selectedBrickId).toBe('pan-layer-outer');

    fireEvent.click(queryViewport(container)!);

    expect(useWorkspaceStore.getState().selectedBrickId).toBeNull();
  });

  it('leaves the selection alone for the click trailing a pan', () => {
    // A pan leaves a click on the viewport; it must not put the selected brick back down.
    const { container } = render(<Workspace config={{ palette: paletteConfig }} />);

    act(() => {
      useWorkspaceStore.getState().createTower(makeNestingTower('pan-trailing'));
    });

    fireEvent.click(container.querySelector('[data-id="pan-trailing-outer"]') as HTMLElement);
    expect(useWorkspaceStore.getState().selectedBrickId).toBe('pan-trailing-outer');

    // Stand in for interact.js's `end`, which fires once a real pan finishes.
    const canvas = container.querySelector('[data-testid="workspace-canvas"]') as HTMLElement;
    interact(canvas).fire({ type: 'dragend' });

    fireEvent.click(queryViewport(container)!);

    expect(useWorkspaceStore.getState().selectedBrickId).toBe('pan-trailing-outer');
  });

  it('deletes a selected root and extracts then discards a selected nested brick', () => {
    const { container } = render(<Workspace config={{ palette: paletteConfig }} />);
    const tower = makeNestingTower('keyboard');

    act(() => {
      useWorkspaceStore.getState().createTower(tower);
    });

    const root = container.querySelector('[data-id="keyboard-outer"]') as HTMLElement;
    fireEvent.click(root);
    fireEvent.keyDown(window, { key: 'Delete' });
    expect(useWorkspaceStore.getState().towers).toEqual({});

    const secondTower = makeNestingTower('keyboard-nested');
    act(() => {
      useWorkspaceStore.getState().createTower(secondTower);
    });

    const nested = container.querySelector('[data-id="keyboard-nested-inner"]') as HTMLElement;
    fireEvent.click(nested);
    fireEvent.keyDown(window, { key: 'Backspace' });

    const remaining = useWorkspaceStore.getState().towers['keyboard-nested'];
    expect(remaining).toBeDefined();
    expect((remaining?.root as TowerStatementNode).nestedNext).toBeNull();
    expect(Object.keys(useWorkspaceStore.getState().towers)).toEqual(['keyboard-nested']);
  });

  it('leaves the selection alone while the user types in a brick input', () => {
    const { container } = render(<Workspace config={{ palette: paletteConfig }} />);

    act(() => {
      useWorkspaceStore.getState().createTower(makeTowerWithInput('typing'));
    });

    fireEvent.click(container.querySelector('[data-id="typing-root"]') as HTMLElement);

    const input = container.querySelector('input[type="number"]') as HTMLElement;
    expect(input).not.toBeNull();

    // Backspace is how a number gets corrected, so it must not reach the brick behind the input.
    fireEvent.keyDown(input, { key: 'Backspace' });

    expect(useWorkspaceStore.getState().towers['typing']).toBeDefined();
    expect(useWorkspaceStore.getState().selectedBrickId).toBe('typing-root');
  });

  it('deselects the brick when it is clicked while already selected', () => {
    const { container } = render(<Workspace config={{ palette: paletteConfig }} />);

    act(() => {
      useWorkspaceStore.getState().createTower(makeNestingTower('toggle'));
    });

    const brick = container.querySelector('[data-id="toggle-outer"]') as HTMLElement;

    fireEvent.click(brick);
    expect(useWorkspaceStore.getState().selectedBrickId).toBe('toggle-outer');

    fireEvent.click(brick);
    expect(useWorkspaceStore.getState().selectedBrickId).toBeNull();
  });

  it('leaves the selection alone when a press lands on one of the brick controls', () => {
    const { container } = render(<Workspace config={{ palette: paletteConfig }} />);

    act(() => {
      useWorkspaceStore.getState().createTower(makeTowerWithInput('control'));
    });

    fireEvent.click(container.querySelector('[data-id="control-root"]') as HTMLElement);
    expect(useWorkspaceStore.getState().selectedBrickId).toBe('control-root');

    // The number field belongs to the brick, so a press in it is not a press that puts the brick
    // back down.
    fireEvent.click(container.querySelector('input[type="number"]') as HTMLElement);

    expect(useWorkspaceStore.getState().selectedBrickId).toBe('control-root');
  });

  it('leaves the canvas untouched when a delete key arrives with nothing selected', () => {
    render(<Workspace config={{ palette: paletteConfig }} />);

    act(() => {
      useWorkspaceStore.getState().createTower(makeTower('lonely'));
    });

    fireEvent.keyDown(window, { key: 'Delete' });

    expect(Object.keys(useWorkspaceStore.getState().towers)).toEqual(['lonely']);
  });

  it('drops a selection whose brick is already gone rather than throwing', () => {
    render(<Workspace config={{ palette: paletteConfig }} />);

    act(() => {
      useWorkspaceStore.getState().createTower(makeTower('present'));
      useWorkspaceStore.getState().selectBrick('a-brick-that-no-longer-exists');
    });

    fireEvent.keyDown(window, { key: 'Delete' });

    expect(useWorkspaceStore.getState().selectedBrickId).toBeNull();
    expect(Object.keys(useWorkspaceStore.getState().towers)).toEqual(['present']);
  });

  it('keeps the selected brick for every key that is not Delete or Backspace', () => {
    const { container } = render(<Workspace config={{ palette: paletteConfig }} />);

    act(() => {
      useWorkspaceStore.getState().createTower(makeNestingTower('other-keys'));
    });

    fireEvent.click(container.querySelector('[data-id="other-keys-outer"]') as HTMLElement);
    fireEvent.keyDown(window, { key: 'a' });
    fireEvent.keyDown(window, { key: 'Enter' });

    expect(useWorkspaceStore.getState().towers['other-keys']).toBeDefined();
    expect(useWorkspaceStore.getState().selectedBrickId).toBe('other-keys-outer');
  });

  it('rings the selected brick in its own color and lifts it, leaving the others flat', () => {
    const { container } = render(<Workspace config={{ palette: paletteConfig }} />);

    act(() => {
      useWorkspaceStore.getState().createTower(makeNestingTower('highlight'));
    });

    fireEvent.click(container.querySelector('[data-id="highlight-outer"]') as HTMLElement);

    const selected = highlightLayerOf(container, 'highlight-outer');
    const unselected = highlightLayerOf(container, 'highlight-inner');

    // The mock bricks are #3498db, so the ring is that fill taken down to #16557f.
    expect(selected.style.filter).toContain('#16557f');
    expect(selected.style.transform).toBe('translateY(-3px)');

    expect(unselected.style.filter).toBe('');
    expect(unselected.style.transform).toBe('');
  });

  describe('trash', () => {
    it('renders the trash even on an empty canvas so assistive technology can discover it ahead of time', () => {
      const { container } = render(<Workspace config={{ palette: paletteConfig }} />);

      expect(queryTrash(container)).not.toBeNull();
    });

    it('publishes its bounds on mount and keeps them published regardless of tower count', () => {
      const { container } = render(<Workspace config={{ palette: paletteConfig }} />);

      // jsdom reports a zero rect, so only the shape is asserted — the numbers come from layout.
      expect(useTrashStore.getState().bounds).toEqual({
        x: expect.any(Number),
        y: expect.any(Number),
        w: expect.any(Number),
        h: expect.any(Number),
      });

      act(() => {
        useWorkspaceStore.getState().createTower(makeTower('t1'));
      });
      expect(queryTrash(container)).not.toBeNull();

      act(() => {
        useWorkspaceStore.getState().removeTower('t1');
      });

      expect(queryTrash(container)).not.toBeNull();
      expect(useTrashStore.getState().bounds).not.toBeNull();
    });

    it('drops its published bounds when the Workspace unmounts', () => {
      const { unmount } = render(<Workspace config={{ palette: paletteConfig }} />);

      expect(useTrashStore.getState().bounds).not.toBeNull();

      unmount();

      expect(useTrashStore.getState().bounds).toBeNull();
    });

    it('has an accessible name for assistive technology', () => {
      render(<Workspace config={{ palette: paletteConfig }} />);

      expect(screen.getByRole('img', { name: 'Trash' })).toBeTruthy();
    });

    it('announces the hover state through a live region', () => {
      render(<Workspace config={{ palette: paletteConfig }} />);

      const liveRegion = screen.getByRole('status');
      expect(liveRegion.textContent?.trim()).toBe('');

      act(() => {
        useTrashStore.getState().setHovered(true);
      });

      expect(liveRegion.textContent?.trim()).toBe('Release to delete');

      act(() => {
        useTrashStore.getState().setHovered(false);
      });

      expect(liveRegion.textContent?.trim()).toBe('');
    });

    it('swaps to its destructive styling while the drag store reports a hover', () => {
      const { container } = render(<Workspace config={{ palette: paletteConfig }} />);

      act(() => {
        useWorkspaceStore.getState().createTower(makeTower('t1'));
      });

      const trash = queryTrash(container) as HTMLElement;
      expect(trash.classList.contains('border-border')).toBe(true);
      expect(trash.classList.contains('border-destructive')).toBe(false);

      act(() => {
        useTrashStore.getState().setHovered(true);
      });

      expect(trash.classList.contains('border-destructive')).toBe(true);
      expect(trash.classList.contains('text-destructive')).toBe(true);
      expect(trash.classList.contains('border-border')).toBe(false);

      act(() => {
        useTrashStore.getState().setHovered(false);
      });

      expect(trash.classList.contains('border-border')).toBe(true);
      expect(trash.classList.contains('border-destructive')).toBe(false);
    });

    it('swaps to its destructive styling while acknowledging a deletion', () => {
      const { container } = render(<Workspace config={{ palette: paletteConfig }} />);

      act(() => {
        useWorkspaceStore.getState().createTower(makeTower('t1'));
      });

      const trash = queryTrash(container)!;
      expect(trash.classList.contains('border-border')).toBe(true);

      act(() => {
        useTrashStore.setState({ isAcknowledging: true });
      });

      expect(trash.classList.contains('border-destructive')).toBe(true);
      expect(trash.classList.contains('text-destructive')).toBe(true);
      expect(trash.classList.contains('border-border')).toBe(false);

      act(() => {
        useTrashStore.setState({ isAcknowledging: false });
      });

      expect(trash.classList.contains('border-border')).toBe(true);
      expect(trash.classList.contains('border-destructive')).toBe(false);
    });

    it('stays transparent to pointer events so it never swallows the drag of a brick beneath it', () => {
      const { container } = render(<Workspace config={{ palette: paletteConfig }} />);

      act(() => {
        useWorkspaceStore.getState().createTower(makeTower('t1'));
      });

      expect(queryTrash(container)?.classList.contains('pointer-events-none')).toBe(true);
    });

    it('re-measures and updates bounds in the store when the canvas is resized', () => {
      const resizeCallbacks: (() => void)[] = [];
      class MockResizeObserver {
        constructor(cb: () => void) {
          resizeCallbacks.push(cb);
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      }
      vi.stubGlobal('ResizeObserver', MockResizeObserver);

      const { container } = render(<Workspace config={{ palette: paletteConfig }} />);

      act(() => {
        useWorkspaceStore.getState().createTower(makeTower('t1'));
      });

      const trashEl = queryTrash(container) as HTMLElement;
      expect(trashEl).not.toBeNull();

      vi.spyOn(trashEl, 'getBoundingClientRect').mockReturnValue({
        left: 500,
        top: 600,
        width: 56,
        height: 56,
        right: 556,
        bottom: 656,
        x: 500,
        y: 600,
        toJSON: () => {},
      });

      act(() => {
        resizeCallbacks.forEach((cb) => cb());
      });

      expect(useTrashStore.getState().bounds).toEqual({
        x: 500,
        y: 600,
        w: 56,
        h: 56,
      });
    });
  });

  describe('viewport', () => {
    it('draws the bricks inside the viewport node and keeps the controls outside it', () => {
      const tower = makeNestingTower('t1');

      const { container } = render(<Workspace config={{ palette: paletteConfig }} />);
      act(() => {
        useWorkspaceStore.getState().createTower(tower);
      });

      const viewport = queryViewport(container);
      expect(viewport).not.toBeNull();
      expect(viewport!.querySelector('[data-id="t1-outer"]')).not.toBeNull();

      // Pinned to the canvas, so a pan can never carry them out of reach.
      const zoomIn = container.querySelector('[aria-label="Zoom in"]');
      const trash = queryTrash(container);
      expect(zoomIn).not.toBeNull();
      expect(trash).not.toBeNull();
      expect(viewport!.contains(zoomIn)).toBe(false);
      expect(viewport!.contains(trash)).toBe(false);
    });

    it('draws the snap hint inside the viewport node, so it pans with the bricks', () => {
      // The overlays are placed at brick coordinates. Left outside the viewport node they would
      // stay put while the bricks slid away, and point at nothing.
      const { container } = render(<Workspace config={{ palette: paletteConfig }} />);
      act(() => {
        useConnectionPreviewStore.setState({
          activeTarget: {
            draggedTowerId: 't1',
            targetTowerId: 't2',
            targetBrickId: 'b1',
            type: 'statement',
            distance: 5,
            centroid: { x: 100, y: 150 },
          },
          isValid: true,
        });
      });

      const hint = container.querySelector('[data-testid="snap-hint-overlay"]');
      expect(hint).not.toBeNull();
      expect(queryViewport(container)!.contains(hint)).toBe(true);
    });

    it('draws the action menu in the overlay, outside the brick it is open on', () => {
      // The menu sits beside the other overlays rather than inside the brick, so a press on a
      // wedge lands here and never on the brick's own draggable underneath it.
      const tower = makeTower('t1');
      const brickId = tower.root.model.id;

      const { container } = render(<Workspace config={{ palette: paletteConfig }} />);
      act(() => {
        useWorkspaceStore.getState().createTower(tower);
        useBrickLayoutStore.getState().setMounted({ [brickId]: true });
        useBrickLayoutStore.getState().setCoords(brickId, { x: 40, y: 60 });
        useActionMenuStore.getState().open(brickId);
      });

      const menu = container.querySelector('[data-testid="action-menu"]');
      const brick = container.querySelector(`[data-id="${brickId}"]`);
      expect(menu).not.toBeNull();
      expect(brick).not.toBeNull();
      // In the viewport, so it pans with the brick it is placed against; out of the brick, so the
      // brick needs no `ignoreFrom` for it.
      expect(queryViewport(container)!.contains(menu)).toBe(true);
      expect(brick!.contains(menu)).toBe(false);
    });

    it('moves the viewport node to wherever the store is panned', () => {
      const { container } = render(<Workspace config={{ palette: paletteConfig }} />);
      const viewport = queryViewport(container)!;

      expect(viewport.style.transform).toBe('translate(0px, 0px)');

      act(() => {
        useWorkspaceViewportStore.getState().panBy({ x: 40, y: 10 });
      });

      expect(viewport.style.transform).toBe('translate(40px, 10px)');
    });
  });

  describe('controls', () => {
    // jsdom has no fullscreen API, and the control renders away without one, so the suite has to
    // put a stub in place before the Workspace can be asked about the button at all.
    beforeEach(() => {
      document.documentElement.requestFullscreen = vi
        .fn()
        .mockResolvedValue(
          undefined,
        ) as unknown as typeof document.documentElement.requestFullscreen;
    });

    afterEach(() => {
      Reflect.deleteProperty(document.documentElement, 'requestFullscreen');
    });

    it('mounts the fullscreen toggle pinned to the canvas rather than inside the viewport', () => {
      const { container } = render(<Workspace config={{ palette: paletteConfig }} />);

      const fullscreen = container.querySelector('[aria-label="Enter fullscreen"]');
      const viewport = queryViewport(container);

      expect(fullscreen).not.toBeNull();
      // Same reason the zoom controls and the Trash sit outside it: a pan would otherwise carry
      // the button off screen with the bricks.
      expect(viewport!.contains(fullscreen)).toBe(false);
    });

    it('lays the fullscreen toggle out beside the zoom controls, so the reset has room of its own', () => {
      // The regression this guards: pinned to a coordinate of its own, the fullscreen button sat
      // exactly where the reset mounts once the level leaves the default, and covered it.
      useWorkspaceScaleStore.setState({ level: MAX_SCALE_LEVEL });

      const { container } = render(<Workspace config={{ palette: paletteConfig }} />);

      const controls = queryControls(container);
      expect(controls).not.toBeNull();

      const labels = [...controls!.querySelectorAll('button')].map((button) =>
        button.getAttribute('aria-label'),
      );

      // Every control the row holds is laid out by the row, in the order it reads left to right.
      // The row is anchored on its right edge, so the reset arriving shifts the fullscreen button
      // and leaves the magnifiers where the pointer left them.
      expect(labels).toEqual(['Home', 'Enter fullscreen', 'Reset zoom', 'Zoom out', 'Zoom in']);

      for (const button of controls!.querySelectorAll('button')) {
        expect(button.className).not.toContain('absolute');
      }
    });

    it('leaves the control row to the zoom buttons where the browser has no fullscreen', () => {
      Reflect.deleteProperty(document.documentElement, 'requestFullscreen');

      const { container } = render(<Workspace config={{ palette: paletteConfig }} />);

      const controls = queryControls(container);
      expect(controls!.querySelector('[aria-label="Enter fullscreen"]')).toBeNull();
      expect(controls!.querySelector('[aria-label="Zoom in"]')).not.toBeNull();
    });
  });

  it('zooms in when Ctrl + wheel has a negative deltaY', () => {
    const { container } = render(<Workspace config={{ palette: paletteConfig }} />);
    const canvas = container.querySelector('[data-testid="workspace-canvas"]') as HTMLElement;

    fireEvent.wheel(canvas, { ctrlKey: true, deltaY: -100 });

    expect(useWorkspaceScaleStore.getState().level).toBe(DEFAULT_SCALE_LEVEL + 1);
  });

  it('zooms out when Ctrl + wheel has a positive deltaY', () => {
    const { container } = render(<Workspace config={{ palette: paletteConfig }} />);
    const canvas = container.querySelector('[data-testid="workspace-canvas"]') as HTMLElement;

    fireEvent.wheel(canvas, { ctrlKey: true, deltaY: 100 });

    expect(useWorkspaceScaleStore.getState().level).toBe(DEFAULT_SCALE_LEVEL - 1);
  });

  it('does not zoom when wheel is used without Ctrl', () => {
    const { container } = render(<Workspace config={{ palette: paletteConfig }} />);
    const canvas = container.querySelector('[data-testid="workspace-canvas"]') as HTMLElement;

    fireEvent.wheel(canvas, { ctrlKey: false, deltaY: -100 });

    expect(useWorkspaceScaleStore.getState().level).toBe(DEFAULT_SCALE_LEVEL);
  });

  it('does not zoom when Ctrl + wheel has zero deltaY', () => {
    const { container } = render(<Workspace config={{ palette: paletteConfig }} />);
    const canvas = container.querySelector('[data-testid="workspace-canvas"]') as HTMLElement;

    fireEvent.wheel(canvas, { ctrlKey: true, deltaY: 0 });

    expect(useWorkspaceScaleStore.getState().level).toBe(DEFAULT_SCALE_LEVEL);
  });

  it('prevents the default behavior for Ctrl + wheel', () => {
    const { container } = render(<Workspace config={{ palette: paletteConfig }} />);
    const canvas = container.querySelector('[data-testid="workspace-canvas"]') as HTMLElement;
    const event = new WheelEvent('wheel', {
      ctrlKey: true,
      deltaY: -20,
      cancelable: true,
    });

    fireEvent(canvas, event);

    expect(event.defaultPrevented).toBe(true);
  });

  it('removes the wheel event listener when Workspace unmounts', () => {
    const { container, unmount } = render(<Workspace config={{ palette: paletteConfig }} />);
    const canvas = container.querySelector('[data-testid="workspace-canvas"]') as HTMLElement;
    const removeEventListener = vi.spyOn(canvas, 'removeEventListener');

    unmount();

    expect(removeEventListener).toHaveBeenCalledWith('wheel', expect.any(Function));
  });

  it('clears the pending wheel idle timer when Workspace unmounts', () => {
    vi.useFakeTimers();
    let unmountWorkspace: (() => void) | undefined;

    try {
      const { container, unmount } = render(<Workspace config={{ palette: paletteConfig }} />);
      unmountWorkspace = unmount;
      const canvas = container.querySelector('[data-testid="workspace-canvas"]') as HTMLElement;
      const timerCountBeforeWheel = vi.getTimerCount();

      fireEvent.wheel(canvas, { ctrlKey: true, deltaY: -20 });

      expect(vi.getTimerCount()).toBe(timerCountBeforeWheel + 1);

      unmountWorkspace();
      unmountWorkspace = undefined;

      expect(vi.getTimerCount()).toBe(timerCountBeforeWheel);
    } finally {
      unmountWorkspace?.();
      vi.useRealTimers();
    }
  });

  it('removes the exact wheel event handler registered on the canvas', () => {
    const addEventListener = vi.spyOn(HTMLDivElement.prototype, 'addEventListener');
    const removeEventListener = vi.spyOn(HTMLDivElement.prototype, 'removeEventListener');
    const { container, unmount } = render(<Workspace config={{ palette: paletteConfig }} />);
    const canvas = container.querySelector('[data-testid="workspace-canvas"]') as HTMLElement;
    const wheelListenerCallIndex = addEventListener.mock.calls.findIndex(
      (args, index) => addEventListener.mock.contexts[index] === canvas && args[0] === 'wheel',
    );

    expect(wheelListenerCallIndex).toBeGreaterThanOrEqual(0);

    const wheelHandler = addEventListener.mock.calls[wheelListenerCallIndex][1];
    unmount();

    expect(removeEventListener).toHaveBeenCalledWith('wheel', wheelHandler);
  });

  describe('Ctrl + wheel accumulator', () => {
    it('combines small negative deltas into exactly one zoom-in', () => {
      const zoomIn = vi.spyOn(useWorkspaceScaleStore.getState(), 'zoomIn');
      const { container } = render(<Workspace config={{ palette: paletteConfig }} />);
      const canvas = container.querySelector('[data-testid="workspace-canvas"]') as HTMLElement;

      fireEvent.wheel(canvas, { ctrlKey: true, deltaY: -20 });
      fireEvent.wheel(canvas, { ctrlKey: true, deltaY: -20 });
      expect(zoomIn).toHaveBeenCalledTimes(0);

      fireEvent.wheel(canvas, { ctrlKey: true, deltaY: -20 });
      expect(zoomIn).toHaveBeenCalledTimes(1);

      fireEvent.wheel(canvas, { ctrlKey: true, deltaY: -20 });
      expect(zoomIn).toHaveBeenCalledTimes(1);

      expect(useWorkspaceScaleStore.getState().level).toBe(DEFAULT_SCALE_LEVEL + 1);
    });

    it('combines small positive deltas into exactly one zoom-out', () => {
      const zoomOut = vi.spyOn(useWorkspaceScaleStore.getState(), 'zoomOut');
      const { container } = render(<Workspace config={{ palette: paletteConfig }} />);
      const canvas = container.querySelector('[data-testid="workspace-canvas"]') as HTMLElement;

      fireEvent.wheel(canvas, { ctrlKey: true, deltaY: 20 });
      fireEvent.wheel(canvas, { ctrlKey: true, deltaY: 20 });
      expect(zoomOut).toHaveBeenCalledTimes(0);

      fireEvent.wheel(canvas, { ctrlKey: true, deltaY: 20 });
      expect(zoomOut).toHaveBeenCalledTimes(1);

      fireEvent.wheel(canvas, { ctrlKey: true, deltaY: 20 });
      expect(zoomOut).toHaveBeenCalledTimes(1);

      expect(useWorkspaceScaleStore.getState().level).toBe(DEFAULT_SCALE_LEVEL - 1);
    });

    it('resets the previous accumulated delta when the direction changes', () => {
      const { container } = render(<Workspace config={{ palette: paletteConfig }} />);
      const canvas = container.querySelector('[data-testid="workspace-canvas"]') as HTMLElement;

      fireEvent.wheel(canvas, { ctrlKey: true, deltaY: -30 });
      fireEvent.wheel(canvas, { ctrlKey: true, deltaY: 30 });
      fireEvent.wheel(canvas, { ctrlKey: true, deltaY: 20 });

      expect(useWorkspaceScaleStore.getState().level).toBe(DEFAULT_SCALE_LEVEL - 1);
    });

    it('resets partial accumulation when an ordinary wheel event interrupts it', () => {
      const { container } = render(<Workspace config={{ palette: paletteConfig }} />);
      const canvas = container.querySelector('[data-testid="workspace-canvas"]') as HTMLElement;

      fireEvent.wheel(canvas, { ctrlKey: true, deltaY: -30 });
      fireEvent.wheel(canvas, { ctrlKey: false, deltaY: 20 });
      fireEvent.wheel(canvas, { ctrlKey: true, deltaY: -30 });

      expect(useWorkspaceScaleStore.getState().level).toBe(DEFAULT_SCALE_LEVEL);
    });

    it('normalizes line-mode deltaY before checking the threshold', () => {
      const { container } = render(<Workspace config={{ palette: paletteConfig }} />);
      const canvas = container.querySelector('[data-testid="workspace-canvas"]') as HTMLElement;

      fireEvent.wheel(canvas, {
        ctrlKey: true,
        deltaY: -3,
        deltaMode: WheelEvent.DOM_DELTA_LINE,
      });

      expect(useWorkspaceScaleStore.getState().level).toBe(DEFAULT_SCALE_LEVEL + 1);
    });

    it('normalizes positive line-mode deltaY before checking the threshold', () => {
      const { container } = render(<Workspace config={{ palette: paletteConfig }} />);
      const canvas = container.querySelector('[data-testid="workspace-canvas"]') as HTMLElement;

      fireEvent.wheel(canvas, {
        ctrlKey: true,
        deltaY: 3,
        deltaMode: WheelEvent.DOM_DELTA_LINE,
      });

      expect(useWorkspaceScaleStore.getState().level).toBe(DEFAULT_SCALE_LEVEL - 1);
    });

    it('normalizes page-mode deltaY using the canvas height', () => {
      const { container } = render(<Workspace config={{ palette: paletteConfig }} />);
      const canvas = container.querySelector('[data-testid="workspace-canvas"]') as HTMLElement;
      Object.defineProperty(canvas, 'clientHeight', { configurable: true, value: 100 });

      fireEvent.wheel(canvas, {
        ctrlKey: true,
        deltaY: -1,
        deltaMode: WheelEvent.DOM_DELTA_PAGE,
      });

      expect(useWorkspaceScaleStore.getState().level).toBe(DEFAULT_SCALE_LEVEL + 1);
    });

    it('resets partial accumulation after 150ms of idle time', () => {
      vi.useFakeTimers();
      const { container, unmount } = render(<Workspace config={{ palette: paletteConfig }} />);
      const canvas = container.querySelector('[data-testid="workspace-canvas"]') as HTMLElement;

      try {
        fireEvent.wheel(canvas, { ctrlKey: true, deltaY: -30 });
        act(() => {
          vi.advanceTimersByTime(151);
        });
        fireEvent.wheel(canvas, { ctrlKey: true, deltaY: -30 });

        expect(useWorkspaceScaleStore.getState().level).toBe(DEFAULT_SCALE_LEVEL);
      } finally {
        unmount();
        vi.useRealTimers();
      }
    });
  });

  describe('folded bricks', () => {
    it('renders both bricks of a nesting tower while the cavity is open', () => {
      const tower = makeNestingTower('t1');

      const { container } = render(<Workspace config={{ palette: paletteConfig }} />);
      act(() => {
        useWorkspaceStore.getState().createTower(tower);
      });

      expect(renderedBrickIds(container)).toEqual(expect.arrayContaining(['t1-outer', 't1-inner']));
    });

    it('leaves the brick inside a folded cavity out of the canvas', () => {
      const tower = makeNestingTower('t1', true);

      const { container } = render(<Workspace config={{ palette: paletteConfig }} />);
      act(() => {
        useWorkspaceStore.getState().createTower(tower);
      });

      // The brick is mounted and still in the graph; the fold is the only reason it is not drawn.
      const ids = renderedBrickIds(container);
      expect(ids).toContain('t1-outer');
      expect(ids).not.toContain('t1-inner');
    });

    it('takes the cavity off the canvas and gives it back as the fold is toggled', () => {
      const tower = makeNestingTower('t1');

      const { container } = render(<Workspace config={{ palette: paletteConfig }} />);
      act(() => {
        useWorkspaceStore.getState().createTower(tower);
      });

      act(() => {
        useWorkspaceStore.getState().setNestingFold('t1-outer', true);
      });

      // Re-seating the tower is what the canvas listens to, so the fold reaches the DOM without
      // waiting on the layout pass it also starts.
      expect(renderedBrickIds(container)).not.toContain('t1-inner');

      act(() => {
        useWorkspaceStore.getState().setNestingFold('t1-outer', false);
      });

      expect(renderedBrickIds(container)).toContain('t1-inner');
    });

    it('folds the cavity from the chevron on the brick itself', () => {
      const tower = makeNestingTower('t1');

      const { container } = render(<Workspace config={{ palette: paletteConfig }} />);
      act(() => {
        useWorkspaceStore.getState().createTower(tower);
      });

      act(() => {
        foldToggleOf(container, 't1-outer')!.click();
      });

      expect((tower.root as TowerStatementNode).model.isNestingFolded).toBe(true);
      expect(renderedBrickIds(container)).not.toContain('t1-inner');
    });

    it('leaves the tower where it is when the chevron is pressed', () => {
      const tower = makeNestingTower('t1');
      tower.position = { x: 140, y: 60 };

      const { container } = render(<Workspace config={{ palette: paletteConfig }} />);
      act(() => {
        useWorkspaceStore.getState().createTower(tower);
      });

      act(() => {
        const toggle = foldToggleOf(container, 't1-outer')!;
        // The press, not just the click: interact.js starts a brick drag off a pointerdown, and the
        // toggle is overlaid on the brick, so this is the event the fold has to keep to itself.
        fireEvent.pointerDown(toggle);
        toggle.click();
      });

      expect(useWorkspaceStore.getState().towers['t1'].position).toEqual({ x: 140, y: 60 });
    });

    it('disables the chevron on a nesting brick with nothing in its cavity', () => {
      const outer = makeEmptyStatement('t1-outer', 0, true);
      useBrickLayoutStore.getState().setMounted({ 't1-outer': true });

      const { container } = render(<Workspace config={{ palette: paletteConfig }} />);
      act(() => {
        useWorkspaceStore
          .getState()
          .createTower({ id: 't1', root: outer, position: { x: 0, y: 0 } });
      });

      expect(foldToggleOf(container, 't1-outer')!.disabled).toBe(true);
    });
  });

  describe('canvas accessibility and keyboard navigation', () => {
    it('gives the canvas container tabIndex={0} and a visible focus ring', () => {
      const { container } = render(<Workspace config={{ palette: paletteConfig }} />);
      const canvas = container.querySelector('[role="region"][aria-label="Workspace Canvas"]');

      expect(canvas).not.toBeNull();
      expect(canvas?.getAttribute('tabindex')).toBe('0');
      expect(canvas?.classList.contains('focus-visible:ring-2')).toBe(true);
      expect(canvas?.classList.contains('focus-visible:ring-ring')).toBe(true);
    });

    it('translates the viewport layer when viewport offset updates', () => {
      const { getByTestId } = render(<Workspace config={{ palette: paletteConfig }} />);
      const viewport = getByTestId('workspace-viewport');

      expect(viewport.style.transform).toBe('translate(0px, 0px)');

      act(() => {
        useWorkspaceViewportStore.getState().setOffset({ x: 120, y: 80 });
      });

      expect(viewport.style.transform).toBe('translate(120px, 80px)');
    });

    it('pans the canvas using arrow keys, PageUp/PageDown, and Home/End', () => {
      const { container } = render(<Workspace config={{ palette: paletteConfig }} />);
      const canvas = container.querySelector(
        '[role="region"][aria-label="Workspace Canvas"]',
      ) as HTMLElement;

      fireEvent.keyDown(canvas, { key: 'ArrowDown' });
      expect(useWorkspaceViewportStore.getState().offset).toEqual({ x: 0, y: 50 });

      fireEvent.keyDown(canvas, { key: 'ArrowRight' });
      expect(useWorkspaceViewportStore.getState().offset).toEqual({ x: 50, y: 50 });

      fireEvent.keyDown(canvas, { key: 'PageDown' });
      expect(useWorkspaceViewportStore.getState().offset).toEqual({ x: 50, y: 350 });

      fireEvent.keyDown(canvas, { key: 'Home' });
      expect(useWorkspaceViewportStore.getState().offset).toEqual({ x: 0, y: 0 });
    });

    it('does not pan the canvas when typing inside the palette search box', () => {
      const { container } = render(<Workspace config={{ palette: paletteConfig }} />);
      const searchInput = container.querySelector(
        'input[placeholder="Search bricks"]',
      ) as HTMLElement;

      fireEvent.keyDown(searchInput, { key: 'ArrowDown' });
      fireEvent.keyDown(searchInput, { key: 'PageDown' });
      fireEvent.keyDown(searchInput, { key: 'ArrowRight' });

      expect(useWorkspaceViewportStore.getState().offset).toEqual({ x: 0, y: 0 });
    });

    it('takes focus when focused, rather than only carrying the attribute', () => {
      const { container } = render(<Workspace config={{ palette: paletteConfig }} />);
      const canvas = container.querySelector(
        '[role="region"][aria-label="Workspace Canvas"]',
      ) as HTMLElement;

      canvas.focus();

      expect(document.activeElement).toBe(canvas);
    });

    it('moves the viewport node off a key press, not just off a store write', () => {
      const { container, getByTestId } = render(<Workspace config={{ palette: paletteConfig }} />);
      const canvas = container.querySelector(
        '[role="region"][aria-label="Workspace Canvas"]',
      ) as HTMLElement;

      fireEvent.keyDown(canvas, { key: 'PageDown' });
      fireEvent.keyDown(canvas, { key: 'ArrowRight' });

      expect(getByTestId('workspace-viewport').style.transform).toBe('translate(50px, 300px)');
    });

    it('leaves the selected brick alone while panning, since both handlers sit on the window', () => {
      const { container } = render(<Workspace config={{ palette: paletteConfig }} />);

      act(() => {
        useWorkspaceStore.getState().createTower(makeNestingTower('pan-selection'));
      });

      fireEvent.click(container.querySelector('[data-id="pan-selection-outer"]') as HTMLElement);

      // The delete handler listens on the window too, so a pan and a selection share every press.

      const canvas = container.querySelector(
        '[role="region"][aria-label="Workspace Canvas"]',
      ) as HTMLElement;
      fireEvent.keyDown(canvas, { key: 'ArrowDown' });
      fireEvent.keyDown(canvas, { key: 'End' });

      expect(useWorkspaceStore.getState().towers['pan-selection']).toBeDefined();
      expect(useWorkspaceStore.getState().selectedBrickId).toBe('pan-selection-outer');
    });
  });

  describe('palette collapse', () => {
    /** The palette toggle, whichever way it points; its labels are tested in PaletteControl. */
    function paletteToggle(container: HTMLElement) {
      return container.querySelector<HTMLButtonElement>(
        '[aria-label="Collapse palette"], [aria-label="Expand palette"]',
      )!;
    }

    /** The palette's wrapper, found the way assistive tech does: through the toggle. */
    function paletteOf(container: HTMLElement) {
      return document.getElementById(paletteToggle(container).getAttribute('aria-controls')!)!;
    }

    it('folds the palette to a rail of classification icons and opens it again', () => {
      const { container } = render(<Workspace config={{ palette: paletteConfig }} />);
      const palette = paletteOf(container);

      fireEvent.click(paletteToggle(container));

      expect(palette.className).toContain('w-16');
      expect(palette.querySelector('.palette-brick-slot')).toBeNull();

      fireEvent.click(paletteToggle(container));

      expect(palette.className).toContain('w-80');
      expect(palette.querySelector('.palette-brick-slot')).not.toBeNull();
    });

    it('lets the Trash measure itself again when the canvas resizes after a fold', () => {
      // An observer that can be played back, unlike the setup's stub that never fires.
      const observers: Array<{ callback: () => void; targets: Element[] }> = [];
      vi.stubGlobal(
        'ResizeObserver',
        class {
          targets: Element[] = [];
          constructor(callback: () => void) {
            observers.push({ callback, targets: this.targets });
          }
          observe(target: Element) {
            this.targets.push(target);
          }
          unobserve() {}
          disconnect() {}
        },
      );
      const { container } = render(<Workspace config={{ palette: paletteConfig }} />);
      act(() => {
        useWorkspaceStore.getState().createTower(makeNestingTower('fold'));
      });
      const canvas = container.querySelector('[data-testid="workspace-canvas"]')!;

      fireEvent.click(paletteToggle(container));
      // The canvas is wider now, so the Trash pinned to its corner sits somewhere new.
      queryTrash(container)!.getBoundingClientRect = () =>
        ({ left: 1200, top: 700, width: 56, height: 56 }) as DOMRect;
      act(() => {
        observers
          .filter((observer) => observer.targets.includes(canvas))
          .forEach((observer) => observer.callback());
      });

      expect(useTrashStore.getState().bounds).toEqual({ x: 1200, y: 700, w: 56, h: 56 });
    });
  });
});
