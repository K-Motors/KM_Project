import { useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { addTask, applyChecked, toggleCollapsed } from '../actions';
import { dayToISO, formatDay, parseDate } from '../model/dates';
import { activeFilter } from '../model/filter';
import { formatAssignments, formatDuration, formatPercent, formatPredecessors, parseAssignments, parseDuration, parsePercent, parsePredecessors } from '../model/format';
import { findResourceByName, isSummary, moveTaskTo, planMove, setPredecessors, setTaskResources, subtreeEnd, updateTask } from '../model/ops';
import { hiddenByCollapse, isCollapsed } from '../model/outline';
import { displayEnd, displayStart, type Schedule } from '../model/scheduler';
import { useStore } from '../store';
import { Cell, DateCell } from './Cell';
import { useDoubleClick } from './doubleClick';
import { HEADER_H, ROW_H } from './timeline';

/** `rows`: indexes of the tasks to show (filter and collapsed summary tasks applied). */
export function TaskTable({ sched, rows }: { sched: Schedule; rows: number[] }) {
  const project = useStore((s) => s.project);
  const selectedId = useStore((s) => s.selectedId);
  // While filtered, rows cannot be dragged nor added: their neighbours may be hidden.
  const filtered = useStore((s) => activeFilter(s.ganttFilter, s.project) !== null);
  const { apply, select, openTaskDialog } = useStore.getState();
  const { tasks } = project;
  const base = sched.baseCal;
  const tableRef = useRef<HTMLDivElement>(null);
  /** `gap`: drop position among the rows shown (0 = above the first one). */
  const [rowDrag, setRowDrag] = useState<{ id: number; gap: number } | null>(null);
  const isDoubleClick = useDoubleClick();
  // Rows hidden in collapsed summary tasks: a gap between two rows shown lies after them.
  const hidden = hiddenByCollapse(tasks);
  const taskGap = (gap: number) => (gap < rows.length ? rows[gap] : tasks.length);
  const resourceNames = project.resources.map((r) => r.name);

  // --- Row drag and drop (grab a row by its number) ---

  const startRowDrag = (e: RPointerEvent, id: number) => {
    if (e.button !== 0) return;
    e.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur(); // commits the cell being edited
    select(id);
    if (isDoubleClick(id)) return openTaskDialog(id);
    if (filtered) return;
    const y0 = e.clientY;
    let active = false;
    const gapAt = (clientY: number) => {
      const top = tableRef.current!.getBoundingClientRect().top + HEADER_H;
      return Math.max(0, Math.min(rows.length, Math.round((clientY - top) / ROW_H)));
    };
    // Scrolls the pane when the pointer nears its top or bottom edge.
    const autoScroll = (clientY: number) => {
      const pane = tableRef.current!.parentElement!;
      const r = pane.getBoundingClientRect();
      if (clientY < r.top + HEADER_H + 20) pane.scrollTop -= 20;
      else if (clientY > r.bottom - 20) pane.scrollTop += 20;
    };
    const move = (ev: PointerEvent) => {
      if (!active && Math.abs(ev.clientY - y0) < 4) return; // a simple click only selects
      active = true;
      autoScroll(ev.clientY);
      setRowDrag({ id, gap: gapAt(ev.clientY) });
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setRowDrag(null);
      if (active) applyChecked((p) => moveTaskTo(p, id, taskGap(gapAt(ev.clientY)), hidden));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const dragFrom = rowDrag ? tasks.findIndex((t) => t.id === rowDrag.id) : -1;
  const dragEnd = dragFrom >= 0 ? subtreeEnd(tasks, dragFrom) : -1;
  const plan = rowDrag && planMove(tasks, rowDrag.id, taskGap(rowDrag.gap), hidden);

  return (
    <div className={`table ${rowDrag ? 'row-dragging' : ''}`} ref={tableRef}>
      <div className="thead" style={{ height: HEADER_H }}>
        <div className="th num">#</div>
        <div className="th">Name</div>
        <div className="th">Duration</div>
        <div className="th">Start</div>
        <div className="th">Finish</div>
        <div className="th">% Done</div>
        <div className="th">Predecessors</div>
        <div className="th">Resources</div>
      </div>

      {rows.map((i) => {
        const t = tasks[i];
        const ts = sched.tasks.get(t.id)!;
        const start = displayStart(ts, base);
        const end = displayEnd(ts, base);
        const focus = () => select(t.id);
        const alert = (msg: string) => (window.alert(msg), false);
        return (
          <div
            key={t.id}
            className={`tr ${t.id === selectedId ? 'selected' : ''} ${ts.summary ? 'summary' : ''} ${i >= dragFrom && i < dragEnd ? 'dragged' : ''}`}
            style={{ height: ROW_H }}
            onMouseDown={focus}
          >
            <div
              className="cell num grip"
              title={`${t.notes ? `${preview(t.notes)}\n\n` : ''}${filtered ? 'Clear the filter to move the task' : 'Drag to move the task'}, double-click to edit it`}
              onPointerDown={(e) => startRowDrag(e, t.id)}
            >
              {i + 1}
              {t.notes && (
                <svg className="note-icon" width="9" height="10" viewBox="0 0 9 10" aria-label="Has notes">
                  <path d="M0.5,0.5 H6 L8.5,3 V9.5 H0.5 Z M2,4 H7 M2,6 H7 M2,8 H5" />
                </svg>
              )}
            </div>
            <div className="cell name-cell" style={{ paddingLeft: t.level * 16 }}>
              {isSummary(tasks, i) ? (
                <button
                  className="outline-toggle"
                  tabIndex={-1}
                  aria-expanded={!isCollapsed(tasks, i)}
                  title={isCollapsed(tasks, i) ? 'Show the subtasks (Alt+→)' : 'Hide the subtasks (Alt+←)'}
                  onClick={() => toggleCollapsed(t.id)}
                >
                  {isCollapsed(tasks, i) ? '▸' : '▾'}
                </button>
              ) : (
                <span className="outline-toggle" />
              )}
              <Cell value={t.name} onFocus={focus} onCommit={(v) => apply((p) => updateTask(p, t.id, { name: v }))} />
            </div>
            {ts.summary ? (
              <Cell value={formatDuration(base.countWork(ts.start, ts.end))} />
            ) : (
              <Cell
                value={formatDuration(t.duration)}
                onFocus={focus}
                onCommit={(v) => {
                  const d = parseDuration(v);
                  if (d === null) return alert('Invalid duration (e.g. 5, 5d, 2w).');
                  apply((p) => updateTask(p, t.id, { duration: d }));
                }}
              />
            )}
            {ts.summary ? (
              <Cell value={formatDay(start)} />
            ) : (
              <DateCell
                day={start}
                className={t.constraintStart ? 'constrained' : ''}
                title={t.constraintStart ? `Start no earlier than ${formatDay(parseDate(t.constraintStart)!)} (clear to remove)` : undefined}
                onFocus={focus}
                onCommit={(v) => {
                  if (!v.trim()) return void apply((p) => updateTask(p, t.id, { constraintStart: undefined }));
                  const d = parseDate(v);
                  if (d === null) return alert('Invalid date (format dd/mm/yyyy).');
                  apply((p) => updateTask(p, t.id, { constraintStart: dayToISO(d) }));
                }}
              />
            )}
            {ts.summary || ts.milestone ? (
              <Cell value={formatDay(end)} />
            ) : (
              <DateCell
                day={end}
                onFocus={focus}
                onCommit={(v) => {
                  const d = parseDate(v);
                  if (d === null) return alert('Invalid date (format dd/mm/yyyy).');
                  if (d < ts.start) return alert('The finish cannot be before the start.');
                  apply((p) => updateTask(p, t.id, { duration: Math.max(1, ts.cal.countWork(ts.start, d + 1)) }));
                }}
              />
            )}
            {ts.summary ? (
              <Cell value={formatPercent(ts.percent)} />
            ) : (
              <Cell
                value={formatPercent(ts.percent)}
                onFocus={focus}
                onCommit={(v) => {
                  const pct = parsePercent(v);
                  if (pct === null) return alert('Invalid percentage (0 to 100).');
                  apply((p) => updateTask(p, t.id, { percentComplete: pct || undefined }));
                }}
              />
            )}
            <Cell
              value={formatPredecessors(t.predecessors, tasks)}
              onFocus={focus}
              onCommit={(v) => {
                const links = parsePredecessors(v, tasks, t.id);
                if (typeof links === 'string') return alert(links);
                return applyChecked((p) => setPredecessors(p, t.id, links));
              }}
            />
            {ts.summary ? (
              <Cell value="" title="Summary tasks cannot have resources" />
            ) : (
              <Cell
                value={formatAssignments(t.id, project.assignments, project.resources)}
                title="E.g. Alice;Bob[50%]"
                resourceNames={resourceNames}
                onFocus={focus}
                onCommit={(v) => {
                  const entries = parseAssignments(v);
                  if (typeof entries === 'string') return alert(entries);
                  const unknown = entries.filter((e) => !findResourceByName(project, e.name)).map((e) => e.name);
                  if (unknown.length && !confirm(`Create the resource(s): ${unknown.join(', ')}?`)) return false;
                  apply((p) => setTaskResources(p, t.id, entries));
                }}
              />
            )}
          </div>
        );
      })}

      {rowDrag && plan && (
        <div className="drop-line" style={{ top: HEADER_H + rowDrag.gap * ROW_H - 1, left: 40 + plan.level * 16 }} />
      )}

      {filtered ? (
        <div className="tr filter-info" style={{ height: ROW_H }}>
          {rows.length ? `${rows.length} of ${tasks.length} task(s) shown` : 'No task matches the filter'}
        </div>
      ) : (
        <div className="tr new-row" style={{ height: ROW_H }}>
          <div className="cell num">{tasks.length + 1}</div>
          <Cell value="" placeholder="New task…" onCommit={(v) => void (v.trim() && addTask(v.trim()))} />
        </div>
      )}
    </div>
  );
}

/** Beginning of the notes, for the row tooltip. */
function preview(notes: string): string {
  return notes.length > 300 ? `${notes.slice(0, 300)}…` : notes;
}
