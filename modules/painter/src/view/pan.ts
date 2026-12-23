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
