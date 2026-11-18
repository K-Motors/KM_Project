import { useMemo } from 'react';
import { dayToISO, isoToDay, parseDate, todayDay } from '../model/dates';
import { addResource } from '../actions';
import { formatGroups, parseGroups, projectGroups } from '../model/groups';
import { findResourceByName, updateResource } from '../model/ops';
import type { Schedule } from '../model/scheduler';
import type { Absence, Resource } from '../model/types';
import { computeWorkload, formatDays } from '../model/workload';
import { useStore } from '../store';
import { Cell, DateCell } from './Cell';
import { HEADER_H, ROW_H } from './timeline';

const alertFalse = (msg: string) => (window.alert(msg), false);

function parseCapacity(text: string): number | null {
  const m = /^(\d+(?:[.,]\d+)?)\s*%?$/.exec(text.trim());
  if (!m) return null;
  const n = Math.round(parseFloat(m[1].replace(',', '.')));
  return n > 0 && n <= 1000 ? n : null;
}

export function ResourceSheet({ sched }: { sched: Schedule }) {
  const project = useStore((s) => s.project);
  const selectedId = useStore((s) => s.selectedResourceId);
  const { apply, selectResource } = useStore.getState();
  const { resources } = project;
  const base = sched.baseCal;

  // Total work over the whole project, per resource.
  const totals = useMemo(() => {
    const w = computeWorkload(project, sched, sched.start, sched.end);
    return new Map(w.resources.map((r) => [r.resource.id, r.total]));
  }, [project, sched]);

  const daysOff = (r: Resource) =>
    r.absences.reduce((n, a) => n + base.countWork(isoToDay(a.start), isoToDay(a.end) + 1), 0);

  const rename = (r: Resource, name: string) => {
    name = name.trim();
    if (!name) return alertFalse('The name cannot be empty.');
    const other = findResourceByName(project, name);
    if (other && other.id !== r.id) return alertFalse(`A resource named "${other.name}" already exists.`);
    apply((p) => updateResource(p, r.id, { name }));
  };

  const selected = resources.find((r) => r.id === selectedId);

  return (
    <div className="resource-view">
      <div className="resource-list">
        <div className="scroll">
        <div className="table resource-table">
          <div className="thead" style={{ height: HEADER_H }}>
            <div className="th num">#</div>
            <div className="th">Name</div>
            <div className="th">Groups</div>
            <div className="th">Capacity</div>
            <div className="th">Days off</div>
            <div className="th">Tasks</div>
            <div className="th">Work</div>
          </div>
          {resources.map((r, i) => {
            const focus = () => selectResource(r.id);
            return (
              <div
                key={r.id}
                className={`tr ${r.id === selectedId ? 'selected' : ''}`}
                style={{ height: ROW_H }}
                onMouseDown={focus}
              >
                <div className="cell num">{i + 1}</div>
                <Cell value={r.name} onFocus={focus} onCommit={(v) => rename(r, v)} />
                <Cell
                  value={formatGroups(r.groups)}
                  placeholder="—"
                  title="Groups (trades) of the resource, separated by ; (e.g. Mechanics;Electronics)"
                  onFocus={focus}
                  onCommit={(v) => {
                    const groups = parseGroups(v, projectGroups(project));
                    apply((p) => updateResource(p, r.id, { groups: groups.length ? groups : undefined }));
                  }}
                />
                <Cell
                  value={`${r.capacity}%`}
                  title="100% = full time, 50% = half time"
                  onFocus={focus}
                  onCommit={(v) => {
                    const capacity = parseCapacity(v);
                    if (capacity === null) return alertFalse('Invalid capacity (e.g. 100, 50%).');
                    apply((p) => updateResource(p, r.id, { capacity }));
                  }}
                />
                <Cell value={`${daysOff(r)} d`} title="Working days off" />
                <Cell value={String(project.assignments.filter((a) => a.resourceId === r.id).length)} />
                <Cell value={`${formatDays(totals.get(r.id) ?? 0)} d`} title="Total days of work" />
              </div>
            );
          })}
          <div className="tr new-row" style={{ height: ROW_H }}>
            <div className="cell num">{resources.length + 1}</div>
            <Cell value="" placeholder="New resource…" onCommit={(v) => (v.trim() ? addResource(v.trim()) : undefined)} />
          </div>
        </div>
        </div>
      </div>

      <div className="absence-panel">
        {selected ? (
          <AbsenceEditor resource={selected} />
        ) : (
          <p className="empty">Select a resource to edit its days off.</p>
        )}
      </div>
    </div>
  );
}

function AbsenceEditor({ resource }: { resource: Resource }) {
  const { apply } = useStore.getState();
  const setAbsences = (absences: Absence[]) =>
    apply((p) => updateResource(p, resource.id, { absences: [...absences].sort((a, b) => a.start.localeCompare(b.start)) }));
  const update = (i: number, patch: Partial<Absence>) => {
    const next = { ...resource.absences[i], ...patch };
    if (next.end < next.start) return alertFalse('The end cannot be before the start.');
    setAbsences(resource.absences.map((a, k) => (k === i ? next : a)));
  };
  const date = (i: number, field: 'start' | 'end') => (v: string) => {
    const d = parseDate(v);
    if (d === null) return alertFalse('Invalid date (format dd/mm/yyyy).');
    return update(i, { [field]: dayToISO(d) });
  };
  const add = () => {
    const today = dayToISO(todayDay());
    setAbsences([...resource.absences, { start: today, end: today, label: 'Days off' }]);
  };

  return (
    <>
      <div className="view-actions">
        <h2>Days off — {resource.name}</h2>
        <button onClick={add}>+ Days off</button>
      </div>
      <div className="scroll">
      {resource.absences.length === 0 ? (
        <p className="empty">No days off. Tasks assigned to {resource.name} are delayed during days off.</p>
      ) : (
        <div className="table absence-table">
          <div className="thead" style={{ height: ROW_H }}>
            <div className="th">From</div>
            <div className="th">To</div>
            <div className="th">Label</div>
            <div className="th" />
          </div>
          {resource.absences.map((a, i) => (
            <div key={i} className="tr" style={{ height: ROW_H }}>
              <DateCell day={isoToDay(a.start)} onCommit={date(i, 'start')} />
              <DateCell day={isoToDay(a.end)} onCommit={date(i, 'end')} />
              <Cell value={a.label ?? ''} onCommit={(v) => update(i, { label: v.trim() || undefined })} />
              <button
                className="icon"
                title="Delete"
                onClick={() => setAbsences(resource.absences.filter((_, k) => k !== i))}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
      </div>
    </>
  );
}
