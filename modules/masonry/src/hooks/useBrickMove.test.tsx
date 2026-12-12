// Tests for `useBrickMove`'s interact.js wiring: the `enabled` option that tracks
// `!areBricksHidden`, and the drag-end stamping that suppresses the trailing click.
// The file is .tsx so it runs in the dom project — importing the hook pulls in
// interact.js, which expects a window at module scope.

import { act, cleanup, render, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useRef } from 'react';

import { SnapHintOverlay } from '@/components/Workspace/SnapHintOverlay';
import { makeEmptyExpression, makeEmptyStatement, makeEmptyValue } from '@/mocks/tower';
import { useBrickLayoutStore } from '@/stores/brick';
import { useConnectionPreviewStore } from '@/stores/connection-preview';
import { useTrashStore } from '@/stores/trash';
import { useWorkspaceViewportStore } from '@/stores/viewport';
import { useWorkspaceStore } from '@/stores/workspace';
import { joinArg } from '@/utils/argument-connect';
import { AUTO_PAN_MAX_STEP, DRAG_CLICK_SUPPRESSION_MS } from '@/utils/constants';
import { joinStatement } from '@/utils/statement-connect';
import { traverseTopDown } from '@/utils/tower-traversal';

import { useBrickMove } from './useBrickMove';

const { interactableMock, interactMock } = vi.hoisted(() => {
  const interactableMock = {
    draggable: vi.fn(),
    unset: vi.fn(),
  };
  // interact.js's `draggable(...)` call returns the same chainable Interactable instance.
  interactableMock.draggable.mockReturnValue(interactableMock);
  const interactMock = vi.fn(() => interactableMock);
  return { interactableMock, interactMock };
});

vi.mock('interactjs', () => ({ default: interactMock }));

/** Options object from the most recent `interact(el).draggable(...)` call. */
function lastDraggableOptions() {
  const calls = interactableMock.draggable.mock.calls;
  return calls[calls.length - 1][0] as { enabled: boolean };
}

/** Listeners object from the most recent `interact(el).draggable(...)` call. */
function dragListeners() {
  const calls = interactableMock.draggable.mock.calls;
  return (calls[calls.length - 1][0] as { listeners: Record<string, (event: unknown) => void> })
    .listeners;
}

/** Mounts `useBrickMove` on a plain div, the same way `TowerBrickView` does. */
function MoveHarness({ id }: { id: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useBrickMove(id, ref);
  return <div ref={ref} />;
}

/** Mounts the hook over a brick element, the way `TowerBrick` does. */
function mountClickBrickMove(id: string) {
  const el = document.createElement('div');
  document.body.append(el);

  return renderHook(() => useBrickMove(id, { current: el }));
}

/** A one-brick tower for `findNodeAndTower` to resolve the dragged brick against. */
function seedTower(id: string) {
  act(() => {
    useWorkspaceStore.getState().createTower({
      id: 'tower-1',
      root: makeEmptyStatement(id, 0),
      position: { x: 0, y: 0 },
    });
  });
}

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  vi.clearAllMocks();
  act(() => {
    useWorkspaceStore.setState({
      areBricksHidden: false,
      towers: {},
    });
  });
  useBrickLayoutStore.setState({ coords: {}, mounted: {}, positioned: {} });
  useTrashStore.setState({ bounds: null, isHovered: false });
});

describe('useBrickMove visibility', () => {
  it('leaves dragging enabled while bricks are visible', () => {
    render(<MoveHarness id="brick-1" />);

    expect(lastDraggableOptions().enabled).toBe(true);
  });

  it('disables dragging up front when bricks start out hidden', () => {
    act(() => {
      useWorkspaceStore.getState().setBricksHidden(true);
    });

    render(<MoveHarness id="brick-2" />);

    expect(lastDraggableOptions().enabled).toBe(false);
  });

  it('disables dragging when bricks are hidden mid-session, and re-enables it once shown again', () => {
    render(<MoveHarness id="brick-3" />);
    expect(lastDraggableOptions().enabled).toBe(true);

    act(() => {
      useWorkspaceStore.getState().setBricksHidden(true);
    });
    expect(lastDraggableOptions().enabled).toBe(false);

    act(() => {
      useWorkspaceStore.getState().setBricksHidden(false);
    });
    expect(lastDraggableOptions().enabled).toBe(true);
  });
});

// -------------------------------------------------------------------------------------------------

// The drag tests skip the pointer choreography too: they take the listeners out of the options the
// hook hands to `draggable` and call them by hand, the way `useCanvasPan`'s tests do.

const TOWER_ID = 'tower-1';
const BRICK_ID = 'brick-1';

/** The canvas the drag runs over, wide enough that the left and right bands don't overlap. */
const CANVAS_RECT = { left: 300, top: 100, width: 800, height: 600 };
const LEFT_EDGE = CANVAS_RECT.left;
const MIDDLE = CANVAS_RECT.left + CANVAS_RECT.width / 2;
const RIGHT_EDGE = CANVAS_RECT.left + CANVAS_RECT.width;

/** The listeners from the most recent `interact(el).draggable(...)` call. */
function listeners() {
  const calls = interactableMock.draggable.mock.calls;
  return (
    calls[calls.length - 1][0] as {
      listeners: {
        start: (event: unknown) => void;
        move: (event: { dx: number; dy: number; clientX: number; clientY: number }) => void;
        end: (event: { clientX: number; clientY: number }) => void;
      };
    }
  ).listeners;
}

/** A pointer at `clientX`, halfway down the canvas. */
function pointerAt(clientX: number) {
  return { dx: 0, dy: 0, clientX, clientY: CANVAS_RECT.top + CANVAS_RECT.height / 2 };
}

// jsdom doesn't run animation frames, so the loop is stepped by hand.
const frames = new Map<number, FrameRequestCallback>();
let nextFrameId = 1;

/** Runs up to `count` queued frames, including any a frame queues for the next one. */
function runFrames(count: number) {
  for (let i = 0; i < count; i++) {
    const next = [...frames.entries()][0];
    if (!next) return;
    frames.delete(next[0]);
    next[1](i);
  }
}

/** Mounts the hook on a brick and starts a drag. */
function mountBrickMove({ withCanvas = true } = {}) {
  const brick = document.createElement('div');
  const canvas = document.createElement('div');
  canvas.getBoundingClientRect = () => CANVAS_RECT as DOMRect;

  const hook = renderHook(() =>
    useBrickMove(BRICK_ID, { current: brick }, withCanvas ? { current: canvas } : undefined),
  );

  listeners().start({});

  return hook;
}

/** The viewport offset from the store. */
function offset() {
  return useWorkspaceViewportStore.getState().offset;
}

/** The dragged tower's position from the store. */
function towerPosition() {
  return useWorkspaceStore.getState().towers[TOWER_ID].position;
}

describe('useBrickMove drag', () => {
  beforeEach(() => {
    frames.clear();
    nextFrameId = 1;
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      frames.set(nextFrameId, cb);
      return nextFrameId++;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));

    useWorkspaceStore.setState({
      towers: {
        [TOWER_ID]: {
          id: TOWER_ID,
          root: makeEmptyStatement(BRICK_ID, 0),
          position: { x: 400, y: 300 },
        },
      },
    });
  });

  afterEach(() => {
    // Unmounted before the stubs go, since unmounting can cancel a pending frame.
    cleanup();
    vi.unstubAllGlobals();
    useWorkspaceViewportStore.setState({ offset: { x: 0, y: 0 } });
    useWorkspaceStore.setState({ towers: {} });
    useTrashStore.setState({ bounds: null, isHovered: false });
    useConnectionPreviewStore.getState().clearPreviewTarget();
  });

  it('moves the dragged tower by the pointer delta', () => {
    mountBrickMove();

    listeners().move({ dx: 10, dy: 5, clientX: 0, clientY: 0 });
    listeners().move({ dx: 10, dy: 5, clientX: 0, clientY: 0 });

    expect(towerPosition()).toEqual({ x: 420, y: 310 });
  });

  it('highlights the Trash while the pointer is over it and clears it on drop', () => {
    useTrashStore.getState().setBounds({ x: 0, y: 0, w: 50, h: 50 });
    mountBrickMove();

    listeners().move({ dx: 0, dy: 0, clientX: 25, clientY: 25 });
    expect(useTrashStore.getState().isHovered).toBe(true);

    listeners().end({ clientX: 100, clientY: 100 });
    expect(useTrashStore.getState().isHovered).toBe(false);
  });

  describe('auto-pan', () => {
    it('does not start panning in the middle of the canvas', () => {
      mountBrickMove();

      listeners().move(pointerAt(MIDDLE));

      expect(frames.size).toBe(0);
    });

    it('pans every frame while the pointer is held at an edge', () => {
      mountBrickMove();

      listeners().move(pointerAt(LEFT_EDGE));
      runFrames(3);

      expect(offset().x).toBe(AUTO_PAN_MAX_STEP * 3);
    });

    it('moves the dragged tower back so the brick stays under the pointer', () => {
      mountBrickMove();
      const before = towerPosition().x;

      listeners().move(pointerAt(LEFT_EDGE));
      runFrames(2);

      // The brick is drawn at offset + tower position, so that sum should not change.
      expect(towerPosition().x).toBe(before - AUTO_PAN_MAX_STEP * 2);
      expect(offset().x + towerPosition().x).toBe(before);
    });

    it('stops panning once the pointer leaves the band', () => {
      mountBrickMove();

      listeners().move(pointerAt(LEFT_EDGE));
      runFrames(1);
      listeners().move(pointerAt(MIDDLE));
      runFrames(3);

      expect(offset().x).toBe(AUTO_PAN_MAX_STEP);
    });

    it('stops panning when the drag ends', () => {
      mountBrickMove();

      listeners().move(pointerAt(LEFT_EDGE));
      runFrames(1);
      listeners().end(pointerAt(LEFT_EDGE));

      expect(frames.size).toBe(0);
    });

    it('stops panning when it unmounts mid-drag', () => {
      const { unmount } = mountBrickMove();

      listeners().move(pointerAt(LEFT_EDGE));
      runFrames(1);
      unmount();

      expect(frames.size).toBe(0);
    });

    it('restarts panning on the next move after the effect re-runs mid-drag', () => {
      const { rerender } = mountBrickMove();

      listeners().move(pointerAt(LEFT_EDGE));
      runFrames(1);
      // New ref objects re-run the effect, the way a brick that remounts mid-drag does.
      rerender();
      expect(frames.size).toBe(0);

      listeners().move(pointerAt(LEFT_EDGE));
      runFrames(1);

      expect(offset().x).toBe(AUTO_PAN_MAX_STEP * 2);
    });

    it('never pans without a canvas', () => {
      // `Tower` renders bricks without a canvas around them.
      mountBrickMove({ withCanvas: false });

      listeners().move(pointerAt(LEFT_EDGE));
      runFrames(3);

      expect(offset()).toEqual({ x: 0, y: 0 });
    });

    it('does not pan past the origin at the right edge', () => {
      // The viewport store clamps the offset at the origin, so only the left and top edges pan
      // from the start.
      mountBrickMove();

      listeners().move(pointerAt(RIGHT_EDGE));
      runFrames(3);

      expect(offset()).toEqual({ x: 0, y: 0 });
      expect(frames.size).toBe(0);
    });

    it('refreshes the snap preview on each pan step', () => {
      mountBrickMove();

      listeners().move(pointerAt(LEFT_EDGE));
      // A preview left over from before the step, which the step has to replace.
      useConnectionPreviewStore.getState().setPreviewTarget(
        {
          draggedTowerId: TOWER_ID,
          targetTowerId: 'tower-2',
          targetBrickId: 'brick-2',
          type: 'statement',
          distance: 10,
          centroid: { x: 0, y: 0 },
        },
        true,
        { x: 0, y: 0 },
      );
      runFrames(1);

      expect(useConnectionPreviewStore.getState().activeTarget).toBeNull();
    });

    it('does not pan while the pointer is over the Trash', () => {
      // The Trash sits inside the right band, the way it does in the corner of the canvas.
      useTrashStore
        .getState()
        .setBounds({ x: RIGHT_EDGE - 60, y: CANVAS_RECT.top, w: 60, h: CANVAS_RECT.height });
      mountBrickMove();

      listeners().move(pointerAt(RIGHT_EDGE - 30));

      expect(frames.size).toBe(0);
    });
  });
});

describe('useBrickMove drag-to-click suppression', () => {
  // interact.js only starts a drag once the pointer has moved, so `start`/`end` here stand in for a
  // real drag. Only Date is faked so the suppression window can be stepped through deterministically.
  const T0 = new Date('2026-01-01T00:00:00Z').getTime();

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(T0);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** Drives a moved drag through the listeners the hook registered. */
  function dragBrick() {
    const { start, move, end } = dragListeners();
    act(() => {
      start({});
      move({ dx: 8, dy: 4, clientX: 100, clientY: 100 });
      end({ clientX: 100, clientY: 100 });
    });
  }

  it('reports suppression right after a moved drag ends', () => {
    seedTower('b0');
    const { result } = mountClickBrickMove('b0');

    dragBrick();

    expect(result.current()).toBe(true);
  });

  it('still reports suppression one tick inside the window', () => {
    seedTower('b0');
    const { result } = mountClickBrickMove('b0');

    dragBrick();
    vi.setSystemTime(T0 + DRAG_CLICK_SUPPRESSION_MS - 1);

    expect(result.current()).toBe(true);
  });

  it('stops reporting suppression once the window has elapsed', () => {
    seedTower('b0');
    const { result } = mountClickBrickMove('b0');

    dragBrick();
    vi.setSystemTime(T0 + DRAG_CLICK_SUPPRESSION_MS);

    expect(result.current()).toBe(false);
  });

  it('reports no suppression before the brick has ever been dragged', () => {
    seedTower('b0');
    const { result } = mountClickBrickMove('b0');

    expect(result.current()).toBe(false);
  });

  it('records the drag end even when the drop itself was not tracked', () => {
    // `findNodeAndTower` resolves nothing for this id, so `end` takes its early return; the
    // timestamp must still be stamped so the trailing click is swallowed.
    const { result } = mountClickBrickMove('absent');

    dragBrick();

    expect(result.current()).toBe(true);
  });
});

describe('useBrickMove occupied socket feedback', () => {
  const CANVAS_RECT = { left: 0, top: 0, right: 1200, bottom: 900, width: 1200, height: 900 };

  function mountDraggedTower(brickId: string) {
    const brick = document.createElement('div');
    const canvas = document.createElement('div');
    canvas.getBoundingClientRect = () => CANVAS_RECT as DOMRect;
    document.body.append(brick, canvas);

    const hook = renderHook(() => useBrickMove(brickId, { current: brick }, { current: canvas }));
    return { brick, canvas, hook };
  }

  function syncWorkspaceTowers() {
    const store = useWorkspaceStore.getState();
    const coords: Record<string, { x: number; y: number }> = {};
    for (const [towerId, tower] of Object.entries(store.towers)) {
      tower.root.model.computeOutline();
      traverseTopDown(tower.root, tower.position);
      coords[tower.root.model.id] = tower.position;
      store.syncStatementConnectors(towerId, tower.root);
      store.syncArgumentConnectors(towerId, tower.root);
    }
    useBrickLayoutStore.setState({ coords });
  }

  beforeEach(() => {
    interactableMock.draggable.mockClear();
    interactableMock.unset.mockClear();
    interactMock.mockClear();
  });

  afterEach(() => {
    cleanup();
    useWorkspaceStore.setState({
      towers: {},
      statementConnectors: {},
      argumentConnectors: {},
    });
    useBrickLayoutStore.setState({ mounted: {}, coords: {} });
    useTrashStore.setState({ isHovered: false, bounds: null });
    useWorkspaceViewportStore.setState({ offset: { x: 0, y: 0 } });
    useConnectionPreviewStore.setState({
      activeTarget: null,
      isValid: false,
      snapPosition: null,
      disconnectShadow: null,
    });
    document.body.innerHTML = '';
  });

  it('shows red hint on an occupied argument slot, refuses the join on release, and clears preview', () => {
    const host = makeEmptyExpression('host', 1);
    const existing = makeEmptyValue('existing');
    joinArg({ parent: host, child: existing, slotIndex: 0 });
    const dragged = makeEmptyValue('dragged');

    useWorkspaceStore.setState({
      towers: {
        'host-tower': { id: 'host-tower', root: host, position: { x: 500, y: 500 } },
        'dragged-tower': { id: 'dragged-tower', root: dragged, position: { x: 100, y: 100 } },
      },
    });
    syncWorkspaceTowers();

    const { hook } = mountDraggedTower('dragged');
    const input = host.model.getConnectorCoords().inputs[0]!;
    const output = dragged.model.getConnectorCoords().output!;
    const targetX = 500 + input.x - output.x;
    const targetY = 500 + input.y - output.y;

    act(() => {
      dragListeners().start({});
      dragListeners().move({
        dx: targetX - 100,
        dy: targetY - 100,
        clientX: targetX,
        clientY: targetY,
      });
    });

    const preview = useConnectionPreviewStore.getState();
    expect(preview.activeTarget).not.toBeNull();
    expect(preview.activeTarget?.targetBrickId).toBe('host');
    expect(preview.isValid).toBe(false);
    expect(preview.snapPosition).toBeNull();

    const { getByTestId } = render(<SnapHintOverlay />);
    expect(getByTestId('snap-hint-overlay').style.backgroundColor).toBe('rgba(239, 68, 68, 0.4)');

    act(() => {
      dragListeners().end({ clientX: targetX, clientY: targetY });
    });

    expect(host.args[0]).toBe(existing);
    expect(Object.keys(useWorkspaceStore.getState().towers)).toEqual(
      expect.arrayContaining(['host-tower', 'dragged-tower']),
    );
    expect(useConnectionPreviewStore.getState().activeTarget).toBeNull();

    hook.unmount();
  });

  it('moves the red hint when dragging between two occupied slots on the same brick', () => {
    const host = makeEmptyExpression('host', 2);
    const existing0 = makeEmptyValue('existing0');
    const existing1 = makeEmptyValue('existing1');
    joinArg({ parent: host, child: existing0, slotIndex: 0 });
    joinArg({ parent: host, child: existing1, slotIndex: 1 });
    const dragged = makeEmptyValue('dragged');

    useWorkspaceStore.setState({
      towers: {
        'host-tower': { id: 'host-tower', root: host, position: { x: 500, y: 500 } },
        'dragged-tower': { id: 'dragged-tower', root: dragged, position: { x: 100, y: 100 } },
      },
    });
    syncWorkspaceTowers();

    const { hook } = mountDraggedTower('dragged');
    const inputs = host.model.getConnectorCoords().inputs;
    const slot0 = inputs[0]!;
    const slot1 = inputs[1]!;
    const output = dragged.model.getConnectorCoords().output!;

    const pos0 = { x: 500 + slot0.x - output.x, y: 500 + slot0.y - output.y };
    const pos1 = { x: 500 + slot1.x - output.x, y: 500 + slot1.y - output.y };

    act(() => {
      dragListeners().start({});
      dragListeners().move({
        dx: pos0.x - 100,
        dy: pos0.y - 100,
        clientX: pos0.x,
        clientY: pos0.y,
      });
    });

    const firstCentroid = useConnectionPreviewStore.getState().activeTarget?.centroid;
    expect(firstCentroid).toEqual({ x: 500 + slot0.x, y: 500 + slot0.y });

    act(() => {
      dragListeners().move({
        dx: pos1.x - pos0.x,
        dy: pos1.y - pos0.y,
        clientX: pos1.x,
        clientY: pos1.y,
      });
    });

    const secondState = useConnectionPreviewStore.getState();
    expect(secondState.isValid).toBe(false);
    expect(secondState.activeTarget?.centroid).toEqual({ x: 500 + slot1.x, y: 500 + slot1.y });

    act(() => {
      dragListeners().end({ clientX: pos1.x, clientY: pos1.y });
    });
    hook.unmount();
  });

  it('keeps seam insertion into an occupied next socket valid and joins on release', () => {
    const host = makeEmptyStatement('host', 0);
    const existing = makeEmptyStatement('existing', 0);
    joinStatement({ parent: host, child: existing, socket: 'next' });
    const dragged = makeEmptyStatement('dragged', 0);

    useWorkspaceStore.setState({
      towers: {
        'host-tower': { id: 'host-tower', root: host, position: { x: 500, y: 500 } },
        'dragged-tower': { id: 'dragged-tower', root: dragged, position: { x: 100, y: 100 } },
      },
    });
    syncWorkspaceTowers();

    const { hook } = mountDraggedTower('dragged');
    const next = host.model.getConnectorCoords().next!;
    const prev = dragged.model.getConnectorCoords().prev!;
    const targetX = 500 + next.x - prev.x;
    const targetY = 500 + next.y - prev.y;

    act(() => {
      dragListeners().start({});
      dragListeners().move({
        dx: targetX - 100,
        dy: targetY - 100,
        clientX: targetX,
        clientY: targetY,
      });
    });

    expect(useConnectionPreviewStore.getState().isValid).toBe(true);

    act(() => {
      dragListeners().end({ clientX: targetX, clientY: targetY });
    });

    expect(host.next).toBe(dragged);
    expect(dragged.next).toBe(existing);
    expect(useWorkspaceStore.getState().towers['dragged-tower']).toBeUndefined();
    expect(useConnectionPreviewStore.getState().activeTarget).toBeNull();

    hook.unmount();
  });
});
