import { beforeEach, describe, expect, it, vi } from 'vitest';

import { drawLine } from './core/sketchP5';
import { ElementPenUp, ElementSetXY, reset } from './painter';
import { updatePosition } from './view/sprite';

vi.mock('./core/sketchP5', () => ({ clear: vi.fn(), drawLine: vi.fn() }));
vi.mock('./view', () => ({ updateBackgroundColor: vi.fn() }));
vi.mock('./view/sprite', () => ({ updateHeading: vi.fn(), updatePosition: vi.fn() }));

describe('ElementSetXY', () => {
    const scope = {} as Parameters<ElementSetXY['onVisit']>[0];

    beforeEach(() => {
        reset();
        vi.clearAllMocks();
    });

    it.each([
        [100, 50],
        [-100, -50],
    ])('moves the sprite to (%i, %i) and draws a line there', (x, y) => {
        new ElementSetXY().onVisit(scope, { x, y });

        expect(updatePosition).toHaveBeenLastCalledWith(x, y);
        expect(drawLine).toHaveBeenCalledExactlyOnceWith(0, 0, x, y);
    });

    it('moves without drawing when the pen is up', () => {
        new ElementPenUp().onVisit();
        new ElementSetXY().onVisit(scope, { x: 100, y: 50 });

        expect(updatePosition).toHaveBeenLastCalledWith(100, 50);
        expect(drawLine).not.toHaveBeenCalled();
    });
});
