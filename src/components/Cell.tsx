import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { dayToISO, formatDay, isoToDay } from '../model/dates';
import { useResourceSuggestions } from './Suggest';

export interface CellProps {
  value: string;
  /** Returns false if the input is rejected (the original value is then restored). */
  onCommit?: (text: string) => boolean | void;
  className?: string;
  style?: CSSProperties;
  placeholder?: string;
  title?: string;
  onFocus?: () => void;
  /** Resource names suggested while typing a list of resources ("Alice;Bob[50%]"). */
  resourceNames?: string[];
}

export function Cell({ value, onCommit, className = '', style, placeholder, title, onFocus, resourceNames }: CellProps) {
  const [draft, setDraft] = useState(value);
  const cancelled = useRef(false);
  const suggest = useResourceSuggestions(resourceNames, draft, setDraft);
  useEffect(() => setDraft(value), [value]);

  if (!onCommit) {
    return <div className={`cell ro ${className}`} style={style} title={title}>{value}</div>;
  }
  return (
    <>
      <input
        ref={suggest.ref}
        className={`cell ${className}`}
        style={style}
        value={draft}
        placeholder={placeholder}
        title={title}
        onFocus={() => {
          onFocus?.();
          suggest.onFocus();
        }}
        onClick={suggest.onClick}
        onChange={(e) => {
          setDraft(e.target.value);
          suggest.onInput();
        }}
        onKeyDown={(e) => {
          if (suggest.onKeyDown(e)) return;
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') {
            cancelled.current = true;
            e.currentTarget.blur();
          }
        }}
        onBlur={() => {
          suggest.onBlur();
          if (!cancelled.current && draft !== value) onCommit(draft);
          cancelled.current = false;
          setDraft(value);
        }}
      />
      {suggest.list}
    </>
  );
}

interface DateCellProps extends Omit<CellProps, 'value' | 'onCommit'> {
  /** Day number shown in the cell. */
  day: number;
  /** Receives the typed text, or the picked date formatted as dd/mm/yyyy. */
  onCommit: (text: string) => boolean | void;
}

/** Editable date cell: type dd/mm/yyyy, or pick the date from the browser's date picker. */
export function DateCell({ day, onCommit, className = '', ...rest }: DateCellProps) {
  const pickerRef = useRef<HTMLInputElement>(null);
  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;

  // The date is committed on the native "change" event only (a day is picked).
  // React's onChange also fires on "input", which WebKit sends while browsing months
  // in the picker: committing then would change the date, and could close the picker.
  useEffect(() => {
    const input = pickerRef.current;
    if (!input) return;
    const onChange = () => input.value && commitRef.current(formatDay(isoToDay(input.value)));
    input.addEventListener('change', onChange);
    return () => input.removeEventListener('change', onChange);
  }, []);

  const openPicker = () => {
    const input = pickerRef.current;
    if (!input) return;
    input.value = dayToISO(day);
    try {
      input.showPicker();
    } catch {
      input.focus(); // showPicker() unsupported or refused: let the browser handle it
    }
  };

  return (
    <div className={`cell date-cell ${className}`}>
      <Cell {...rest} value={formatDay(day)} onCommit={onCommit} className="date-text" />
      <button className="date-button" tabIndex={-1} title="Pick a date" onClick={openPicker} onFocus={rest.onFocus}>
        <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden>
          <rect x="1.5" y="3" width="13" height="11.5" rx="1.5" />
          <path d="M1.5 6.5h13M5 1.5v3M11 1.5v3" />
        </svg>
      </button>
      {/* Native date input used only for its picker; it stays invisible. */}
      <input
        ref={pickerRef}
        className="date-picker"
        type="date"
        tabIndex={-1}
        aria-hidden
      />
    </div>
  );
}
