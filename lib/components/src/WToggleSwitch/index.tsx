import type { JSX } from 'react';

// -- stylesheet -----------------------------------------------------------------------------------

import './index.scss';

// -- component definition -------------------------------------------------------------------------

/**
 * React component definition for Toggle Switch widget.
 */
export default function (props: {
  /** Accessible name of the switch. */
  label: string;
  /** Whether state is `on` (active) or `off`. */
  active: boolean;
  /** Callback function for click event. */
  handlerClick: CallableFunction;
}): JSX.Element {
  // ---------------------------------------------------------------------------

  return (
    <button
      type="button"
      role="switch"
      aria-label={props.label}
      aria-checked={props.active}
      className={`w-toggle ${props.active ? 'w-toggle-active' : ''}`}
      onClick={() => props.handlerClick()}
    >
      <span className="w-toggle-track">
        <span className="w-toggle-handle" />
      </span>
    </button>
  );
}
