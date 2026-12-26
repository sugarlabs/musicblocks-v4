import { beforeEach, describe, expect, it } from 'vitest';

import { attachPanDrag, resetPan, setupPan } from './pan';

const pointer = (type: string, id: number, x: number, y: number) => {
    const event = new Event(type);
    Object.assign(event, { pointerId: id, clientX: x, clientY: y, button: 0, buttons: 1 });
    return event;
};

describe('attachPanDrag', () => {
    let wrapper: HTMLDivElement;
    let layer: HTMLDivElement;

    beforeEach(() => {
        wrapper = document.createElement('div');
        layer = document.createElement('div');
        setupPan(layer);
        resetPan();
    });

    it('moves the layer by the distance dragged', () => {
        attachPanDrag(wrapper);

        wrapper.dispatchEvent(pointer('pointerdown', 1, 100, 100));
        wrapper.dispatchEvent(pointer('pointermove', 1, 140, 120));

        expect(layer.style.transform).toBe('translate3d(40px, 20px, 0)');
    });

    it('stops following the pointer once it is released', () => {
        attachPanDrag(wrapper);

        wrapper.dispatchEvent(pointer('pointerdown', 1, 100, 100));
        wrapper.dispatchEvent(pointer('pointermove', 1, 140, 100));
        wrapper.dispatchEvent(pointer('pointerup', 1, 140, 100));
        wrapper.dispatchEvent(pointer('pointermove', 1, 300, 100));

        expect(layer.style.transform).toBe('translate3d(40px, 0px, 0)');
    });

    it('ignores a second pointer while one is already dragging', () => {
        attachPanDrag(wrapper);

        wrapper.dispatchEvent(pointer('pointerdown', 1, 100, 100));
        wrapper.dispatchEvent(pointer('pointerdown', 2, 200, 100));
        wrapper.dispatchEvent(pointer('pointermove', 2, 260, 100));
        wrapper.dispatchEvent(pointer('pointermove', 1, 120, 100));

        expect(layer.style.transform).toBe('translate3d(20px, 0px, 0)');
    });

    it('can start another drag after one has ended', () => {
        attachPanDrag(wrapper);

        wrapper.dispatchEvent(pointer('pointerdown', 1, 100, 100));
        wrapper.dispatchEvent(pointer('pointermove', 1, 150, 100));
        wrapper.dispatchEvent(pointer('pointerup', 1, 150, 100));
        wrapper.dispatchEvent(pointer('pointerdown', 1, 150, 100));
        wrapper.dispatchEvent(pointer('pointermove', 1, 170, 100));

        expect(layer.style.transform).toBe('translate3d(70px, 0px, 0)');
    });

    it('stops responding once it is detached', () => {
        const detach = attachPanDrag(wrapper);
        detach();

        wrapper.dispatchEvent(pointer('pointerdown', 1, 100, 100));
        wrapper.dispatchEvent(pointer('pointermove', 1, 200, 100));

        expect(layer.style.transform).toBe('translate3d(0px, 0px, 0)');
    });
});
