import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { applySuggestion, resourceSuggestions } from '../model/suggest';

/** True when the caret is in an empty entry: empty field, or right after a ";". */
const inEmptyEntry = (text: string, caret: number) => /(^|;)\s*$/.test(text.slice(0, caret)) && /^\s*(;|$)/.test(text.slice(caret));

/**
 * Drop-down list of resource names under a text input holding "Alice;Bob[50%]".
 * It opens when the input gets the focus in an empty entry, while typing, or with ↓;
 * ↑/↓ pick a name, Enter or Tab puts it in the field, Esc closes the list.
 *
 * The host input gets `ref`, and calls `onFocus`, `onInput` (after its value changed),
 * `onKeyDown` (which returns true when the key was used by the list) and `onBlur`.
 * `names` undefined: no suggestions.
 */
export function useResourceSuggestions(names: string[] | undefined, value: string, setValue: (v: string) => void) {
  const ref = useRef<HTMLInputElement>(null);
  /** Caret position the suggestions are computed for; null = list closed. */
  const [caret, setCaret] = useState<number | null>(null);
  const [active, setActive] = useState(0);
  const items = names && caret !== null ? resourceSuggestions(names, value, caret) : [];
  const open = items.length > 0;

  // The list is placed under the input once: it closes when the page scrolls.
  useEffect(() => {
    if (!open) return;
    const close = () => setCaret(null);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  const track = (onlyIfEmpty = false) => {
    const el = ref.current;
    if (!el || !names) return;
    const pos = el.selectionStart ?? el.value.length;
    if (onlyIfEmpty && !inEmptyEntry(el.value, pos)) return setCaret(null);
    setCaret(pos);
    setActive(0);
  };

  const choose = (name: string) => {
    if (caret === null) return;
    const r = applySuggestion(value, caret, name);
    setValue(r.text);
    setCaret(null);
    const el = ref.current;
    requestAnimationFrame(() => el?.setSelectionRange(r.caret, r.caret));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>): boolean => {
    if (!open) {
      if (e.key !== 'ArrowDown' || !names) return false;
      e.preventDefault();
      track();
      return true;
    }
    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        e.preventDefault();
        setActive((a) => (a + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length);
        return true;
      case 'Enter':
      case 'Tab':
        e.preventDefault();
        choose(items[Math.min(active, items.length - 1)]);
        return true;
      case 'Escape':
        e.preventDefault(); // keeps the field (and the dialog) open
        e.stopPropagation();
        setCaret(null);
        return true;
      case 'ArrowLeft':
      case 'ArrowRight':
      case 'Home':
      case 'End':
        setCaret(null); // the caret moves: the list would no longer match
        return false;
    }
    return false;
  };

  let list = null;
  if (open && ref.current) {
    const r = ref.current.getBoundingClientRect();
    const height = Math.min(items.length, 8) * 26 + 10;
    const above = r.bottom + height > window.innerHeight && r.top > height;
    list = (
      <div
        className="suggest-list"
        role="listbox"
        style={{ left: r.left, top: above ? r.top - height : r.bottom, minWidth: Math.max(r.width, 160), maxHeight: height }}
      >
        {items.map((name, i) => (
          <div
            key={name}
            role="option"
            aria-selected={i === active}
            className={i === active ? 'active' : ''}
            // mousedown, not click: the input keeps the focus (a blur would commit the cell).
            onMouseDown={(e) => {
              e.preventDefault();
              choose(name);
            }}
            onMouseEnter={() => setActive(i)}
          >
            {name}
          </div>
        ))}
      </div>
    );
  }

  return {
    ref,
    list,
    onKeyDown,
    onFocus: () => track(true),
    onClick: () => track(true),
    onInput: () => track(),
    onBlur: () => setCaret(null),
  };
}
