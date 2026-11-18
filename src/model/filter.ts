// Filter of the Gantt view: which task rows are shown.
import { isoToDay } from './dates';
import { existingGroup, inGroup } from './groups';
import { displayEnd, displayStart, type Schedule } from './scheduler';
import type { ISODate, Project } from './types';

export type StatusFilter = 'all' | 'notStarted' | 'inProgress' | 'done' | 'late';

export interface TaskFilter {
  /** Part of the task name, or of one of its summary tasks (case and accents ignored). */
  text: string;
  /** Assigned resource; 'none' = tasks without resources; null = any. */
  resource: number | 'none' | null;
  /** Tasks assigned to at least one resource of this group; null = any. */
  group: string | null;
  status: StatusFilter;
  /** Tasks overlapping this period (bounds included, each one optional). */
  from: ISODate | null;
  to: ISODate | null;
}

export const NO_FILTER: TaskFilter = { text: '', resource: null, group: null, status: 'all', from: null, to: null };

/**
 * The filter actually applied to the project, or null when nothing is filtered.
 * A resource or a group that no longer exists is ignored.
 */
export function activeFilter(f: TaskFilter, project: Project): TaskFilter | null {
  const resource = typeof f.resource === 'number' && !project.resources.some((r) => r.id === f.resource) ? null : f.resource;
  const g = { ...f, text: f.text.trim(), resource, group: existingGroup(project, f.group) };
  return g.text || g.resource !== null || g.group !== null || g.status !== 'all' || g.from || g.to ? g : null;
}

const normalize = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/**
 * Indexes (in project.tasks) of the rows to show, in order.
 * Summary tasks are not tested themselves: they are shown when one of their subtasks is.
 * The name criterion also matches the subtasks of a summary task whose name matches.
 */
export function visibleRows(project: Project, sched: Schedule, filter: TaskFilter, today: number): number[] {
  const { tasks } = project;
  const f = activeFilter(filter, project);
  if (!f) return tasks.map((_, i) => i);

  const text = normalize(f.text);
  const from = f.from ? isoToDay(f.from) : -Infinity;
  const to = f.to ? isoToDay(f.to) : Infinity;
  const base = sched.baseCal;
  const groupIds = f.group === null ? null : new Set(project.resources.filter((r) => inGroup(r, f.group!)).map((r) => r.id));

  const shown = new Array<boolean>(tasks.length).fill(false);
  // Summary tasks above the current row, with whether their name (or a parent's) matches.
  const parents: { i: number; level: number; nameMatch: boolean }[] = [];

  tasks.forEach((t, i) => {
    while (parents.length && parents[parents.length - 1].level >= t.level) parents.pop();
    const nameMatch = (parents.length > 0 && parents[parents.length - 1].nameMatch) || normalize(t.name).includes(text);
    const ts = sched.tasks.get(t.id);
    if (!ts) return;
    if (ts.summary) {
      parents.push({ i, level: t.level, nameMatch });
      return;
    }

    const first = displayStart(ts, base);
    const last = displayEnd(ts, base);
    const resources = project.assignments.filter((a) => a.taskId === t.id);
    const match =
      nameMatch &&
      (f.resource === null ||
        (f.resource === 'none' ? resources.length === 0 : resources.some((a) => a.resourceId === f.resource))) &&
      (groupIds === null || resources.some((a) => groupIds.has(a.resourceId))) &&
      (f.status === 'all' ||
        (f.status === 'notStarted' && ts.percent === 0) ||
        (f.status === 'inProgress' && ts.percent > 0 && ts.percent < 100) ||
        (f.status === 'done' && ts.percent >= 100) ||
        (f.status === 'late' && ts.percent < 100 && last < today)) &&
      first <= to &&
      last >= from;

    if (match) {
      shown[i] = true;
      for (const p of parents) shown[p.i] = true;
    }
  });

  return tasks.flatMap((_, i) => (shown[i] ? [i] : []));
}
