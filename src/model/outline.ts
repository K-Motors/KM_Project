// Collapsing and expanding summary tasks (outline). The state is stored in the tasks
// (`collapsed`), so it is saved with the project.
import { isSummary } from './ops';
import type { Project, Task } from './types';

/** True for a summary task whose subtasks are hidden. A former summary task keeps no effect. */
export function isCollapsed(tasks: Task[], i: number): boolean {
  return !!tasks[i].collapsed && isSummary(tasks, i);
}

/** For each task, true when one of its summary tasks is collapsed. */
export function hiddenByCollapse(tasks: Task[]): boolean[] {
  const hidden = new Array<boolean>(tasks.length).fill(false);
  let hideBelow = Infinity; // tasks deeper than this level are hidden
  tasks.forEach((t, i) => {
    if (t.level <= hideBelow) hideBelow = Infinity;
    if (t.level > hideBelow) hidden[i] = true;
    else if (isCollapsed(tasks, i)) hideBelow = t.level;
  });
  return hidden;
}

/** Removes from `rows` (indexes in `tasks`) the tasks hidden by a collapsed summary task. */
export function withoutCollapsed(tasks: Task[], rows: number[]): number[] {
  const hidden = hiddenByCollapse(tasks);
  return rows.filter((i) => !hidden[i]);
}

/** Index of the summary task of the task at index i, or -1 at the root. */
export function parentIndex(tasks: Task[], i: number): number {
  for (let j = i - 1; j >= 0; j--) if (tasks[j].level < tasks[i].level) return j;
  return -1;
}

/** Number of levels of the outline (1 = no subtask). */
export function outlineDepth(tasks: Task[]): number {
  return tasks.reduce((max, t) => Math.max(max, t.level + 1), 0);
}

/** Sets the `collapsed` flag of the tasks for which `want` returns true or false (undefined = unchanged). */
function setFlags(p: Project, want: (t: Task, i: number) => boolean | undefined): Project {
  let changed = false;
  const tasks = p.tasks.map((t, i) => {
    const w = want(t, i);
    if (w === undefined || w === !!t.collapsed) return t;
    changed = true;
    const { collapsed: _, ...rest } = t;
    return w ? { ...rest, collapsed: true } : rest;
  });
  return changed ? { ...p, tasks } : p;
}

/** Collapses or expands a summary task (no change for another task). */
export function setCollapsed(p: Project, id: number, collapsed: boolean): Project {
  return setFlags(p, (t, i) => (t.id === id && (!collapsed || isSummary(p.tasks, i)) ? collapsed : undefined));
}

/** Expands every summary task, and clears the flag left on former summary tasks. */
export function expandAll(p: Project): Project {
  return setFlags(p, () => false);
}

/**
 * Shows the outline down to `level` (1 = only the top-level tasks):
 * summary tasks above that level are expanded, the others collapsed.
 */
export function showToLevel(p: Project, level: number): Project {
  return setFlags(p, (t, i) => (isSummary(p.tasks, i) ? t.level >= level - 1 : false));
}

/** Expands the collapsed summary tasks that hide the task, so that it is shown. */
export function reveal(p: Project, id: number): Project {
  const { tasks } = p;
  const ancestors = new Set<number>();
  for (let i = parentIndex(tasks, tasks.findIndex((t) => t.id === id)); i >= 0; i = parentIndex(tasks, i)) {
    ancestors.add(tasks[i].id);
  }
  return setFlags(p, (t) => (ancestors.has(t.id) && t.collapsed ? false : undefined));
}

/**
 * The closest task shown among the task and its summary tasks, for keeping a selection
 * on screen: `shown` holds the indexes of the rows shown. Null if none is shown.
 */
export function shownAncestor(tasks: Task[], shown: number[], id: number): number | null {
  const set = new Set(shown);
  for (let i = tasks.findIndex((t) => t.id === id); i >= 0; i = parentIndex(tasks, i)) {
    if (set.has(i)) return tasks[i].id;
  }
  return null;
}
