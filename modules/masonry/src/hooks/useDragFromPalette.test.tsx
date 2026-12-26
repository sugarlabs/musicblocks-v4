// Tests for the palette-drag hook. Real pointer-event choreography (interact.js
// pointerdown/move/up) is not reproducible reliably under jsdom, so the coordinate maths is
// unit-tested directly and the drop path is driven through a mocked draggable's own listeners,
// the way `useCanvasPan`'s tests do. The file is .tsx so it runs in the dom project — importing
// the hook pulls in interact.js, which expects a window at module scope.

import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Point } from '@/@types/common.types';
import type { PaletteBrickConfig } from '@/@types/palette.types';

import { useConnectionPreviewStore } from '@/stores/connection-preview';
import { useWorkspaceScaleStore } from '@/stores/scale';
import { useWorkspaceViewportStore } from '@/stores/viewport';
import { useWorkspaceStore } from '@/stores/workspace';

import {
  clampDropPoint,
  clientToLocalPoint,
  dropBrickSize,
  PALETTE_DRAG_SOURCE_SELECTOR,
  useDragFromPalette,
} from './useDragFromPalette';

// -------------------------------------------------------------------------------------------------

const { draggable } = vi.hoisted(() => ({ draggable: vi.fn() }));

vi.mock('interactjs', () => ({
  default: vi.fn(() => ({
    draggable: (options: unknown) => {
      draggable(options);
      return { unset: vi.fn() };
    },
  })),
}));

/** Canvas sits right of the palette, so its left edge is the boundary a drop must clear. */
const CANVAS_RECT = { left: 300, top: 50, right: 1000, bottom: 700 };
const SLOT_RECT = { left: 10, top: 10, right: 90, bottom: 50 };

const NOTE: PaletteBrickConfig = {
  id: 'r1',
  name: 'Note',
  description: 'play a note',
  brick: {
    kind: 'statement',
    widget: { type: 'label', text: 'Note' },
    colorsDefault: { background: '#123456', foreground: '#ffffff', border: '#00000033' },
    tooltipText: 'Note',
    hasConnectionPrev: true,
    hasConnectionNext: true,
  },
};

/** jsdom reports every rect as zero, so the few the hook measures are stubbed. */
function stubRect(el: HTMLElement, rect: typeof CANVAS_RECT) {
  el.getBoundingClientRect = () =>
    ({
      ...rect,
      width: rect.right - rect.left,
      height: rect.bottom - rect.top,
      x: rect.left,
      y: rect.top,
      toJSON: () => ({}),
    }) as DOMRect;
}

function dragListeners() {
  return (draggable.mock.calls[0][0] as { listeners: Record<string, (event: unknown) => void> })
    .listeners;
}

/** Mounts the hook over a palette slot and a canvas, the way `Workspace` does. */
function mountPaletteDrag(
  options: {
    /** Brick size at the default level, shared by the ghost and the palette. */
    brickSize?: { width: number; height: number } | null;
    /** The ghost's own measurement, for a ghost already drawn at the workspace scale. */
    ghostSize?: { width: number; height: number };
  } = {},
) {
  const root = document.createElement('div');
  const canvas = document.createElement('div');
  const ghost = document.createElement('div');
  const slot = document.createElement('div');
  slot.setAttribute('data-brick-id', NOTE.id);
  // `BrickSlot` carries the class the delegated drag selector matches.
  slot.classList.add(PALETTE_DRAG_SOURCE_SELECTOR.slice(1));

  // The palette draws the same brick at its own scale, which is the reference the hook compares
  // the ghost against; the slot holds it the way `BrickSlot` does.
  const paletteBrick = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  slot.append(paletteBrick);
  root.append(canvas, ghost, slot);
  document.body.append(root);

  stubRect(root, { left: 0, top: 0, right: 1000, bottom: 700 });
  stubRect(canvas, CANVAS_RECT);
  stubRect(slot, SLOT_RECT);

  const brickSize = options.brickSize ?? { width: 200, height: 150 };
  stubRect(paletteBrick as unknown as HTMLElement, {
    left: 0,
    top: 0,
    right: brickSize.width,
    bottom: brickSize.height,
  });

  // The ghost has no layout under jsdom, so it is stubbed with a brick size by default; a test
  // that wants the size-unknown fallback passes `brickSize: null`.
  if (options.brickSize !== null) {
    const ghostSize = options.ghostSize ?? brickSize;
    stubRect(ghost, {
      left: 0,
      top: 0,
      right: ghostSize.width,
      bottom: ghostSize.height,
    });
  }

  renderHook(() =>
    useDragFromPalette({
      rootRef: { current: root },
      canvasRef: { current: canvas },
      ghostRef: { current: ghost },
      bricksById: { [NOTE.id]: NOTE },
    }),
  );

  return { slot, canvas, ghost };
}

/** Grabs the slot `grabOffset` px in from its top-left and releases at client point `release`. */
function dragSlotTo(slot: HTMLElement, grabOffset: Point, release: Point) {
  const { start, end } = dragListeners();

  start({
    target: slot,
    clientX0: SLOT_RECT.left + grabOffset.x,
    clientY0: SLOT_RECT.top + grabOffset.y,
  });
  // The palette slot is the drop target too, the way interact.js reports the source element, so
  // the hook can measure the palette brick it compares the ghost against.
  end({ target: slot, clientX: release.x, clientY: release.y });
}

/**
 * The browser's own `pointerdown` on the slot. interact.js drag events carry no pointer id, so
 * this is where the hook learns which pointer is dragging.
 */
function pressSlot(slot: HTMLElement, pointerId: number) {
  const event = new Event('pointerdown', { bubbles: true });
  Object.defineProperty(event, 'pointerId', { value: pointerId });
  slot.dispatchEvent(event);
}

/** Dispatches the browser's own cancellation for `pointerId`, as it arrives before interact's end. */
function cancelPointer(pointerId?: number) {
  const event = new Event('pointercancel');
  if (pointerId !== undefined) Object.defineProperty(event, 'pointerId', { value: pointerId });
  window.dispatchEvent(event);
}

function droppedTowers() {
  return Object.values(useWorkspaceStore.getState().towers);
}

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  draggable.mockClear();
  useWorkspaceStore.setState({ towers: {} });
  useWorkspaceViewportStore.setState({ offset: { x: 0, y: 0 } });
  useWorkspaceScaleStore.getState().reset();
  useConnectionPreviewStore.setState({ activeTarget: null, isValid: false, snapPosition: null });
});

// -------------------------------------------------------------------------------------------------

describe('clientToLocalPoint', () => {
  it('converts a client point to coordinates local to the given origin', () => {
    const local = clientToLocalPoint({ x: 500, y: 300 }, { x: 320, y: 40 }, { x: 0, y: 0 });

    expect(local).toEqual({ x: 180, y: 260 });
  });

  it('subtracts the grab offset so the result is the dragged element top-left, not the pointer', () => {
    const local = clientToLocalPoint({ x: 500, y: 300 }, { x: 320, y: 40 }, { x: 12, y: 7 });

    expect(local).toEqual({ x: 168, y: 253 });
  });

  it('yields (0, 0) when the pointer grabs an element sitting exactly at the origin', () => {
    // Pointer at (330, 50), element top-left at (320, 40) → grab offset (10, 10).
    const local = clientToLocalPoint({ x: 330, y: 50 }, { x: 320, y: 40 }, { x: 10, y: 10 });

    expect(local).toEqual({ x: 0, y: 0 });
  });

  it('produces negative coordinates for points up-left of the origin', () => {
    const local = clientToLocalPoint({ x: 10, y: 20 }, { x: 320, y: 40 }, { x: 5, y: 5 });

    expect(local).toEqual({ x: -315, y: -25 });
  });

  it('takes the viewport offset back out, so a drop on a panned canvas lands unpanned', () => {
    // The content is panned 100 right and 40 down, so the pointer at canvas-local (180, 260) is
    // over the unpanned point (80, 220).
    const local = clientToLocalPoint(
      { x: 500, y: 300 },
      { x: 320, y: 40 },
      { x: 0, y: 0 },
      { x: 100, y: 40 },
    );

    expect(local).toEqual({ x: 80, y: 220 });
  });

  it('assumes an unpanned viewport when no offset is given', () => {
    const withoutOffset = clientToLocalPoint(
      { x: 500, y: 300 },
      { x: 320, y: 40 },
      { x: 12, y: 7 },
    );
    const zeroOffset = clientToLocalPoint(
      { x: 500, y: 300 },
      { x: 320, y: 40 },
      { x: 12, y: 7 },
      { x: 0, y: 0 },
    );

    expect(withoutOffset).toEqual({ x: 168, y: 253 });
    expect(zeroOffset).toEqual(withoutOffset);
  });
});

// -------------------------------------------------------------------------------------------------

describe('clampDropPoint', () => {
  const RECT = { left: 300, top: 50, right: 1000, bottom: 700 };

  it('leaves a drop that already sits inside the canvas alone', () => {
    expect(clampDropPoint({ x: 500, y: 300 }, { x: 10, y: 5 }, RECT)).toEqual({ x: 500, y: 300 });
  });

  it('pulls a drop over the palette back to the canvas left edge', () => {
    // Grabbed 40px in, so the corner sits at 260 — 40px over the palette, whose edge is at 300.
    expect(clampDropPoint({ x: 300, y: 300 }, { x: 40, y: 0 }, RECT)).toEqual({ x: 340, y: 300 });
  });

  it('pulls a drop past the right and bottom edges back inside', () => {
    expect(clampDropPoint({ x: 1200, y: 900 }, { x: 0, y: 0 }, RECT)).toEqual({ x: 1000, y: 700 });
  });

  it('keeps the grab offset when the corner is clamped', () => {
    // The corner lands on the bottom-left corner of the canvas, so the pointer keeps its grab.
    expect(clampDropPoint({ x: 100, y: 1000 }, { x: 20, y: 15 }, RECT)).toEqual({ x: 320, y: 715 });
  });

  it('keeps the whole brick inside when it is dropped past the right and bottom edges', () => {
    // The brick is 200x150, so the far corner can only reach 800, 550 and the brick still fits.
    expect(
      clampDropPoint({ x: 1200, y: 900 }, { x: 0, y: 0 }, RECT, { width: 200, height: 150 }),
    ).toEqual({ x: 800, y: 550 });
  });

  it('keeps a strip of an oversized brick on the canvas when it is dropped past the far edge', () => {
    // 800x700 against a 700x650 canvas: no placement fits, so the corner stops 40px short of the
    // far edge, which leaves a strip of the brick on the canvas instead of all of it outside.
    expect(
      clampDropPoint({ x: 1200, y: 900 }, { x: 0, y: 0 }, RECT, { width: 800, height: 700 }),
    ).toEqual({ x: 960, y: 660 });
  });

  it('fills the canvas from the corner when the brick fits it exactly', () => {
    // Exactly 700x650: the whole brick still fits, so it is not the oversized fallback.
    expect(
      clampDropPoint({ x: 1200, y: 900 }, { x: 0, y: 0 }, RECT, { width: 700, height: 650 }),
    ).toEqual({ x: 300, y: 50 });
  });
});

// -------------------------------------------------------------------------------------------------

describe('dropBrickSize', () => {
  const GHOST = { width: 200, height: 150 };
  const PALETTE = { width: 200 };

  it('scales a ghost still drawn at the palette scale up to the workspace level', () => {
    expect(dropBrickSize(GHOST, PALETTE, 1)).toEqual({ width: 150, height: 112.5 });
  });

  it('leaves a ghost already drawn at the workspace scale alone, so nothing is scaled twice', () => {
    // #1069 draws the ghost at the workspace level: its measurement is the size that lands.
    const measured = { width: 150, height: 112.5 };

    expect(dropBrickSize(measured, PALETTE, 1)).toEqual(measured);
  });

  it('changes nothing at the default level, where the two scales agree', () => {
    expect(dropBrickSize(GHOST, PALETTE, 2)).toEqual(GHOST);
  });

  it('scales up when the palette brick is not there to compare against', () => {
    expect(dropBrickSize(GHOST, undefined, 3)).toEqual({ width: 250, height: 187.5 });
  });
});

// -------------------------------------------------------------------------------------------------

// The pan has to come back out of a drop, because a tower's position is stored in the same
// unpanned coordinates every other tower's is. Driven through the draggable's own listeners, since
// the conversion and the palette-overlap guard are both inside them rather than in exported maths.
describe('useDragFromPalette drop placement', () => {
  it('places a drop on a panned canvas where the pointer actually is', () => {
    const { slot } = mountPaletteDrag();
    useWorkspaceViewportStore.setState({ offset: { x: 150, y: 60 } });

    dragSlotTo(slot, { x: 0, y: 0 }, { x: 500, y: 250 });

    // The release is 200 in and 200 down from the canvas corner, and the canvas is panned 150
    // right and 60 down, so the content sitting under it is that much further back.
    expect(droppedTowers()).toHaveLength(1);
    expect(droppedTowers()[0].position).toEqual({ x: 50, y: 140 });
  });

  it('commits a drop clear of the palette even where that lands before the origin', () => {
    const { slot } = mountPaletteDrag();
    useWorkspaceViewportStore.getState().panBy({ x: 200, y: 0 });

    // 50px clear of the canvas edge, so nothing overhangs the palette.
    dragSlotTo(slot, { x: 0, y: 0 }, { x: 350, y: 250 });

    // Judging the overlap in canvas coordinates instead would read this as "still over the
    // palette" and throw the drop away. Note the tower lands before the origin, which is outside
    // the collision space the connectors are indexed in, so it will not snap to anything.
    expect(droppedTowers()).toHaveLength(1);
    expect(droppedTowers()[0].position.x).toBe(-150);
  });

  it('reads the canvas edge at drop time, so a drop after the palette folds lands under the pointer', () => {
    const { slot, canvas } = mountPaletteDrag();
    // The palette folds to its rail after mount, and the canvas edge moves 250px left with it.
    stubRect(canvas, { ...CANVAS_RECT, left: 50 });

    dragSlotTo(slot, { x: 0, y: 0 }, { x: 250, y: 250 });

    expect(droppedTowers()).toHaveLength(1);
    expect(droppedTowers()[0].position).toEqual({ x: 200, y: 200 });
  });

  it('pulls a drop overhanging the palette back to the canvas edge', () => {
    const { slot } = mountPaletteDrag();
    useWorkspaceViewportStore.setState({ offset: { x: 200, y: 0 } });

    // The pointer is inside the canvas, but the brick was grabbed 40px in, so its left corner is
    // still 20px over the palette. The drop is pulled to the edge instead of being thrown away.
    dragSlotTo(slot, { x: 40, y: 0 }, { x: 320, y: 250 });

    expect(droppedTowers()).toHaveLength(1);
    // The corner sits on the canvas edge, with the 200px pan taken back out of the position.
    expect(droppedTowers()[0].position).toEqual({ x: -200, y: 200 });
  });

  it('places a drop released over the palette at the canvas edge', () => {
    const { slot } = mountPaletteDrag();

    // Released back over the palette, so the corner is clamped onto the canvas edge rather than
    // the brick disappearing.
    dragSlotTo(slot, { x: 10, y: 0 }, { x: 100, y: 250 });

    expect(droppedTowers()).toHaveLength(1);
    expect(droppedTowers()[0].position).toEqual({ x: 0, y: 200 });
  });

  it('pulls a drop released below the canvas back inside', () => {
    const { slot } = mountPaletteDrag();

    // Released past the bottom edge, so the brick is pulled up until its whole rect is inside.
    dragSlotTo(slot, { x: 0, y: 0 }, { x: 500, y: 900 });

    expect(droppedTowers()).toHaveLength(1);
    // The 150px-tall brick stops with its bottom edge on the canvas edge, 500px down.
    expect(droppedTowers()[0].position).toEqual({ x: 200, y: 500 });
  });

  it('keeps only the corner inside when the brick size is unknown', () => {
    const { slot } = mountPaletteDrag({ brickSize: null });

    dragSlotTo(slot, { x: 0, y: 0 }, { x: 500, y: 900 });

    expect(droppedTowers()).toHaveLength(1);
    // With no measured size there is nothing to keep inside, so the corner stops at the edge.
    expect(droppedTowers()[0].position).toEqual({ x: 200, y: 650 });
  });

  it('lands a drop at the right and bottom edges with the whole brick inside', () => {
    const { slot } = mountPaletteDrag({ brickSize: { width: 200, height: 150 } });

    dragSlotTo(slot, { x: 0, y: 0 }, { x: 1200, y: 900 });

    expect(droppedTowers()).toHaveLength(1);
    // The brick is clamped so its far edge stops at the canvas corner: client (800, 550).
    expect(droppedTowers()[0].position).toEqual({ x: 500, y: 500 });
  });

  it('keeps a strip of an oversized brick on the canvas when it is dropped past the far edge', () => {
    const { slot } = mountPaletteDrag({ brickSize: { width: 800, height: 700 } });

    dragSlotTo(slot, { x: 0, y: 0 }, { x: 1200, y: 900 });

    expect(droppedTowers()).toHaveLength(1);
    // No placement fits an 800x700 brick in a 700x650 canvas, so the corner stops 40px short of
    // the far edge instead of on it — a strip of the brick stays visible and grabbable.
    expect(droppedTowers()[0].position).toEqual({ x: 660, y: 610 });
  });

  it('scales a ghost still drawn at the palette scale up to the workspace level', () => {
    const { slot } = mountPaletteDrag({ brickSize: { width: 200, height: 120 } });
    useWorkspaceScaleStore.getState().setLevel(1);

    dragSlotTo(slot, { x: 0, y: 0 }, { x: 1200, y: 900 });

    expect(droppedTowers()).toHaveLength(1);
    // 200x120 at the palette scale is 150x90 at level 1, so the far corner stops at (850, 610).
    expect(droppedTowers()[0].position).toEqual({ x: 550, y: 560 });
  });

  it('does not scale a ghost that is already drawn at the workspace level', () => {
    // #1069 draws the ghost at the workspace scale, so its 150x113 measurement at level 1 is
    // already the size that lands and must not be scaled down again.
    const { slot } = mountPaletteDrag({
      brickSize: { width: 200, height: 150 },
      ghostSize: { width: 150, height: 113 },
    });
    useWorkspaceScaleStore.getState().setLevel(1);

    dragSlotTo(slot, { x: 0, y: 0 }, { x: 1200, y: 900 });

    expect(droppedTowers()).toHaveLength(1);
    // The brick is 150x113, so its far corner stops at (850, 587).
    expect(droppedTowers()[0].position).toEqual({ x: 550, y: 537 });
  });

  it('takes the snap preview down when the drop ends', () => {
    const { slot } = mountPaletteDrag();
    const { start, move, end } = dragListeners();

    start({ target: slot, clientX0: SLOT_RECT.left, clientY0: SLOT_RECT.top });
    move({ dx: 0, dy: 0, clientX: 500, clientY: 250 });
    // A move over the canvas can leave a preview up; the drop has to clear it either way.
    useConnectionPreviewStore
      .getState()
      .setPreviewTarget(
        {
          draggedTowerId: 'temp-palette-drag',
          targetTowerId: 'tower-1',
          targetBrickId: 'brick-1',
          type: 'statement',
          distance: 4,
          centroid: { x: 10, y: 20 },
        },
        true,
        { x: 10, y: 20 },
      );

    end({ clientX: 500, clientY: 250 });

    expect(useConnectionPreviewStore.getState().activeTarget).toBeNull();
    expect(useConnectionPreviewStore.getState().snapPosition).toBeNull();
  });

  it('commits nothing for a cancelled drag, but still cleans up', () => {
    const { slot, ghost } = mountPaletteDrag();
    const { start, move, end } = dragListeners();

    start({ target: slot, clientX0: SLOT_RECT.left, clientY0: SLOT_RECT.top });
    move({ dx: 0, dy: 0, clientX: 500, clientY: 250 });
    useConnectionPreviewStore
      .getState()
      .setPreviewTarget(
        {
          draggedTowerId: 'temp-palette-drag',
          targetTowerId: 'tower-1',
          targetBrickId: 'brick-1',
          type: 'statement',
          distance: 4,
          centroid: { x: 10, y: 20 },
        },
        true,
        { x: 10, y: 20 },
      );

    // The browser cancels the gesture (pointercancel/touchcancel) and interact.js reports it as
    // an end at the last coordinates; that must not place a brick or leave the preview up.
    cancelPointer();
    end({ clientX: 500, clientY: 250 });

    expect(droppedTowers()).toHaveLength(0);
    expect(ghost.style.display).toBe('none');
    expect(useConnectionPreviewStore.getState().activeTarget).toBeNull();
  });

  it('ignores a cancel from a pointer other than the one dragging', () => {
    const { slot } = mountPaletteDrag();
    const { start, move, end } = dragListeners();

    pressSlot(slot, 7);
    start({ target: slot, clientX0: SLOT_RECT.left, clientY0: SLOT_RECT.top });
    move({ dx: 0, dy: 0, clientX: 500, clientY: 250 });
    // A second finger lifts off and the browser cancels that pointer, not the one dragging.
    cancelPointer(9);
    end({ target: slot, clientX: 500, clientY: 250 });

    expect(droppedTowers()).toHaveLength(1);
  });

  it('still discards the drag when the pointer that started it is cancelled', () => {
    const { slot } = mountPaletteDrag();
    const { start, move, end } = dragListeners();

    pressSlot(slot, 7);
    start({ target: slot, clientX0: SLOT_RECT.left, clientY0: SLOT_RECT.top });
    move({ dx: 0, dy: 0, clientX: 500, clientY: 250 });
    cancelPointer(7);
    end({ target: slot, clientX: 500, clientY: 250 });

    expect(droppedTowers()).toHaveLength(0);
  });

  it('matches the cancel to the slot the drag started from when two slots are pressed', () => {
    const { slot } = mountPaletteDrag();
    const { start, move, end } = dragListeners();
    const otherSlot = document.createElement('div');
    otherSlot.classList.add(PALETTE_DRAG_SOURCE_SELECTOR.slice(1));
    otherSlot.setAttribute('data-brick-id', NOTE.id);
    document.body.append(otherSlot);

    // Both fingers are down on palette slots, but only pointer 7 started this drag, so the cancel
    // of pointer 9 on the other slot must not discard it.
    pressSlot(slot, 7);
    pressSlot(otherSlot, 9);
    start({ target: slot, clientX0: SLOT_RECT.left, clientY0: SLOT_RECT.top });
    move({ dx: 0, dy: 0, clientX: 500, clientY: 250 });
    cancelPointer(9);
    end({ target: slot, clientX: 500, clientY: 250 });

    expect(droppedTowers()).toHaveLength(1);
  });
});
