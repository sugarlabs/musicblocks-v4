/**
 * Panning for the painter artboard
 */

const offset = { x: 0, y: 0 };

let layer: HTMLElement | null = null;

/**
 * Applies the current offset to the pan layer
 */
const apply = () => {
    if (!layer) return;
    layer.style.transform = `translate3d(${offset.x}px, ${offset.y}px, 0)`;
};

/**
 * Points panning at a layer and applies any offset already set
 */
export const setupPan = (element: HTMLElement) => {
    layer = element;
    apply();
};

/**
 * Moves the artboard by a delta in pixels
 */
export const panBy = (dx: number, dy: number) => {
    offset.x += dx;
    offset.y += dy;
    apply();
};

/**
 * Returns the artboard to its original position
 */
export const resetPan = () => {
    offset.x = 0;
    offset.y = 0;
    apply();
};

/**
 * Makes a stationary element pan the artboard by dragging
 * @param element element that receives the pointer events
 * @returns a function that removes the listeners
 */
export const attachPanDrag = (element: HTMLElement): (() => void) => {
    let activePointerId: number | null = null;
    let lastX = 0;
    let lastY = 0;

    const onPointerDown = (event: PointerEvent) => {
        if (activePointerId !== null) return;
        if (event.button !== 0) return;
        activePointerId = event.pointerId;
        lastX = event.clientX;
        lastY = event.clientY;
        element.setPointerCapture(event.pointerId);
        element.classList.add('dragging');
    };

    const onPointerMove = (event: PointerEvent) => {
        if (event.pointerId !== activePointerId) return;
        if (event.buttons === 0) {
            activePointerId = null;
            element.classList.remove('dragging');
            return;
        }
        panBy(event.clientX - lastX, event.clientY - lastY);
        lastX = event.clientX;
        lastY = event.clientY;
    };

    const onPointerUp = (event: PointerEvent) => {
        if (event.pointerId !== activePointerId) return;
        activePointerId = null;
        element.releasePointerCapture(event.pointerId);
        element.classList.remove('dragging');
    };

    element.addEventListener('pointerdown', onPointerDown);
    element.addEventListener('pointermove', onPointerMove);
    element.addEventListener('pointerup', onPointerUp);
    element.addEventListener('pointercancel', onPointerUp);

    return () => {
        element.removeEventListener('pointerdown', onPointerDown);
        element.removeEventListener('pointermove', onPointerMove);
        element.removeEventListener('pointerup', onPointerUp);
        element.removeEventListener('pointercancel', onPointerUp);
    };
};
