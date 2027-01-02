import { useRef, useState } from 'react';

import { useWorkspaceHistoryStore } from '@/stores/history';

let commitTimeout: ReturnType<typeof setTimeout> | null = null;
const debouncedCommit = () => {
  if (commitTimeout) clearTimeout(commitTimeout);
  commitTimeout = setTimeout(() => {
    useWorkspaceHistoryStore.getState().commit();
  }, 500);
};

/** Clamps a numeric value to optional inclusive `[min, max]` bounds. */
function clampNumber(value: number, min?: number, max?: number): number {
  let clamped = value;
  if (min !== undefined) clamped = Math.max(min, clamped);
  if (max !== undefined) clamped = Math.min(max, clamped);
  return clamped;
}

import type { WidgetInput } from '@/@types/brick.types';

import { Input } from '@/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/select';
import { Slider } from '@/ui/slider';

export interface WidgetProps {
  widget: WidgetInput;
  fontSize: number;
  lineHeight: number;
  color: string;
  borderColor: string;
  backgroundColor: string;
}

/** Dispatches to the correct input sub-component for the given widget type. */
export function Widget({
  widget,
  fontSize,
  lineHeight,
  color,
  borderColor,
  backgroundColor,
}: WidgetProps) {
  const commonStyle: React.CSSProperties = {
    fontSize,
    lineHeight: `${lineHeight}px`,
    color,
  };

  // CRITICAL: We generate a unique key combining the widget type and its initial value.
  // When switching between stories in Storybook (e.g. Textbox -> Numberbox), Storybook
  // re-uses the component and just changes the props.
  // Without this key, React would reuse the uncontrolled `<input>` DOM element, and a string
  // typed into the textbox would break the numberbox because "Hello" is invalid in type="number".
  // Changing the key forces React to completely destroy the old input and mount a fresh one.
  const key = `${widget.type}-${String(widget.value)}`;

  switch (widget.type) {
    case 'select':
      return (
        <SelectWidget
          key={key}
          widget={widget}
          commonStyle={commonStyle}
          backgroundColor={backgroundColor}
          color={color}
          borderColor={borderColor}
        />
      );
    case 'textbox':
      return <TextboxWidget key={key} widget={widget} commonStyle={commonStyle} />;
    case 'numberbox':
      return (
        <NumberboxWidget
          key={key}
          widget={widget}
          commonStyle={commonStyle}
          borderColor={borderColor}
        />
      );
    case 'toggle':
      return (
        <ToggleWidget
          key={key}
          widget={widget}
          commonStyle={commonStyle}
          borderColor={borderColor}
          backgroundColor={backgroundColor}
        />
      );
    case 'slider':
      return (
        <SliderWidget
          key={key}
          widget={widget}
          commonStyle={commonStyle}
          borderColor={borderColor}
        />
      );
    default:
      return null;
  }
}

function SelectWidget({
  widget,
  commonStyle,
  backgroundColor,
  color,
  borderColor,
}: {
  widget: Extract<WidgetInput, { type: 'select' }>;
  commonStyle: React.CSSProperties;
  backgroundColor: string;
  color: string;
  borderColor: string;
}) {
  return (
    <Select
      defaultValue={String(widget.value)}
      onValueChange={(val) => {
        if (val != null) {
          widget.value = val;
          debouncedCommit();
        }
      }}
    >
      <SelectTrigger
        data-brick-control=""
        className="h-7 min-w-16 gap-1 border-black/20 bg-transparent px-2 py-1 transition-colors hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/5"
        style={commonStyle}
      >
        <div className="grid">
          <span
            className="pointer-events-none invisible col-start-1 row-start-1 w-max"
            aria-hidden="true"
          >
            {widget.options.reduce(
              (a, b) => (String(a).length > String(b).length ? String(a) : String(b)),
              '',
            )}
          </span>
          <span className="col-start-1 row-start-1 flex min-w-0 items-center justify-start">
            <SelectValue />
          </span>
        </div>
      </SelectTrigger>
      <SelectContent
        data-brick-control=""
        alignItemWithTrigger={false}
        className="min-w-0"
        style={{ backgroundColor, color, borderColor }}
      >
        {widget.options.map((opt) => (
          <SelectItem
            key={opt}
            value={String(opt)}
            className="focus:bg-black/10 focus:text-inherit dark:focus:bg-white/10"
          >
            {opt}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function TextboxWidget({
  widget,
  commonStyle,
}: {
  widget: Extract<WidgetInput, { type: 'textbox' }>;
  commonStyle: React.CSSProperties;
}) {
  const [val, setVal] = useState(String(widget.value));
  return (
    <Input
      data-brick-control=""
      type="text"
      defaultValue={widget.value as string}
      onChange={(e) => {
        setVal(e.target.value);
        widget.value = e.target.value;
        debouncedCommit();
      }}
      maxLength={widget.maxLength}
      className="h-7 border-black/20 bg-transparent px-2 py-1 transition-colors hover:bg-black/5 focus-visible:ring-1 focus-visible:ring-black/20 dark:border-white/20 dark:hover:bg-white/5 dark:focus-visible:ring-white/20"
      style={{ ...commonStyle, width: `${Math.max(4, val.length + 2)}ch` }}
    />
  );
}

function NumberboxWidget({
  widget,
  commonStyle,
  borderColor,
}: {
  widget: Extract<WidgetInput, { type: 'numberbox' }>;
  commonStyle: React.CSSProperties;
  borderColor: string;
}) {
  // Track the value at the start of an edit so intermediate keystrokes that clamp
  // back to the same value (e.g. 10 -> 9 -> 999 -> 10) do not push a no-op commit.
  const initialValueRef = useRef<number>(widget.value);

  const commitClampedValue = (inputEl: HTMLInputElement) => {
    const parsed = parseFloat(inputEl.value);
    // Leave NaN (cleared input) untouched here; tracked separately in #995.
    if (Number.isNaN(parsed)) return;

    const clamped = clampNumber(parsed, widget.min, widget.max);
    widget.value = clamped;

    if (inputEl.value !== String(clamped)) {
      inputEl.value = String(clamped);
    }

    if (!Object.is(clamped, initialValueRef.current)) {
      initialValueRef.current = clamped;
      useWorkspaceHistoryStore.getState().commit();
    }
  };

  return (
    <Input
      data-brick-control=""
      type="number"
      defaultValue={widget.value as number}
      onFocus={() => {
        initialValueRef.current = widget.value;
      }}
      onChange={(e) => {
        const parsed = parseFloat(e.target.value);
        // Clamp the stored value without overwriting input.value so multi-digit
        // typing is not interrupted; history is committed only when editing finishes.
        widget.value = Number.isNaN(parsed)
          ? parsed
          : clampNumber(parsed, widget.min, widget.max);
      }}
      onBlur={(e) => {
        commitClampedValue(e.currentTarget);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commitClampedValue(e.currentTarget);
        }
      }}
      min={widget.min}
      max={widget.max}
      step={widget.step}
      className="h-7 border-black/20 bg-transparent px-2 py-1 transition-colors hover:bg-black/5 focus-visible:ring-1 focus-visible:ring-black/20 dark:border-white/20 dark:hover:bg-white/5 dark:focus-visible:ring-white/20"
      style={
        {
          ...commonStyle,
          'width': '80px',
          '--widget-color': borderColor,
        } as React.CSSProperties
      }
    />
  );
}

function ToggleWidget({
  widget,
  commonStyle,
  borderColor,
  backgroundColor,
}: {
  widget: Extract<WidgetInput, { type: 'toggle' }>;
  commonStyle: React.CSSProperties;
  borderColor: string;
  backgroundColor: string;
}) {
  return (
    <label
      data-brick-control=""
      className="relative flex h-7 min-w-12 cursor-pointer items-center rounded-full p-0.5"
      style={{ ...commonStyle, backgroundColor: borderColor }}
    >
      <input
        type="checkbox"
        className="peer sr-only"
        defaultChecked={widget.value as boolean}
        onChange={(e) => {
          widget.value = e.target.checked;
          debouncedCommit();
        }}
      />
      {/* Thumb background */}
      <div
        className="absolute top-0.5 left-0.5 h-6 w-[calc(50%-2px)] rounded-full shadow-sm transition-transform duration-200 ease-in-out peer-checked:translate-x-full"
        style={{ backgroundColor }}
      />

      <div className="relative z-10 flex w-full items-center">
        {widget.labels && (
          <span className="flex-1 px-3 text-center text-xs font-bold select-none">
            {widget.labels.off}
          </span>
        )}
        {widget.labels && (
          <span className="flex-1 px-3 text-center text-xs font-bold select-none">
            {widget.labels.on}
          </span>
        )}
      </div>
    </label>
  );
}

function SliderWidget({
  widget,
  commonStyle,
  borderColor,
}: {
  widget: Extract<WidgetInput, { type: 'slider' }>;
  commonStyle: React.CSSProperties;
  borderColor: string;
}) {
  return (
    <div
      data-brick-control=""
      className="flex h-6 min-w-32 cursor-pointer items-center gap-2 px-1"
      style={commonStyle}
    >
      <span className="text-xs font-medium opacity-80 select-none">{widget.min}</span>
      <div className="flex flex-1 items-center">
        <Slider
          defaultValue={[Number(widget.value) || 0]}
          onValueChange={(val) => {
            widget.value = Array.isArray(val) ? val[0] : (val as unknown as number);
            debouncedCommit();
          }}
          min={widget.min}
          max={widget.max}
          step={widget.step}
          orientation="horizontal"
          style={{ '--widget-color': borderColor } as React.CSSProperties}
        />
      </div>
      <span className="text-xs font-medium opacity-80 select-none">{widget.max}</span>
    </div>
  );
}
