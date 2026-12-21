// Pure project operations: each function returns a new project
// (or the same object if nothing changes, which avoids a useless undo history entry).
import type { Assignment, Link, LinkType, Project, Resource, Task } from './types';

/** End index (exclusive) of the subtree of the task at index i. */
export function subtreeEnd(tasks: Task[], i: number): number {
  let j = i + 1;
  while (j < tasks.length && tasks[j].level > tasks[i].level) j++;
  return j;
}

export function isSummary(tasks: Task[], i: number): boolean {
  return i + 1 < tasks.length && tasks[i + 1].level > tasks[i].level;
}

/** Prevents level jumps (e.g. level 3 directly below a level 0). */
function normalizeLevels(tasks: Task[]): Task[] {
  let prev = -1;
  return tasks.map((t) => {
    const level = Math.max(0, Math.min(t.level, prev + 1));
    prev = level;
    return level === t.level ? t : { ...t, level };
  });
}

const indexOf = (p: Project, id: number) => p.tasks.findIndex((t) => t.id === id);

export function insertTask(
  p: Project,
  afterId: number | null,
  init: Partial<Omit<Task, 'id'>> = {},
): { project: Project; id: number } {
  const id = p.nextId;
  const tasks = [...p.tasks];
  const i = afterId === null ? -1 : indexOf(p, afterId);
  let idx: number;
  let level: number;
  if (i < 0) {
    idx = tasks.length;
    level = tasks.length ? tasks[tasks.length - 1].level : 0;
  } else {
    idx = i + 1;
    level = isSummary(tasks, i) ? tasks[i].level + 1 : tasks[i].level;
  }
  tasks.splice(idx, 0, { id, name: 'New task', level, duration: 1, predecessors: [], ...init });
  return { project: { ...p, tasks, nextId: id + 1 }, id };
}

/** Deletes the task, its subtasks, and the related links and assignments. */
export function deleteTask(p: Project, id: number): Project {
  const i = indexOf(p, id);
  if (i < 0) return p;
  const removed = new Set(p.tasks.slice(i, subtreeEnd(p.tasks, i)).map((t) => t.id));
  const tasks = p.tasks
    .filter((t) => !removed.has(t.id))
    .map((t) =>
      t.predecessors.some((l) => removed.has(l.taskId))
        ? { ...t, predecessors: t.predecessors.filter((l) => !removed.has(l.taskId)) }
        : t,
    );
  return {
    ...p,
    tasks: normalizeLevels(tasks),
    assignments: p.assignments.filter((a) => !removed.has(a.taskId)),
  };
}

export function updateTask(p: Project, id: number, patch: Partial<Omit<Task, 'id'>>): Project {
  return { ...p, tasks: p.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) };
}

function shiftLevel(p: Project, id: number, delta: number): Project {
  const i = indexOf(p, id);
  const e = subtreeEnd(p.tasks, i);
  return {
    ...p,
    tasks: normalizeLevels(p.tasks.map((t, k) => (k >= i && k < e ? { ...t, level: t.level + delta } : t))),
  };
}

export function indentTask(p: Project, id: number): Project {
  const i = indexOf(p, id);
  if (i <= 0 || p.tasks[i - 1].level < p.tasks[i].level) return p;
  return shiftLevel(p, id, 1);
}

export function outdentTask(p: Project, id: number): Project {
  const i = indexOf(p, id);
  if (i < 0 || p.tasks[i].level === 0) return p;
  return shiftLevel(p, id, -1);
}

/** Moves the task (with its subtasks) before/after its sibling of the same level. */
export function moveTask(p: Project, id: number, dir: -1 | 1): Project {
  const t = p.tasks;
  const i = indexOf(p, id);
  if (i < 0) return p;
  const e = subtreeEnd(t, i);
  const level = t[i].level;
  if (dir < 0) {
    let j = i - 1;
    while (j >= 0 && t[j].level > level) j--;
    if (j < 0 || t[j].level !== level) return p;
    return { ...p, tasks: [...t.slice(0, j), ...t.slice(i, e), ...t.slice(j, i), ...t.slice(e)] };
  }
  if (e >= t.length || t[e].level !== level) return p;
  const e2 = subtreeEnd(t, e);
  return { ...p, tasks: [...t.slice(0, i), ...t.slice(e, e2), ...t.slice(i, e), ...t.slice(e2)] };
}

/**
 * Plans a drag-and-drop of a task (with its subtasks) into the gap before row `gap`
 * (0 = top, tasks.length = bottom). Returns null when the drop would change nothing
 * or lands inside the dragged subtree.
 *
 * The block takes the level of the row above, or becomes the first child
 * when dropped right below a summary task.
 *
 * `hidden` (per index in `tasks`) marks the tasks hidden in a collapsed summary task:
 * the row above is then the last one shown, so a block dropped below a collapsed summary
 * task becomes its sibling, not a hidden subtask.
 */
export function planMove(
  tasks: Task[],
  id: number,
  gap: number,
  hidden?: boolean[],
): { from: number; to: number; level: number } | null {
  const i = tasks.findIndex((t) => t.id === id);
  if (i < 0) return null;
  const e = subtreeEnd(tasks, i);
  if (gap >= i && gap <= e) return null;
  const rest = [...tasks.slice(0, i), ...tasks.slice(e)];
  const to = gap > i ? gap - (e - i) : gap;
  // Index in `tasks` of rest[k].
  const orig = (k: number) => (k < i ? k : k + (e - i));
  let above = to - 1;
  while (hidden && above >= 0 && hidden[orig(above)]) above--;
  const prev = rest[above];
  const next = rest[to];
  const level = !prev ? 0 : next && next.level > prev.level ? next.level : prev.level;
  return { from: i, to, level };
}

export function moveTaskTo(p: Project, id: number, gap: number, hidden?: boolean[]): Project {
  const plan = planMove(p.tasks, id, gap, hidden);
  if (!plan) return p;
  const { from, to, level } = plan;
  const e = subtreeEnd(p.tasks, from);
  const delta = level - p.tasks[from].level;
  const block = p.tasks.slice(from, e).map((t) => (delta ? { ...t, level: t.level + delta } : t));
  const rest = [...p.tasks.slice(0, from), ...p.tasks.slice(e)];
  return { ...p, tasks: normalizeLevels([...rest.slice(0, to), ...block, ...rest.slice(to)]) };
}

export function addLink(p: Project, fromId: number, toId: number, type: LinkType = 'FS', lag = 0): Project {
  if (fromId === toId) return p;
  const to = p.tasks.find((t) => t.id === toId);
  if (!to || to.predecessors.some((l) => l.taskId === fromId)) return p;
  return updateTask(p, toId, { predecessors: [...to.predecessors, { taskId: fromId, type, lag }] });
}

export function removeLink(p: Project, fromId: number, toId: number): Project {
  const to = p.tasks.find((t) => t.id === toId);
  if (!to) return p;
  return updateTask(p, toId, { predecessors: to.predecessors.filter((l) => l.taskId !== fromId) });
}

export function setPredecessors(p: Project, id: number, predecessors: Link[]): Project {
  return updateTask(p, id, { predecessors });
}

// --- Resources ---

export function insertResource(p: Project, init: Partial<Omit<Resource, 'id'>> = {}): { project: Project; id: number } {
  const id = p.nextId;
  const resource: Resource = { id, name: `Resource ${id}`, capacity: 100, absences: [], ...init };
  return { project: { ...p, resources: [...p.resources, resource], nextId: id + 1 }, id };
}

export function updateResource(p: Project, id: number, patch: Partial<Omit<Resource, 'id'>>): Project {
  return { ...p, resources: p.resources.map((r) => (r.id === id ? { ...r, ...patch } : r)) };
}

/** Deletes the resource and its assignments. */
export function deleteResource(p: Project, id: number): Project {
  return {
    ...p,
    resources: p.resources.filter((r) => r.id !== id),
    assignments: p.assignments.filter((a) => a.resourceId !== id),
  };
}

export function findResourceByName(p: Project, name: string): Resource | undefined {
  const key = name.trim().toLowerCase();
  return p.resources.find((r) => r.name.trim().toLowerCase() === key);
}

/**
 * Replaces the resources assigned to a task, given by name.
 * Resources that do not exist yet are created.
 */
export function setTaskResources(p: Project, taskId: number, entries: { name: string; units: number }[]): Project {
  let project = p;
  const assignments: Assignment[] = [];
  for (const { name, units } of entries) {
    let id = findResourceByName(project, name)?.id;
    if (id === undefined) ({ project, id } = insertResource(project, { name: name.trim() }));
    assignments.push({ taskId, resourceId: id, units });
  }
  return { ...project, assignments: [...project.assignments.filter((a) => a.taskId !== taskId), ...assignments] };
}
