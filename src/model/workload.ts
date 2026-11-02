// Resource workload: how many days of work each resource has, day by day,
// compared with what it can do (its capacity, minus non-working days and days off).
import { WorkCalendar, type DayRange } from './calendar';
import { isoToDay } from './dates';
import type { Schedule } from './scheduler';
import type { Project, Resource } from './types';

/** Tolerance so that rounding (e.g. 3 × 33%) is not reported as an overload. */
const EPSILON = 1e-6;

export interface TaskLoad {
  taskId: number;
  /** Days of work per day, indexed from `from`. */
  load: Float64Array;
  /** Total days of work on the whole task. */
  total: number;
}

export interface ResourceLoad {
  resource: Resource;
  /** Resource calendar: project calendar minus its days off. */
  cal: WorkCalendar;
  /** Days of work per day, indexed from `from`. */
  load: Float64Array;
  /** Days of work the resource can do per day, indexed from `from`. */
  capacity: Float64Array;
  tasks: TaskLoad[];
  /** Total days of work over the whole project. */
  total: number;
}

export interface Workload {
  from: number;
  to: number;
  resources: ResourceLoad[];
}

export function absenceRanges(r: Resource): DayRange[] {
  return r.absences.map((a) => [isoToDay(a.start), isoToDay(a.end)]);
}

/**
 * Computes the daily load of every resource over [from, to).
 * A resource assigned at u% to a task works u/100 day on each working day of the task.
 */
export function computeWorkload(p: Project, sched: Schedule, from: number, to: number): Workload {
  const n = Math.max(0, to - from);
  const resources = p.resources.map((resource): ResourceLoad => {
    const cal = sched.baseCal.withAbsences(absenceRanges(resource));
    const capacity = new Float64Array(n);
    for (let k = 0; k < n; k++) if (cal.isWorking(from + k)) capacity[k] = resource.capacity / 100;
    return { resource, cal, load: new Float64Array(n), capacity, tasks: [], total: 0 };
  });
  const byId = new Map(resources.map((r) => [r.resource.id, r]));

  // Assignments in task order, so that the tasks of a resource are listed as in the Gantt.
  const row = (taskId: number) => sched.tasks.get(taskId)?.row ?? Infinity;
  const assignments = [...p.assignments].sort((a, b) => row(a.taskId) - row(b.taskId));

  for (const a of assignments) {
    const rl = byId.get(a.resourceId);
    const ts = sched.tasks.get(a.taskId);
    if (!rl || !ts || ts.summary || ts.milestone) continue;
    const perDay = a.units / 100;
    const load = new Float64Array(n);
    let total = 0;
    for (let d = ts.start; d < ts.end; d++) {
      if (!ts.cal.isWorking(d)) continue;
      total += perDay;
      const k = d - from;
      if (k >= 0 && k < n) {
        load[k] += perDay;
        rl.load[k] += perDay;
      }
    }
    rl.tasks.push({ taskId: a.taskId, load, total });
    rl.total += total;
  }
  return { from, to, resources };
}

export interface PeriodLoad {
  load: number;
  capacity: number;
  /** True if at least one day of the period is overloaded. */
  overloaded: boolean;
}

/** Sums daily values over [start, end). */
export function periodLoad(w: Workload, rl: ResourceLoad, start: number, end: number): PeriodLoad {
  let load = 0;
  let capacity = 0;
  let overloaded = false;
  for (let d = Math.max(start, w.from); d < Math.min(end, w.to); d++) {
    const k = d - w.from;
    load += rl.load[k];
    capacity += rl.capacity[k];
    if (rl.load[k] > rl.capacity[k] + EPSILON) overloaded = true;
  }
  return { load, capacity, overloaded };
}

export function sumLoad(w: Workload, load: Float64Array, start: number, end: number): number {
  let s = 0;
  for (let d = Math.max(start, w.from); d < Math.min(end, w.to); d++) s += load[d - w.from];
  return s;
}

/** Days with one decimal, without a trailing ".0" (e.g. 4.5, 3). */
export function formatDays(days: number): string {
  return String(Math.round(days * 10) / 10);
}
