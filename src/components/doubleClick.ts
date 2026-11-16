import { useRef } from 'react';

const DELAY_MS = 400;

/**
 * Detects a double click from pointerdown events. The native dblclick event is not used:
 * dragging (pointer capture, preventDefault) prevents it from reaching the element.
 */
export function useDoubleClick(): (id: number) => boolean {
  const last = useRef({ id: -1, time: 0 });
  return (id) => {
    const now = performance.now();
    const double = last.current.id === id && now - last.current.time < DELAY_MS;
    last.current = double ? { id: -1, time: 0 } : { id, time: now };
    return double;
  };
}
