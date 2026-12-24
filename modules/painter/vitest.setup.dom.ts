// jsdom has no pointer capture, so the drag handlers would throw on pointerdown
Object.defineProperty(Element.prototype, 'setPointerCapture', {
    value: () => {},
    writable: true,
});

Object.defineProperty(Element.prototype, 'releasePointerCapture', {
    value: () => {},
    writable: true,
});

Object.defineProperty(Element.prototype, 'hasPointerCapture', {
    value: () => false,
    writable: true,
});
