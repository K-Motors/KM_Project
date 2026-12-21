import { useEffect, useMemo, useRef, type RefObject } from 'react';
import * as actions from './actions';
import { GanttView } from './components/GanttView';
import { HelpDialog } from './components/HelpDialog';
import { isDesktop } from './io/file';
import { ResourceSheet } from './components/ResourceSheet';
import { TaskDialog } from './components/TaskDialog';
import { Toolbar } from './components/Toolbar';
import { WorkloadView } from './components/WorkloadView';
import { formatDay, todayDay } from './model/dates';
import { visibleRows } from './model/filter';
import { shownAncestor, withoutCollapsed } from './model/outline';
import { scheduleProject } from './model/scheduler';
import { useStore } from './store';
import { windowTitle } from './version';

function isEditing(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && /^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName);
}

/** `rows`: indexes of the task rows shown in the Gantt view (filter and collapsed summary tasks applied). */
function useShortcuts(rows: RefObject<number[]>) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useStore.getState();
      const ctrl = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (s.taskDialogId !== null) {
        return; // the dialog handles its own keys (Enter, Esc)
      } else if (e.key === 'F1') {
        e.preventDefault();
        s.setHelpOpen(true);
      } else if (ctrl && key === 's') {
        e.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur(); // commits the cell being edited
        actions.saveProject(e.shiftKey);
      } else if (ctrl && key === 'o') {
        e.preventDefault();
        actions.openProject();
      } else if (isEditing(e.target)) {
        return; // let the field handle undo / delete natively
      } else if (ctrl && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) s.redo();
        else s.undo();
      } else if (ctrl && key === 'y') {
        e.preventDefault();
        s.redo();
      } else if (s.view !== 'gantt') {
        return; // the shortcuts below act on tasks
      } else if (e.key === 'Enter' && e.shiftKey) {
        actions.openSelectedTask();
      } else if (e.key === 'Insert') {
        actions.addTask();
      } else if (e.key === 'Delete') {
        actions.deleteSelected();
      } else if (e.altKey && e.shiftKey && e.key === 'ArrowRight') {
        actions.indentSelected();
      } else if (e.altKey && e.shiftKey && e.key === 'ArrowLeft') {
        actions.outdentSelected();
      } else if (e.altKey && e.shiftKey && e.key === 'ArrowUp') {
        actions.moveSelected(-1);
      } else if (e.altKey && e.shiftKey && e.key === 'ArrowDown') {
        actions.moveSelected(1);
      } else if (e.altKey && !e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault(); // Alt+← is also the browser's "Back"
        if (e.key === 'ArrowLeft') actions.collapseSelected();
        else actions.expandSelected();
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        // Moves through the rows shown, skipping those hidden by the filter or a collapsed summary task.
        const { tasks } = s.project;
        const shown = rows.current;
        const i = shown.findIndex((r) => tasks[r]?.id === s.selectedId);
        const next = tasks[shown[e.key === 'ArrowUp' ? Math.max(0, i - 1) : Math.min(shown.length - 1, i + 1)]];
        if (next) {
          e.preventDefault();
          s.select(next.id);
        }
      }
    };
    const onUnload = (e: BeforeUnloadEvent) => {
      // The desktop app asks for confirmation itself (see io/desktop.ts).
      if (useStore.getState().dirty && !isDesktop) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, []);
}

/** Offers to restore unsaved work found in the emergency backup at startup. */
function RecoveryBanner() {
  const recovery = useStore((s) => s.recovery);
  if (!recovery) return null;
  const { project, fileName, savedAt } = recovery;
  const when = new Date(savedAt).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' });
  const restore = () => {
    const s = useStore.getState();
    if (s.dirty && !confirm('Your current changes will be replaced by the recovered work. Continue?')) return;
    s.restoreRecovery();
  };
  return (
    <div className="banner recovery">
      <span>
        Unsaved work from <b>{when}</b> was found: <b>{fileName ?? project.name}</b> ({project.tasks.length} task(s)).
      </span>
      <button onClick={restore}>Restore</button>
      <button onClick={() => useStore.getState().discardRecovery()}>Discard</button>
    </div>
  );
}

export function App() {
  const project = useStore((s) => s.project);
  const fileName = useStore((s) => s.fileName);
  const dirty = useStore((s) => s.dirty);
  const view = useStore((s) => s.view);
  const ganttFilter = useStore((s) => s.ganttFilter);
  const selectedId = useStore((s) => s.selectedId);
  const sched = useMemo(() => scheduleProject(project), [project]);
  const filteredRows = useMemo(() => visibleRows(project, sched, ganttFilter, todayDay()), [project, sched, ganttFilter]);
  const rows = useMemo(() => withoutCollapsed(project.tasks, filteredRows), [project.tasks, filteredRows]);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const someHidden = rows.length < project.tasks.length;

  useShortcuts(rowsRef);
  // A hidden task is not left selected, so that Delete or Info… never act on an invisible task:
  // the selection goes to its collapsed summary task, or is cleared if the filter hides it.
  useEffect(() => {
    if (selectedId === null || rows.some((r) => project.tasks[r].id === selectedId)) return;
    const collapsed = filteredRows.some((r) => project.tasks[r].id === selectedId);
    useStore.getState().select(collapsed ? shownAncestor(project.tasks, rows, selectedId) : null);
  }, [rows, filteredRows, selectedId, project.tasks]);
  useEffect(() => {
    document.title = windowTitle(fileName ?? project.name, dirty);
  }, [dirty, fileName, project.name]);

  return (
    <div className="app">
      <Toolbar />
      <RecoveryBanner />
      {sched.errors.length > 0 && (
        <div className="banner">{sched.errors.map((e) => <div key={e}>⚠ {e}</div>)}</div>
      )}
      <main className="main">
        {view === 'gantt' && <GanttView sched={sched} rows={rows} />}
        {view === 'resources' && <ResourceSheet sched={sched} />}
        {view === 'workload' && <WorkloadView sched={sched} />}
      </main>
      <footer className="statusbar">
        <span>{fileName ? `${fileName}${dirty ? ' (modified)' : ''}` : dirty ? 'Not saved' : 'New file'}</span>
        <span>
          {project.tasks.length} task(s){someHidden && ` (${rows.length} shown)`} · {project.resources.length} resource(s) · from {formatDay(sched.start)} to{' '}
          {formatDay(sched.end - 1)} · {sched.baseCal.countWork(sched.start, sched.end)} working days ·{' '}
          {sched.percent}% complete
        </span>
      </footer>
      <HelpDialog />
      <TaskDialog sched={sched} />
    </div>
  );
}
