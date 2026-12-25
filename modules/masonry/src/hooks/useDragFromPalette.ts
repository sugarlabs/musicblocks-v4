import type { DragEvent } from '@interactjs/types';
import type { RefObject } from 'react';

import interact from 'interactjs';
import { useEffect, useRef } from 'react';

import type { Point } from '@/@types/common.types';
import type { PaletteBrickConfig } from '@/@types/palette.types';

import { usePaletteDragStore } from '@/stores/palette';
import { useWorkspaceScaleStore } from '@/stores/scale';
import { useWorkspaceViewportStore } from '@/stores/viewport';
import { useWorkspaceStore } from '@/stores/workspace';
import { createBrickModel, wrapAsRootNode } from '@/utils/brick-model-factory';
import { DEFAULT_SCALE_LEVEL, SCALE_LEVEL_CONFIG, type ScaleLevel } from '@/utils/constants';
import { useConnectionPreviewStore } from '@/stores/connection-preview';
import { resolveCandidateConnection } from '@/utils/snap-preview-calculator';
import { tryConnect } from '@/hooks/useBrickMove';

// ─────────────────────────────────────────────────────────────────────────────

/**
 * Delegated CSS selector matching palette brick slots (see `BrickSlot`). Delegation covers slots
 * mounted after binding — search results, classification switches — without rebinding.
 */
export const PALETTE_DRAG_SOURCE_SELECTOR = '.palette-brick-slot';

/**
 * Converts a client (viewport) point to coordinates local to an element whose client-space
 * top-left is `origin`, compensating for `grabOffset` so the result is the dragged element's
 * top-left corner rather than the pointer position. `viewportOffset` is how far the element's
 * content has been panned; taking it back out lands the result in the content's own, unpanned,
 * coordinates.
 */
export function clientToLocalPoint(
    client: Point,
    origin: Point,
    grabOffset: Point,
    viewportOffset: Point = { x: 0, y: 0 },
): Point {
    return {
        x: client.x - origin.x - grabOffset.x - viewportOffset.x,
        y: client.y - origin.y - grabOffset.y - viewportOffset.y,
    };
}

/**
 * How much of an oversized brick stays on the canvas. An oversized brick cannot fit at all, so a
 * drop past the far edge would otherwise land its corner on that edge and put the whole brick
 * outside the canvas, leaving a tower nobody can see.
 */
const MIN_VISIBLE_STRIP = 40;

/**
 * Pulls a drop back inside the canvas so the dragged brick lands somewhere visible. A release over
 * the palette or past a canvas edge is moved to the nearest edge instead of being thrown away.
 *
 * The brick's whole rect is kept inside the canvas, so a drop at the right or bottom edge does not
 * hang off it. A brick bigger than the canvas cannot fit at all, so for that one a strip of it is
 * kept on the canvas, which is enough to see and grab the tower it creates. `brickSize` is the
 * size of the brick being dropped; with none, only the corner is clamped.
 *
 * The corner is what a drop commits from, so the clamp works on the corner and then puts the grab
 * offset back to return a client point.
 */
export function clampDropPoint(
    client: Point,
    grabOffset: Point,
    rect: { left: number; top: number; right: number; bottom: number },
    brickSize?: { width: number; height: number },
): Point {
    const width = brickSize?.width ?? 0;
    const height = brickSize?.height ?? 0;

    // A brick that fits keeps its far edge inside. One bigger than the canvas cannot, so its
    // corner stops short of the far edge by a strip, rather than on it. An exactly fitting brick
    // still fits, so it is not the oversized case.
    const maxX =
        width > rect.right - rect.left
            ? Math.max(rect.left, rect.right - MIN_VISIBLE_STRIP)
            : rect.right - width;
    const maxY =
        height > rect.bottom - rect.top
            ? Math.max(rect.top, rect.bottom - MIN_VISIBLE_STRIP)
            : rect.bottom - height;

    return {
        x: Math.min(Math.max(client.x - grabOffset.x, rect.left), maxX) + grabOffset.x,
        y: Math.min(Math.max(client.y - grabOffset.y, rect.top), maxY) + grabOffset.y,
    };
}

/**
 * The size the dropped brick will render at, in canvas pixels.
 *
 * The ghost is the only live measurement of the brick being dropped, but the scale it draws at
 * depends on whether the workspace scale has reached it yet: the palette's scale today, and the
 * workspace's once #1069 lands. `paletteRect` is the same brick as the palette draws it, at the
 * palette's own scale, so a ghost that matches it still has to be scaled up to the workspace
 * level, while a ghost that does not is already the size that lands — scaling that one again
 * would double it.
 */
export function dropBrickSize(
    ghostRect: { width: number; height: number },
    paletteRect: { width: number } | undefined,
    level: ScaleLevel,
): { width: number; height: number } {
    const ratio =
        SCALE_LEVEL_CONFIG[level].brickScale / SCALE_LEVEL_CONFIG[DEFAULT_SCALE_LEVEL].brickScale;
    const stillAtPaletteScale = !paletteRect || Math.abs(ghostRect.width - paletteRect.width) < 1;
    const scale = stillAtPaletteScale ? ratio : 1;

    return { width: ghostRect.width * scale, height: ghostRect.height * scale };
}

// ─────────────────────────────────────────────────────────────────────────────

export interface UseDragFromPaletteOptions {
    /** The workspace root element; scopes the delegated drag selector and hosts the drag ghost. */
    rootRef: RefObject<HTMLElement | null>;
    /** The canvas element towers live in; a drop lands relative to its top-left corner. */
    canvasRef: RefObject<HTMLElement | null>;
    /** The ghost's positioning node inside the root; transforms are written to it imperatively. */
    ghostRef: RefObject<HTMLElement | null>;
    /** Lookup from a palette entry's id (a slot's `data-brick-id`) to its full config. */
    bricksById: Record<string, PaletteBrickConfig>;
}

/**
 * Makes every palette brick slot a drag source that spawns a new tower in the workspace canvas.
 *
 * Owns the single interact.js draggable for the whole palette: one delegated selector scoped to
 * the workspace root, bound once on mount and released via `interactable.unset()`. The slot never
 * moves; a ghost overlay follows the pointer, and a release commits a new one-brick tower at the
 * drop's canvas-local coordinates, clamped into the canvas when the release lands outside it, with
 * the whole brick kept inside unless the brick is bigger than the canvas.
 */
export function useDragFromPalette(options: UseDragFromPaletteOptions) {
    const { rootRef, canvasRef, ghostRef, bricksById } = options;

    const { startDrag, endDrag } = usePaletteDragStore.getState();
    const { createTower } = useWorkspaceStore.getState();

    // interact.js binds its listeners once below, so route config lookups through a ref instead
    // of the closed-over map — palette config changes then don't require rebinding.
    const bricksByIdRef = useRef(bricksById);
    bricksByIdRef.current = bricksById;

    // In-flight drag payload; null whenever no palette drag is active.
    const dragRef = useRef<{ config: PaletteBrickConfig; grabOffset: Point } | null>(null);
    const hasMovedRef = useRef(false);
    // Set when the browser cancels the gesture; interact.js still reports that as an `end`.
    const cancelledRef = useRef(false);
    // The pointer that started the current drag, so a cancel can be matched to it.
    const activePointerIdRef = useRef<number | undefined>(undefined);
    // Pointers currently down on a palette slot, and which slot each went down on. interact.js
    // drag events carry no pointer id of their own, so this is where the drag learns which pointer
    // started it: the one that went down on the slot the drag started from.
    const palettePointersRef = useRef(new Map<number, Element>());

    useEffect(() => {
        const root = rootRef.current;
        if (!root) return;

        // The set instance never changes, so the listeners and the cleanup can share it.
        const palettePointers = palettePointersRef.current;

        // Scope the delegated selector to the workspace root so we don't bind slots belonging to
        // other Workspace instances (or anything else in the DOM).
        const interactable = interact(PALETTE_DRAG_SOURCE_SELECTOR, { context: root }).draggable({
            listeners: {
                start(event: DragEvent) {
                    hasMovedRef.current = false;
                    cancelledRef.current = false;
                    const slot = event.target as HTMLElement;
                    const ghost = ghostRef.current;

                    // interact.js does not put a pointer id on its drag events, so the drag's
                    // pointer is the one that went down on the slot it started from. Two pointers
                    // down on that same slot leave no single answer, and then no cancel is
                    // matched, which is the old behaviour.
                    const slotPointers = [...palettePointers]
                        .filter(([, downSlot]) => downSlot === slot)
                        .map(([pointerId]) => pointerId);
                    activePointerIdRef.current =
                        slotPointers.length === 1 ? slotPointers[0] : undefined;

                    const brickId = slot.getAttribute('data-brick-id');
                    const config = brickId ? bricksByIdRef.current[brickId] : undefined;
                    if (!config || !rootRef.current || !ghost) return;

                    const slotRect = slot.getBoundingClientRect();
                    const rootRect = rootRef.current.getBoundingClientRect();

                    // Where inside the slot the pointer grabbed, so the ghost (and the eventual
                    // drop) tracks the grab point instead of snapping its corner to the cursor.
                    const grabOffset: Point = {
                        x: event.clientX0 - slotRect.left,
                        y: event.clientY0 - slotRect.top,
                    };
                    dragRef.current = { config, grabOffset };

                    // Place the ghost exactly over the slot, in root-local coordinates.
                    const start = clientToLocalPoint(
                        { x: event.clientX0, y: event.clientY0 },
                        { x: rootRect.left, y: rootRect.top },
                        grabOffset,
                    );
                    ghost.dataset.x = String(start.x);
                    ghost.dataset.y = String(start.y);
                    ghost.style.transform = `translate(${start.x}px, ${start.y}px)`;
                    ghost.style.display = 'block';

                    // Mounts the ghost's brick preview.
                    startDrag(config);
                },
                move(event: DragEvent) {
                    if (event.dx !== 0 || event.dy !== 0) {
                        hasMovedRef.current = true;
                    }
                    const drag = dragRef.current;
                    if (!drag) return;

                    const ghost = ghostRef.current;
                    if (!ghost) return;

                    // Accumulate position on the DOM node itself (not React state) so each
                    // pointermove updates the transform directly instead of triggering a
                    // re-render per pixel; dataset.x/y is the running total between events.
                    const x = (parseFloat(ghost.dataset.x ?? '0') || 0) + event.dx;
                    const y = (parseFloat(ghost.dataset.y ?? '0') || 0) + event.dy;
                    ghost.style.transform = `translate(${x}px, ${y}px)`;
                    ghost.dataset.x = String(x);
                    ghost.dataset.y = String(y);

                    const canvas = canvasRef.current;
                    if (!canvas) return;

                    const canvasRect = canvas.getBoundingClientRect();
                    const isInsideCanvas =
                        event.clientX >= canvasRect.left &&
                        event.clientX <= canvasRect.right &&
                        event.clientY >= canvasRect.top &&
                        event.clientY <= canvasRect.bottom;

                    // While bricks are hidden, no snap preview should reference them — that would
                    // reveal a hidden brick's connection point through the highlight alone.
                    if (isInsideCanvas && !useWorkspaceStore.getState().areBricksHidden) {
                        // The towers this is tested against sit in unpanned coordinates, so the
                        // pan comes back out of the pointer; read at event time, since these
                        // listeners bind once on mount.
                        const position = clientToLocalPoint(
                            { x: event.clientX, y: event.clientY },
                            { x: canvasRect.left, y: canvasRect.top },
                            drag.grabOffset,
                            useWorkspaceViewportStore.getState().offset,
                        );

                        // Temporarily mock a tower ID for collision detection
                        const mockTowerId = 'temp-palette-drag';
                        useWorkspaceStore.getState().towers[mockTowerId] = {
                            id: mockTowerId,
                            root: wrapAsRootNode(createBrickModel(drag.config.brick)),
                            position,
                        };

                        const candidate = resolveCandidateConnection(
                            mockTowerId,
                            useWorkspaceStore.getState(),
                        );
                        if (candidate) {
                            useConnectionPreviewStore
                                .getState()
                                .setPreviewTarget(
                                    candidate.target,
                                    candidate.isValid,
                                    candidate.snapPosition,
                                );
                        } else {
                            useConnectionPreviewStore.getState().clearPreviewTarget();
                        }

                        delete useWorkspaceStore.getState().towers[mockTowerId];
                    } else {
                        useConnectionPreviewStore.getState().clearPreviewTarget();
                    }
                },
                end(event: DragEvent) {
                    const wasMoved = hasMovedRef.current;
                    hasMovedRef.current = false;
                    const wasCancelled = cancelledRef.current;
                    cancelledRef.current = false;
                    activePointerIdRef.current = undefined;
                    const drag = dragRef.current;
                    dragRef.current = null;

                    // Measured before it is hidden: the ghost is the preview of exactly the
                    // brick this drop creates, so its size is the size that lands.
                    const ghostRect = ghostRef.current?.getBoundingClientRect();
                    // The palette draws the same brick at its own scale, which never follows the
                    // workspace zoom, so it is what tells a ghost still drawn at the palette's
                    // scale from one already drawn at the workspace's.
                    const paletteRect = (event.target as HTMLElement | null)
                        ?.querySelector?.('svg')
                        ?.getBoundingClientRect();

                    // Ghost and preview go away on drop and cancel alike, so a rejected or
                    // cancelled drop never leaves the snap hint stuck on screen.
                    if (ghostRef.current) ghostRef.current.style.display = 'none';
                    endDrag(wasMoved);
                    useConnectionPreviewStore.getState().clearPreviewTarget();

                    const canvas = canvasRef.current;
                    if (!drag || !canvas) return;

                    // A cancelled gesture is not a drop: interact.js reports a native
                    // pointercancel/touchcancel through this same listener, with the last
                    // coordinates, and that must not commit a tower.
                    if (wasCancelled) return;

                    // A release over the palette or past the canvas edge used to be discarded
                    // without a word. It is clamped to the nearest canvas edge instead, so the
                    // drop lands where the user can see it.
                    const canvasRect = canvas.getBoundingClientRect();
                    const dropPoint = clampDropPoint(
                        { x: event.clientX, y: event.clientY },
                        drag.grabOffset,
                        canvasRect,
                        ghostRect
                            ? dropBrickSize(
                                  ghostRect,
                                  paletteRect ?? undefined,
                                  useWorkspaceScaleStore.getState().level,
                              )
                            : undefined,
                    );

                    // A brand-new model instance per drop — never reuse the palette entry's id.
                    // The level is read here rather than closed over, since these listeners bind
                    // once on mount; the Palette keeps its own size and does not follow it.
                    const model = createBrickModel({
                        ...drag.config.brick,
                        scaleLevel: useWorkspaceScaleStore.getState().level,
                    });
                    // A tower's position is in unpanned canvas coordinates, like every other
                    // tower's, so the pan comes back out of the drop point too.
                    const position = clientToLocalPoint(
                        dropPoint,
                        { x: canvasRect.left, y: canvasRect.top },
                        drag.grabOffset,
                        useWorkspaceViewportStore.getState().offset,
                    );

                    const newTowerId = crypto.randomUUID();
                    createTower({
                        id: newTowerId,
                        root: wrapAsRootNode(model),
                        position,
                    });

                    if (!tryConnect(newTowerId)) {
                        const rootNode = useWorkspaceStore.getState().towers[newTowerId]?.root;
                        if (rootNode) {
                            queueMicrotask(() => {
                                const store = useWorkspaceStore.getState();
                                store.syncStatementConnectors(newTowerId, rootNode);
                                store.syncArgumentConnectors(newTowerId, rootNode);
                            });
                        }
                    }

                    import('@/stores/history').then(({ useWorkspaceHistoryStore }) => {
                        useWorkspaceHistoryStore.getState().commit();
                    });
                },
            },
        });

        // A native cancellation (pointercancel/touchcancel) reaches the page before interact's
        // own handler does, so a capture listener on the window can flag it in time for `end`.
        const markCancelled = (event: Event) => {
            // A pointer event names the pointer it cancelled, and only the pointer that started
            // this drag can cancel it: another finger lifting off while this one drags must not
            // discard the brick. A `touchcancel` predates pointer events and carries no id, so it
            // is taken at face value.
            const activePointerId = activePointerIdRef.current;
            const cancelledPointerId = (event as PointerEvent).pointerId;
            if (
                activePointerId !== undefined &&
                cancelledPointerId !== undefined &&
                cancelledPointerId !== activePointerId
            ) {
                return;
            }
            cancelledRef.current = true;
        };

        // Tracks which pointers went down on a palette slot, so `start` can name the one that is
        // dragging; `markCancelled` and the release both run after these capture listeners.
        const trackPalettePointerDown = (event: Event) => {
            const pointerEvent = event as PointerEvent;
            const target = pointerEvent.target as Element | null;
            const slot = target?.closest?.(PALETTE_DRAG_SOURCE_SELECTOR);
            if (!slot) return;
            palettePointers.set(pointerEvent.pointerId, slot);
        };
        const forgetPointer = (event: Event) => {
            palettePointers.delete((event as PointerEvent).pointerId);
        };

        window.addEventListener('pointerdown', trackPalettePointerDown, true);
        window.addEventListener('pointerup', forgetPointer, true);
        window.addEventListener('pointercancel', forgetPointer, true);
        window.addEventListener('pointercancel', markCancelled, true);
        window.addEventListener('touchcancel', markCancelled, true);

        return () => {
            interactable.unset();
            window.removeEventListener('pointerdown', trackPalettePointerDown, true);
            window.removeEventListener('pointerup', forgetPointer, true);
            window.removeEventListener('pointercancel', forgetPointer, true);
            window.removeEventListener('pointercancel', markCancelled, true);
            window.removeEventListener('touchcancel', markCancelled, true);
            palettePointers.clear();

            // `end` never fires if we unmount mid-drag, so clear the in-flight payload and the
            // module-global drag store here too — else a stale drag leaks into the next mount.
            dragRef.current = null;
            endDrag();
        };
    }, [rootRef, canvasRef, ghostRef, startDrag, endDrag, createTower]);
}
