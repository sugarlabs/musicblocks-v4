import type { JSX } from 'react';

import { useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';

import { panBy, setupPan } from '../pan';
import { setupCartesian } from './utils/background';

// -- stylesheet -----------------------------------------------------------------------------------

import './index.scss';

// -- private variables ----------------------------------------------------------------------------

let _artboard: HTMLDivElement;
let _artboardBackground: HTMLDivElement;
let _interactor: HTMLDivElement;

let _mountedCallback: CallableFunction;

// -- component definition -------------------------------------------------------------------------

/**
 * Painter component
 * @returns root JSX element of the Painter component
 */
function Painter(): JSX.Element {
  const backgroundRef = useRef(null);
  const artboardRef = useRef(null);
  const artboardBackgroundRef = useRef(null);
  const interactorRef = useRef(null);
  const viewportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    _artboard = artboardRef.current!;
    _artboardBackground = artboardBackgroundRef.current!;
    _interactor = interactorRef.current!;

    _mountedCallback();

    setupCartesian(backgroundRef.current!);

    const viewport = viewportRef.current!;
    setupPan(viewport);

    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    const onPointerDown = (event: PointerEvent) => {
      dragging = true;
      lastX = event.clientX;
      lastY = event.clientY;
      viewport.setPointerCapture(event.pointerId);
      viewport.classList.add('dragging');
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!dragging) return;
      panBy(event.clientX - lastX, event.clientY - lastY);
      lastX = event.clientX;
      lastY = event.clientY;
    };

    const onPointerUp = (event: PointerEvent) => {
      dragging = false;
      viewport.releasePointerCapture(event.pointerId);
      viewport.classList.remove('dragging');
    };

    viewport.addEventListener('pointerdown', onPointerDown);
    viewport.addEventListener('pointermove', onPointerMove);
    viewport.addEventListener('pointerup', onPointerUp);
    viewport.addEventListener('pointercancel', onPointerUp);
  }, []);

  return (
    <>
      <section id="artboard-wrapper">
        <div id="artboard-viewport" ref={viewportRef}>
          <div id="artboard-background" ref={backgroundRef}></div>
          <div id="artboard-container">
            <div className="artboard" ref={artboardRef}></div>
            <div className="artboard-background" ref={artboardBackgroundRef}></div>
          </div>
          <div id="artboard-interactor" ref={interactorRef}></div>
        </div>
      </section>
    </>
  );
}

/**
 * Mounts the React component inside the DOM container
 * @param container DOM container
 * @returns a `Promise` of an object containing the DOM artboard and interactor elements
 */
export function setup(container: HTMLElement): Promise<{
  artboard: HTMLDivElement;
  artboardBackground: HTMLDivElement;
  interactor: HTMLDivElement;
}> {
  return new Promise((resolve) => {
    const rootContainer = createRoot(container);
    rootContainer.render(<Painter />);

    _mountedCallback = () =>
      requestAnimationFrame(() => {
        resolve({
          artboard: _artboard,
          artboardBackground: _artboardBackground,
          interactor: _interactor,
        });
      });
  });
}
