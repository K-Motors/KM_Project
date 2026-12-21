// User actions triggered by the toolbar, keyboard shortcuts and the Gantt chart.
import { openProjectFile, saveProjectFile, type OpenResult } from './io/file';
import { activeFilter } from './model/filter';
import * as ops from './model/ops';
import * as outline from './model/outline';
import { createEmptyProject } from './model/project';
import { scheduleProject } from './model/scheduler';
import type { Project } from './model/types';
import { useStore } from './store';

const state = () => useStore.getState();

/**
 * Applies a change affecting dependencies, rejecting it
 * if it introduces a circular dependency.
 */
export function applyChecked(fn: (p: Project) => Project): boolean {
  const { project, apply } = state();
  const next = fn(project);
  if (next === project) return true;
  if (scheduleProject(next).errors.length > scheduleProject(project).errors.length) {
    alert('Change rejected: it would create a circular dependency.');
    return false;
  }
  apply(() => next);
  return true;
}

/**
 * True while the Gantt rows are filtered: the actions that depend on row positions
 * (insert, indent, outdent, move) are then disabled, since neighbours may be hidden.
 */
export function isRowEditLocked(): boolean {
  const { ganttFilter, project } = state();
  return activeFilter(ganttFilter, project) !== null;
}

export function addTask(name?: string) {
  const s = state();
  if (name === undefined && isRowEditLocked()) return;
  let id = 0;
  s.apply((p) => {
    // A task typed in the empty row is appended at the end of the list.
    const r = name !== undefined ? ops.insertTask(p, null, { name }) : ops.insertTask(p, s.selectedId);
    id = r.id;
    return outline.reveal(r.project, id); // it may land in a collapsed summary task
  });
  s.select(id);
}

function withSelected(fn: (p: Project, id: number) => Project) {
  const { selectedId, apply } = state();
  if (selectedId !== null) apply((p) => fn(p, selectedId));
}

export const deleteSelected = () => {
  const { selectedId, project } = state();
  const i = project.tasks.findIndex((t) => t.id === selectedId);
  if (i < 0) return;
  if (ops.isSummary(project.tasks, i) && !confirm('Delete this summary task and all its subtasks?')) return;
  withSelected(ops.deleteTask);
  const next = project.tasks[ops.subtreeEnd(project.tasks, i)] ?? project.tasks[i - 1];
  state().select(next?.id ?? null);
};
function withSelectedRow(fn: (p: Project, id: number) => Project) {
  if (!isRowEditLocked()) withSelected(fn);
}

// The task may become a subtask of a collapsed summary task: it is expanded.
export const indentSelected = () => withSelectedRow((p, id) => outline.reveal(ops.indentTask(p, id), id));
export const outdentSelected = () => withSelectedRow(ops.outdentTask);
export const moveSelected = (dir: -1 | 1) => withSelectedRow((p, id) => ops.moveTask(p, id, dir));

// --- Outline (collapsed summary tasks) ---

export function toggleCollapsed(id: number) {
  const { project, apply } = state();
  const i = project.tasks.findIndex((t) => t.id === id);
  if (i >= 0) apply((p) => outline.setCollapsed(p, id, !outline.isCollapsed(p.tasks, i)));
}

/** Collapses the selected summary task, or else the summary task of the selected task (then selected). */
export function collapseSelected() {
  const { project, selectedId, apply, select } = state();
  const { tasks } = project;
  const i = tasks.findIndex((t) => t.id === selectedId);
  if (i < 0) return;
  const target = ops.isSummary(tasks, i) && !outline.isCollapsed(tasks, i) ? i : outline.parentIndex(tasks, i);
  if (target < 0) return;
  apply((p) => outline.setCollapsed(p, tasks[target].id, true));
  select(tasks[target].id);
}

export function expandSelected() {
  const { selectedId, apply } = state();
  if (selectedId !== null) apply((p) => outline.setCollapsed(p, selectedId, false));
}

export const collapseAll = () => state().apply((p) => outline.showToLevel(p, 1));
export const expandAll = () => state().apply(outline.expandAll);
/** Shows the outline down to `level` (1 = only the top-level tasks). */
export const showOutlineLevel = (level: number) => state().apply((p) => outline.showToLevel(p, level));

/** Opens the task information dialog for the selected task. */
export function openSelectedTask() {
  const { selectedId, project, openTaskDialog } = state();
  if (project.tasks.some((t) => t.id === selectedId)) openTaskDialog(selectedId);
}

// --- Resources ---

/** Returns false if a resource with this name already exists. */
export function addResource(name?: string): boolean {
  const s = state();
  if (name !== undefined && ops.findResourceByName(s.project, name)) {
    alert(`"${name}" already exists.`);
    return false;
  }
  let id = 0;
  s.apply((p) => {
    const r = ops.insertResource(p, name ? { name } : {});
    id = r.id;
    return r.project;
  });
  s.selectResource(id);
  return true;
}

export function deleteSelectedResource() {
  const { project, selectedResourceId, apply, selectResource } = state();
  const { resources } = project;
  const r = resources.find((r) => r.id === selectedResourceId);
  if (!r) return;
  const n = project.assignments.filter((a) => a.resourceId === r.id).length;
  if (n && !confirm(`${r.name} is assigned to ${n} task(s). Delete it and its assignments?`)) return;
  const i = resources.indexOf(r);
  apply((p) => ops.deleteResource(p, r.id));
  selectResource((resources[i + 1] ?? resources[i - 1])?.id ?? null);
}

// --- Files ---

export function confirmDiscard(): boolean {
  return !state().dirty || confirm('Unsaved changes will be lost. Continue?');
}

export function newProject() {
  if (confirmDiscard()) state().load(createEmptyProject(), null, null);
}

export async function openProject() {
  if (!confirmDiscard()) return;
  try {
    const r = await openProjectFile();
    if (r) showOpened(r);
  } catch (e) {
    alert(e instanceof Error ? e.message : String(e));
  }
}

/** Opens a file of the "Recent files" list (desktop app). */
export async function openRecent(path: string) {
  await (await import('./io/desktop')).openRecentFile(path);
}

/** Loads an opened file, with the import report for an MS Project XML file. */
export function showOpened(r: OpenResult) {
  state().load(r.project, r.handle, r.name);
  if (r.importWarnings) {
    useStore.setState({ dirty: true }); // not saved as a .kmproj file yet
    const { tasks, resources } = r.project;
    alert(
      `Imported "${r.project.name}": ${tasks.length} task(s), ${resources.length} resource(s).\n\n` +
        (r.importWarnings.length ? `Not imported exactly:\n• ${r.importWarnings.join('\n• ')}\n\n` : '') +
        'French public holidays are turned off so that dates match the original file; ' +
        'turn them on from the toolbar if needed.\n\nUse Save to store the project as a .kmproj file.',
    );
  }
}

export async function saveProject(saveAs = false) {
  const { project, fileHandle, markSaved } = state();
  try {
    const r = await saveProjectFile(project, fileHandle, saveAs);
    if (r) markSaved(r.handle, r.name);
  } catch (e) {
    alert(`Save failed: ${e instanceof Error ? e.message : String(e)}`);
  }
}
