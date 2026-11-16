// Editing all the fields of a task at once (task information dialog).
import { dayToISO, isoToDay } from './dates';
import { formatAssignments, formatDuration, formatPercent, formatPredecessors, parseAssignments, parseDuration, parsePercent, parsePredecessors } from './format';
import { findResourceByName, setPredecessors, setTaskResources, updateTask } from './ops';
import { displayEnd, displayStart, scheduleProject, type Schedule } from './scheduler';
import type { Project } from './types';

/** Fields of the dialog, as typed by the user. Dates are ISO ("" = empty). */
export interface TaskDraft {
  name: string;
  duration: string;
  start: string;
  finish: string;
  percent: string;
  predecessors: string;
  resources: string;
  notes: string;
}

export function taskDraft(p: Project, sched: Schedule, id: number): TaskDraft | null {
  const t = p.tasks.find((t) => t.id === id);
  const ts = sched.tasks.get(id);
  if (!t || !ts) return null;
  return {
    name: t.name,
    duration: formatDuration(ts.summary ? sched.baseCal.countWork(ts.start, ts.end) : t.duration),
    start: dayToISO(displayStart(ts, sched.baseCal)),
    finish: dayToISO(displayEnd(ts, sched.baseCal)),
    percent: formatPercent(ts.percent),
    predecessors: formatPredecessors(t.predecessors, p.tasks),
    resources: formatAssignments(id, p.assignments, p.resources),
    notes: t.notes ?? '',
  };
}

/** Names typed in the resources field that do not match an existing resource. */
export function unknownResources(p: Project, resources: string): string[] {
  const entries = parseAssignments(resources);
  if (typeof entries === 'string') return [];
  return entries.filter((e) => !findResourceByName(p, e.name)).map((e) => e.name);
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Applies the fields changed between `initial` and `draft` to the task.
 * Returns the new project, or an error message (nothing is applied then).
 * Fields computed from the subtasks of a summary task are ignored.
 */
export function applyTaskDraft(p: Project, id: number, initial: TaskDraft, draft: TaskDraft): Project | string {
  const before = scheduleProject(p);
  const ts = before.tasks.get(id);
  if (!ts) return 'This task no longer exists.';
  const changed = (k: keyof TaskDraft) => draft[k] !== initial[k];
  const editable = (k: keyof TaskDraft) => changed(k) && !ts.summary;
  let next = p;

  if (changed('name')) next = updateTask(next, id, { name: draft.name.trim() });
  if (changed('notes')) next = updateTask(next, id, { notes: draft.notes.trim() ? draft.notes.trimEnd() : undefined });

  if (editable('percent')) {
    const pct = parsePercent(draft.percent);
    if (pct === null) return 'Invalid percentage (0 to 100).';
    next = updateTask(next, id, { percentComplete: pct || undefined });
  }
  if (editable('duration')) {
    const d = parseDuration(draft.duration);
    if (d === null) return 'Invalid duration (e.g. 5, 5d, 2w).';
    next = updateTask(next, id, { duration: d });
  }
  if (editable('start')) {
    if (draft.start && !ISO.test(draft.start)) return 'Invalid start date.';
    next = updateTask(next, id, { constraintStart: draft.start || undefined });
  }
  if (changed('predecessors')) {
    const links = parsePredecessors(draft.predecessors, p.tasks, id);
    if (typeof links === 'string') return links;
    next = setPredecessors(next, id, links);
  }
  if (editable('resources')) {
    const entries = parseAssignments(draft.resources);
    if (typeof entries === 'string') return entries;
    next = setTaskResources(next, id, entries);
  }

  const after = scheduleProject(next);
  if (after.errors.length > before.errors.length) return 'Change rejected: it would create a circular dependency.';

  // The finish is applied last, from the start resulting from the other changes.
  if (editable('finish') && !ts.milestone) {
    if (!ISO.test(draft.finish)) return 'Invalid finish date.';
    const nts = after.tasks.get(id)!;
    const d = isoToDay(draft.finish);
    if (d < nts.start) return 'The finish cannot be before the start.';
    next = updateTask(next, id, { duration: Math.max(1, nts.cal.countWork(nts.start, d + 1)) });
  }
  return next;
}
