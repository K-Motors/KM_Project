import { useRef, type PointerEvent as RPointerEvent, type ReactNode } from 'react';

interface Props {
  left: ReactNode;
  right: ReactNode;
  leftWidth: number;
  onLeftWidth(width: number): void;
  /** Called with the horizontal scroll position of the right pane. */
  onRightScroll?(scrollLeft: number): void;
}

/** Table on the left, timeline on the right: resizable split with synchronised vertical scrolling. */
export function SplitPanes({ left, right, leftWidth, onLeftWidth, onRightScroll }: Props) {
  const leftRef = useRef<HTMLDivElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);

  const syncScroll = (src: HTMLDivElement | null, dst: HTMLDivElement | null) => {
    if (src && dst && dst.scrollTop !== src.scrollTop) dst.scrollTop = src.scrollTop;
  };

  const startResize = (e: RPointerEvent) => {
    const x0 = e.clientX;
    const move = (ev: PointerEvent) =>
      onLeftWidth(Math.max(250, Math.min(window.innerWidth - 200, leftWidth + ev.clientX - x0)));
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <div className="panes">
      <div
        className="pane left"
        ref={leftRef}
        style={{ width: leftWidth }}
        onScroll={() => syncScroll(leftRef.current, rightRef.current)}
      >
        {left}
      </div>
      <div className="splitter" onPointerDown={startResize} />
      <div
        className="pane right"
        ref={rightRef}
        onScroll={() => {
          syncScroll(rightRef.current, leftRef.current);
          onRightScroll?.(rightRef.current!.scrollLeft);
        }}
      >
        {right}
      </div>
    </div>
  );
}
