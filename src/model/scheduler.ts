import { WorkCalendar, type DayRange } from './calendar';
import { isoToDay } from './dates';
import type { Project } from './types';

export interface TaskSchedule {
  id: number;
  row: number;
  summary: boolean;
  milestone: boolean;
  /** Start boundary (beginning of the day). */
  start: number;
  /** End boundary (exclusive). Equal to start for a milestone. */
  end: number;
  /** Task calendar (project calendar + absences of assigned resources). */
  cal: WorkCalendar;
  /** Percent complete; rolled up from subtasks for a summary task. */
  percent: number;
}

export interface Schedule {
  tasks: Map<number, TaskSchedule>;
  start: number;
  end: number;
  errors: string[];
  baseCal: WorkCalendar;
  /** Percent complete of the whole project. */
  percent: number;
}

/** As-soon-as-possible scheduling of all tasks. */
export function scheduleProject(p: Project): Schedule {
  const base = new WorkCalendar(p.calendar);
  const tasks = p.tasks;
  const n = tasks.length;
  const projectStart = isoToDay(p.startDate);

  const rowOf = new Map(tasks.map((t, i) => [t.id, i]));
  const parent: (number | null)[] = [];
  const children: number[][] = tasks.map(() => []);
  const stack: number[] = [];
  tasks.forEach((t, i) => {
    while (stack.length && tasks[stack[stack.length - 1]].level >= t.level) stack.pop();
    const par = stack.length ? stack[stack.length - 1] : null;
    parent.push(par);
    if (par !== null) children[par].push(i);
    stack.push(i);
  });

  const absencesByResource = new Map<number, DayRange[]>(
    p.resources.map((r) => [r.id, r.absences.map((a) => [isoToDay(a.start), isoToDay(a.end)] as DayRange)]),
  );
  const cals = tasks.map((t) => {
    const abs = p.assignments
      .filter((a) => a.taskId === t.id)
      .flatMap((a) => absencesByResource.get(a.resourceId) ?? []);
    return base.withAbsences(abs);
  });

  const errors = new Set<string>();
  const state = new Uint8Array(n); // 0 = pending, 1 = in progress, 2 = done
  const result: TaskSchedule[] = new Array(n);

  function compute(i: number): TaskSchedule | null {
    if (state[i] === 2) return result[i];
    if (state[i] === 1) return null; // circular dependency
    state[i] = 1;
    const t = tasks[i];
    const cal = cals[i];
    let r: TaskSchedule;

    if (children[i].length) {
      let start = Infinity;
      let end = -Infinity;
      for (const c of children[i]) {
        const cs = compute(c);
        if (!cs) continue;
        start = Math.min(start, cs.start);
        end = Math.max(end, cs.end);
      }
      if (start === Infinity) start = end = base.nextWorking(projectStart);
      r = { id: t.id, row: i, summary: true, milestone: false, start, end, cal, percent: 0 };
    } else {
      const d = Math.max(0, t.duration);
      let lower = projectStart;
      let fromLink = false;
      if (t.constraintStart) lower = Math.max(lower, isoToDay(t.constraintStart));
      // Links on summary tasks apply to all their subtasks.
      for (let a: number | null = i; a !== null; a = parent[a]) {
        for (const l of tasks[a].predecessors) {
          const j = rowOf.get(l.taskId);
          if (j === undefined) continue;
          const pr = compute(j);
          if (!pr) {
            errors.add(`Circular dependency between tasks ${j + 1} and ${a + 1}.`);
            continue;
          }
          let b: number;
          switch (l.type) {
            case 'FS': b = base.shift(pr.end, l.lag); break;
            case 'SS': b = base.shift(pr.start, l.lag); break;
            case 'FF': b = cal.subWork(base.shift(pr.end, l.lag), d); break;
            case 'SF': b = cal.subWork(base.shift(pr.start, l.lag), d); break;
          }
          if (b > lower) {
            lower = b;
            fromLink = true;
          }
        }
      }
      // A linked milestone sits on the exact boundary (e.g. end of the predecessor's day).
      const start = d === 0 ? (fromLink ? lower : base.nextWorking(lower)) : cal.nextWorking(lower);
      r = { id: t.id, row: i, summary: false, milestone: d === 0, start, end: cal.addWork(start, d), cal, percent: 0 };
    }

    state[i] = 2;
    result[i] = r;
    return r;
  }

  for (let i = 0; i < n; i++) compute(i);

  // Percent complete roll-up, weighted by duration (as in ProjectLibre).
  // Children always follow their parent, so a backward pass sees them first.
  const weight = new Array<number>(n).fill(0);
  const done = new Array<number>(n).fill(0);
  const count = new Array<number>(n).fill(0); // leaves, for the unweighted fallback
  const sum = new Array<number>(n).fill(0); // sum of leaf percents
  for (let i = n - 1; i >= 0; i--) {
    if (!children[i].length) {
      const pct = clampPercent(tasks[i].percentComplete);
      weight[i] = Math.max(0, tasks[i].duration);
      done[i] = (weight[i] * pct) / 100;
      count[i] = 1;
      sum[i] = pct;
      result[i].percent = pct;
    } else {
      for (const c of children[i]) {
        weight[i] += weight[c];
        done[i] += done[c];
        count[i] += count[c];
        sum[i] += sum[c];
      }
      result[i].percent = rollUp(weight[i], done[i], count[i], sum[i]);
    }
  }
  const roots = tasks.map((_, i) => i).filter((i) => parent[i] === null);
  const total = (a: number[]) => roots.reduce((acc, i) => acc + a[i], 0);
  const percent = rollUp(total(weight), total(done), total(count), total(sum));

  const map = new Map<number, TaskSchedule>();
  let start = Infinity;
  let end = -Infinity;
  for (const r of result) {
    map.set(r.id, r);
    start = Math.min(start, r.start);
    end = Math.max(end, r.end);
  }
  if (start === Infinity) start = end = projectStart;
  return { tasks: map, start, end, errors: [...errors], baseCal: base, percent };
}

export function clampPercent(p: number | undefined): number {
  return Math.max(0, Math.min(100, Math.round(p ?? 0)));
}

/** Duration-weighted percent; plain average when everything is a milestone. */
function rollUp(weight: number, done: number, count: number, sum: number): number {
  if (weight > 0) return Math.round((done / weight) * 100);
  return count ? Math.round(sum / count) : 0;
}

/** Displayed day of a milestone: end of the previous working day, otherwise the day itself. */
export function milestoneDay(ts: TaskSchedule, base: WorkCalendar): number {
  return base.isBaseWorking(ts.start - 1) ? ts.start - 1 : ts.start;
}

export function displayStart(ts: TaskSchedule, base: WorkCalendar): number {
  return ts.milestone ? milestoneDay(ts, base) : ts.start;
}

export function displayEnd(ts: TaskSchedule, base: WorkCalendar): number {
  return ts.milestone ? milestoneDay(ts, base) : ts.end - 1;
}
