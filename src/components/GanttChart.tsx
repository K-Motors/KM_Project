import { useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { applyChecked } from '../actions';
import { dayToISO, formatDay, formatShort, todayDay } from '../model/dates';
import { addLink, removeLink, updateTask } from '../model/ops';
import { displayEnd, displayStart, type Schedule, type TaskSchedule } from '../model/scheduler';
import type { LinkType } from '../model/types';
import { useStore } from '../store';
import { useDoubleClick } from './doubleClick';
import { ROW_H, TimelineHeader, useTimeline } from './timeline';

const BAR_H = 14;
const MS = 6; // half-size of a milestone diamond

/** Orthogonal path of a link between two bars. */
function linkPath(sx: number, sy: number, out: 1 | -1, tx: number, ty: number, inn: 1 | -1, midY: number): string {
  const a = sx + 8 * out;
  const b = tx - 8 * inn;
  let c: number | null = null;
  if (out === 1 && inn === -1) c = Math.max(a, b);
  else if (out === -1 && inn === 1) c = Math.min(a, b);
  else if (out === 1 ? a <= b : a >= b) c = a;
  if (c !== null) return `M${sx},${sy} H${c} V${ty} H${tx}`;
  return `M${sx},${sy} H${a} V${midY} H${b} V${ty} H${tx}`;
}

type Drag = { kind: 'move' | 'resize' | 'link'; id: number; x0: number; x: number; y: number };

/** `rows`: indexes of the tasks to show (filter applied); they are drawn one per line, in this order. */
export function GanttChart({ sched, rows }: { sched: Schedule; rows: number[] }) {
  const project = useStore((s) => s.project);
  const zoom = useStore((s) => s.zoom);
  const selectedId = useStore((s) => s.selectedId);
  const { apply, select, openTaskDialog } = useStore.getState();
  const isDoubleClick = useDoubleClick();
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);

  const { tasks } = project;
  const base = sched.baseCal;
  const tl = useTimeline(sched, project.startDate, zoom);
  const { from, to, dw, x, width, header, nonWorking } = tl;
  const today = todayDay();
  const height = (rows.length + 1) * ROW_H;
  // Line of each shown task in the chart (hidden tasks have none).
  const lineOf = new Map(rows.map((r, line) => [tasks[r].id, line]));
  const rowY = (line: number) => line * ROW_H;
  const midY = (line: number) => rowY(line) + ROW_H / 2;

  const resourceNames = (taskId: number) =>
    project.assignments
      .filter((a) => a.taskId === taskId)
      .map((a) => {
        const r = project.resources.find((r) => r.id === a.resourceId);
        return r ? (a.units === 100 ? r.name : `${r.name} [${a.units}%]`) : '';
      })
      .filter(Boolean)
      .join(', ');

  // --- Drag and drop ---

  const pt = (e: RPointerEvent) => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const startDrag = (e: RPointerEvent, kind: Drag['kind'], id: number) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    select(id);
    if (kind === 'move' && isDoubleClick(id)) return openTaskDialog(id);
    svgRef.current!.setPointerCapture(e.pointerId);
    const p = pt(e);
    setDrag({ kind, id, x0: p.x, x: p.x, y: p.y });
  };

  const endDrag = () => {
    if (!drag) return;
    setDrag(null);
    const ts = sched.tasks.get(drag.id);
    if (!ts) return;
    const delta = Math.round((drag.x - drag.x0) / dw);
    if (drag.kind === 'move' && delta) {
      const start = (ts.milestone ? base : ts.cal).nextWorking(ts.start + delta);
      apply((p) => updateTask(p, drag.id, { constraintStart: dayToISO(start) }));
    } else if (drag.kind === 'resize' && delta) {
      const duration = Math.max(1, ts.cal.countWork(ts.start, ts.end + delta));
      apply((p) => updateTask(p, drag.id, { duration }));
    } else if (drag.kind === 'link') {
      const target = tasks[rows[Math.floor(drag.y / ROW_H)]];
      if (target && target.id !== drag.id) applyChecked((p) => addLink(p, drag.id, target.id));
    }
  };

  const dragDelta = drag && drag.kind !== 'link' ? Math.round((drag.x - drag.x0) / dw) * dw : 0;

  // --- Bar rendering ---

  function progressX(ts: TaskSchedule): number {
    if (ts.percent >= 100) return x(ts.end);
    if (ts.summary) return x(ts.start) + ((x(ts.end) - x(ts.start)) * ts.percent) / 100;
    const days = (tasks[ts.row].duration * ts.percent) / 100;
    const whole = Math.floor(days);
    const b = whole > 0 ? ts.cal.addWork(ts.start, whole) : ts.start;
    const frac = days - whole;
    return frac > 0 ? x(ts.cal.nextWorking(b)) + frac * dw : x(b);
  }

  function renderTask(ts: TaskSchedule, line: number): ReactNode {
    const t = tasks[ts.row];
    const y = rowY(line);
    const cy = midY(line);
    const dragging = drag?.id === t.id;
    const off = dragging && drag.kind === 'move' ? dragDelta : 0;
    const x1 = x(ts.start) + off;
    const x2 = Math.max(x1 + 2, x(ts.end) + off + (dragging && drag.kind === 'resize' ? dragDelta : 0));
    const tip = `${t.name}\n${formatDay(displayStart(ts, base))} → ${formatDay(displayEnd(ts, base))}\n${ts.percent}% complete${t.notes ? `\n\n${t.notes}` : ''}`;
    // Progress boundary, measured in working days so that non-working days are not counted.
    const xp = Math.min(progressX(ts) + off, x2);

    if (ts.summary) {
      const top = y + 8;
      return (
        <g
          key={t.id}
          className="summary-bar"
          onPointerDown={() => {
            select(t.id);
            if (isDoubleClick(t.id)) openTaskDialog(t.id);
          }}
        >
          <title>{tip}</title>
          <path d={`M${x1},${top} H${x2} V${top + 10} L${x2 - 5},${top + 5} H${x1 + 5} L${x1},${top + 10} Z`} />
          {ts.percent > 0 && <rect className="summary-progress" x={x1} y={top + 1} width={xp - x1} height={3} />}
        </g>
      );
    }

    const names = resourceNames(t.id);
    if (ts.milestone) {
      return (
        <g key={t.id} className="task">
          <title>{tip}</title>
          <path
            className="milestone"
            d={`M${x1},${cy - MS} L${x1 + MS},${cy} L${x1},${cy + MS} L${x1 - MS},${cy} Z`}
            onPointerDown={(e) => startDrag(e, 'move', t.id)}
          />
          <text className="bar-label" x={x1 + MS + 4} y={cy + 4}>
            {formatShort(displayStart(ts, base))}{names && ` ${names}`}
          </text>
          <circle className="link-handle" cx={x1 + MS + 1} cy={cy} r={4} onPointerDown={(e) => startDrag(e, 'link', t.id)} />
        </g>
      );
    }

    // Resource days off during the task, grouped into ranges.
    const hatches: [number, number][] = [];
    if (ts.cal.hasAbsences) {
      for (let d = ts.start; d < ts.end; d++) {
        if (!base.isBaseWorking(d) || !ts.cal.isAbsent(d)) continue;
        const last = hatches[hatches.length - 1];
        if (last && last[1] === d) last[1] = d + 1;
        else hatches.push([d, d + 1]);
      }
    }

    return (
      <g key={t.id} className="task">
        <title>{tip}</title>
        <rect
          className="bar"
          x={x1}
          y={cy - BAR_H / 2}
          width={x2 - x1}
          height={BAR_H}
          rx={2}
          onPointerDown={(e) => startDrag(e, 'move', t.id)}
        />
        {ts.percent > 0 && <rect className="progress" x={x1} y={cy - 3} width={xp - x1} height={6} />}
        {hatches.map(([s, e]) => (
          <rect key={s} className="absence" x={x(s) + off} y={cy - BAR_H / 2} width={(e - s) * dw} height={BAR_H} />
        ))}
        <rect
          className="resize-handle"
          x={x2 - 4}
          y={cy - BAR_H / 2}
          width={6}
          height={BAR_H}
          onPointerDown={(e) => startDrag(e, 'resize', t.id)}
        />
        <circle className="link-handle" cx={x2 + 7} cy={cy} r={4} onPointerDown={(e) => startDrag(e, 'link', t.id)} />
        {names && <text className="bar-label" x={x2 + 14} y={cy + 4}>{names}</text>}
      </g>
    );
  }

  // --- Link rendering ---

  function anchor(ts: TaskSchedule, side: 'start' | 'end'): number {
    if (ts.milestone) return x(ts.start) + (side === 'end' ? MS : -MS);
    return x(side === 'start' ? ts.start : ts.end);
  }

  const links: ReactNode[] = [];
  rows.forEach((i, line) => {
    const t = tasks[i];
    const succ = sched.tasks.get(t.id)!;
    for (const l of t.predecessors) {
      const pred = sched.tasks.get(l.taskId);
      const predLine = lineOf.get(l.taskId);
      if (!pred || predLine === undefined) continue; // links to hidden tasks are not drawn
      const type: LinkType = l.type;
      const fromEnd = type === 'FS' || type === 'FF';
      const toStart = type === 'FS' || type === 'SS';
      const mid = predLine < line ? rowY(line) : rowY(line) + ROW_H;
      const d = linkPath(
        anchor(pred, fromEnd ? 'end' : 'start'), midY(predLine), fromEnd ? 1 : -1,
        anchor(succ, toStart ? 'start' : 'end'), midY(line), toStart ? 1 : -1,
        mid,
      );
      links.push(
        <g key={`${l.taskId}-${t.id}`} className="link">
          <title>{`${pred.row + 1} → ${i + 1} (double-click to delete)`}</title>
          <path d={d} className="link-hit" onDoubleClick={() => apply((p) => removeLink(p, l.taskId, t.id))} />
          <path d={d} className="link-line" markerEnd="url(#arrow)" />
        </g>,
      );
    }
  });

  return (
    <div className="gantt-wrap" style={{ width }}>
      <TimelineHeader tl={tl} isOff={zoom === 'day' ? (d) => !base.isBaseWorking(d) : undefined} />
      <svg
        ref={svgRef}
        className={`gantt ${drag ? `dragging-${drag.kind}` : ''}`}
        width={width}
        height={height}
        onPointerMove={(e) => drag && setDrag({ ...drag, ...pt(e) })}
        onPointerUp={endDrag}
        onPointerCancel={() => setDrag(null)}
      >
        <defs>
          <marker id="arrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
            <path d="M0,0 L7,3.5 L0,7 Z" className="arrow-head" />
          </marker>
          <pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="5" height="5" className="hatch-bg" />
            <line x1="0" y1="0" x2="0" y2="5" className="hatch-line" />
          </pattern>
        </defs>

        {/* Rows */}
        {rows.map((i, line) => (
          <rect
            key={tasks[i].id}
            className={`row-bg ${line % 2 ? 'alt' : ''} ${tasks[i].id === selectedId ? 'selected' : ''}`}
            x={0}
            y={rowY(line)}
            width={width}
            height={ROW_H}
            onPointerDown={() => select(tasks[i].id)}
          />
        ))}
        {nonWorking.map((d) => (
          <rect key={d} className="non-working" x={x(d)} y={0} width={dw} height={height} />
        ))}
        {header.bottom.map((u) => (
          <line key={u.start} className="grid" x1={x(u.start)} x2={x(u.start)} y1={0} y2={height} />
        ))}
        {today >= from && today < to && (
          <line className="today" x1={x(today)} x2={x(today)} y1={0} y2={height} />
        )}

        {links}
        {rows.map((i, line) => renderTask(sched.tasks.get(tasks[i].id)!, line))}

        {drag?.kind === 'link' && (() => {
          const ts = sched.tasks.get(drag.id)!;
          return <line className="link-ghost" x1={anchor(ts, 'end')} y1={midY(lineOf.get(drag.id) ?? 0)} x2={drag.x} y2={drag.y} />;
        })()}

      </svg>
    </div>
  );
}
