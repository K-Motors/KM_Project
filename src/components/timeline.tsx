// Time scale shared by the Gantt chart and the workload view, so both line up for a given zoom.
import { useMemo } from 'react';
import { dayParts, formatShort, isoToDay, isoWeek, mondayOf, ymdToDay } from '../model/dates';
import type { Schedule } from '../model/scheduler';
import type { Zoom } from '../store';

export const ROW_H = 28;
export const HEADER_H = 44;

const DAY_W: Record<Zoom, number> = { day: 26, week: 10, month: 3 };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export interface Unit {
  start: number;
  end: number;
  label: string;
}

function* months(from: number, to: number) {
  let { y, m } = dayParts(from);
  for (;;) {
    const start = ymdToDay(y, m, 1);
    if (start >= to) return;
    yield { start, end: ymdToDay(y, m + 1, 1), y, m };
    if (++m > 11) { m = 0; y++; }
  }
}

function buildHeader(from: number, to: number, zoom: Zoom): { top: Unit[]; bottom: Unit[] } {
  const weeks: Unit[] = [];
  for (let d = mondayOf(from); d < to; d += 7) weeks.push({ start: d, end: d + 7, label: '' });
  if (zoom === 'day') {
    const days: Unit[] = [];
    for (let d = from; d < to; d++) days.push({ start: d, end: d + 1, label: String(dayParts(d).d) });
    return { top: weeks.map((w) => ({ ...w, label: `W${isoWeek(w.start)} — ${formatShort(w.start)}` })), bottom: days };
  }
  const ms = [...months(from, to)];
  if (zoom === 'week') {
    return {
      top: ms.map((m) => ({ start: m.start, end: m.end, label: `${MONTHS_LONG[m.m]} ${m.y}` })),
      bottom: weeks.map((w) => ({ ...w, label: formatShort(w.start).slice(0, 5) })),
    };
  }
  const years: Unit[] = [];
  for (const m of ms) {
    if (!years.length || m.m === 0) years.push({ start: m.start, end: m.end, label: String(m.y) });
    else years[years.length - 1].end = m.end;
  }
  return { top: years, bottom: ms.map((m) => ({ start: m.start, end: m.end, label: MONTHS[m.m] })) };
}

/** Human-readable name of a period of the bottom header row, for tooltips. */
export function periodName(u: Unit, zoom: Zoom): string {
  if (zoom === 'day') return formatShort(u.start);
  if (zoom === 'week') return `Week ${isoWeek(u.start)} (${formatShort(u.start)})`;
  const { y, m } = dayParts(u.start);
  return `${MONTHS_LONG[m]} ${y}`;
}

export interface Timeline {
  from: number;
  to: number;
  /** Width of a day in pixels. */
  dw: number;
  width: number;
  x(day: number): number;
  header: { top: Unit[]; bottom: Unit[] };
  /** Non-working days of the project calendar (empty in month zoom). */
  nonWorking: number[];
}

export function useTimeline(sched: Schedule, startDate: string, zoom: Zoom): Timeline {
  const base = sched.baseCal;
  const { from, to } = useMemo(() => {
    const first = Math.min(sched.start, isoToDay(startDate));
    const margin = { day: 7, week: 14, month: 31 }[zoom];
    let f = mondayOf(first - margin);
    if (zoom === 'month') f = ymdToDay(dayParts(f).y, dayParts(f).m, 1);
    const minSpan = { day: 70, week: 200, month: 540 }[zoom];
    return { from: f, to: Math.max(sched.end + margin * 3, f + minSpan) };
  }, [sched.start, sched.end, startDate, zoom]);

  const header = useMemo(() => buildHeader(from, to, zoom), [from, to, zoom]);
  const nonWorking = useMemo(() => {
    if (zoom === 'month') return [];
    const r: number[] = [];
    for (let d = from; d < to; d++) if (!base.isBaseWorking(d)) r.push(d);
    return r;
  }, [from, to, zoom, base]);

  const dw = DAY_W[zoom];
  return { from, to, dw, width: Math.ceil((to - from) * dw), x: (d) => (d - from) * dw, header, nonWorking };
}

/** Two-row time scale header (e.g. weeks over days). */
export function TimelineHeader({ tl, isOff }: { tl: Timeline; isOff?: (day: number) => boolean }) {
  const { x, width, header } = tl;
  return (
    <svg className="gantt-header" width={width} height={HEADER_H}>
      <g className="header">
        <rect x={0} y={0} width={width} height={HEADER_H} className="header-bg" />
        {header.top.map((u) => (
          <g key={u.start}>
            <line className="header-sep" x1={x(u.start)} x2={x(u.start)} y1={0} y2={HEADER_H / 2} />
            <text x={Math.max(0, x(u.start)) + 4} y={15}>{u.label}</text>
          </g>
        ))}
        <line className="header-sep" x1={0} x2={width} y1={HEADER_H / 2} y2={HEADER_H / 2} />
        {header.bottom.map((u) => (
          <g key={u.start}>
            <line className="header-sep" x1={x(u.start)} x2={x(u.start)} y1={HEADER_H / 2} y2={HEADER_H} />
            <text x={x(u.start) + (x(u.end) - x(u.start)) / 2} y={HEADER_H - 7} textAnchor="middle"
              className={isOff?.(u.start) ? 'off' : ''}>
              {u.label}
            </text>
          </g>
        ))}
        <line className="header-sep" x1={0} x2={width} y1={HEADER_H - 0.5} y2={HEADER_H - 0.5} />
      </g>
    </svg>
  );
}
