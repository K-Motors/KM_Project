import { useEffect, useRef, useState } from 'react';
import * as actions from '../actions';
import { isDesktop } from '../io/file';
import { useRecentFiles } from '../io/recent';
import { useStore, type View, type Zoom } from '../store';
import { useTheme, type Theme } from '../theme';

const VIEWS: [View, string][] = [
  ['gantt', 'Gantt'],
  ['resources', 'Resources'],
  ['workload', 'Workload'],
];

const FILE_ITEMS: [string, string, () => void][] = [
  ['New', '', actions.newProject],
  ['Open…', 'Ctrl+O', actions.openProject],
  ['Save', 'Ctrl+S', () => actions.saveProject()],
  ['Save as…', 'Ctrl+Shift+S', () => actions.saveProject(true)],
];

/** "File" drop-down menu: closes on item click, outside click or Escape. */
function FileMenu() {
  const [open, setOpen] = useState(false);
  const recent = useRecentFiles((s) => s.files);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="menu" ref={ref}>
      <button className={open ? 'active' : ''} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        File ▾
      </button>
      {open && (
        <div className="menu-items" role="menu">
          {FILE_ITEMS.map(([label, shortcut, run]) => (
            <button
              key={label}
              role="menuitem"
              onClick={() => {
                setOpen(false);
                run();
              }}
            >
              <span>{label}</span>
              <kbd>{shortcut}</kbd>
            </button>
          ))}
          {isDesktop && (
            <>
              <div className="menu-separator" role="separator" />
              <div className="menu-heading">Recent files</div>
              {recent.length === 0 && <div className="menu-empty">None</div>}
              {recent.map((f) => (
                <button
                  key={f.path}
                  role="menuitem"
                  title={f.path}
                  onClick={() => {
                    setOpen(false);
                    void actions.openRecent(f.path);
                  }}
                >
                  <span className="menu-file">{f.name}</span>
                </button>
              ))}
              {recent.length > 0 && (
                <button role="menuitem" className="menu-minor" onClick={() => useRecentFiles.getState().clear()}>
                  <span>Clear recent files</span>
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function Toolbar() {
  const project = useStore((s) => s.project);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const view = useStore((s) => s.view);
  const { apply, undo, redo, setHelpOpen, setView } = useStore.getState();
  const [theme, setTheme] = useTheme();

  return (
    <header className="toolbar">
      <div className="toolbar-row">
        <div className="group">
          <FileMenu />
        </div>
        <div className="group views" role="tablist">
          {VIEWS.map(([v, label]) => (
            <button key={v} role="tab" aria-selected={view === v} className={view === v ? 'active' : ''} onClick={() => setView(v)}>
              {label}
            </button>
          ))}
        </div>
        <div className="group">
          <button onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)">↶</button>
          <button onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Y)">↷</button>
        </div>
        <div className="group project-meta">
          <label>
            Project
            {/* key: resets the field when the name changes (open, undo…) */}
            <input
              key={project.name}
              defaultValue={project.name}
              onBlur={(e) => {
                const name = e.target.value.trim();
                if (name && name !== project.name) apply((p) => ({ ...p, name }));
              }}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            />
          </label>
          <label>
            Start
            <input
              type="date"
              value={project.startDate}
              onChange={(e) => e.target.value && apply((p) => ({ ...p, startDate: e.target.value }))}
            />
          </label>
          <label title="Exclude French public holidays from the calendar">
            <input
              type="checkbox"
              checked={project.calendar.frenchHolidays}
              onChange={(e) =>
                apply((p) => ({ ...p, calendar: { ...p.calendar, frenchHolidays: e.target.checked } }))
              }
            />
            French holidays
          </label>
        </div>
        <div className="group">
          <label>
            Theme
            <select value={theme} onChange={(e) => setTheme(e.target.value as Theme)}>
              <option value="auto">Auto</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
          <button onClick={() => setHelpOpen(true)} title="Help (F1)">Help</button>
        </div>
      </div>
      <div className="toolbar-row view-row">
        {view === 'gantt' && <GanttActions />}
        {view === 'resources' && <ResourceActions />}
        {view === 'workload' && <ZoomSelect />}
      </div>
    </header>
  );
}

function ZoomSelect() {
  const zoom = useStore((s) => s.zoom);
  const setZoom = useStore((s) => s.setZoom);
  return (
    <div className="group">
      <label>
        Zoom
        <select value={zoom} onChange={(e) => setZoom(e.target.value as Zoom)}>
          <option value="day">Days</option>
          <option value="week">Weeks</option>
          <option value="month">Months</option>
        </select>
      </label>
    </div>
  );
}

function GanttActions() {
  const hasSelection = useStore((s) => s.selectedId !== null);
  const showHistogram = useStore((s) => s.showHistogram);
  const toggleHistogram = useStore((s) => s.toggleHistogram);
  return (
    <>
      <div className="group">
        <button onClick={() => actions.addTask()} title="Insert a task (Insert)">+ Task</button>
        <button onClick={actions.deleteSelected} disabled={!hasSelection} title="Delete the task (Delete)">Delete</button>
        <button onClick={actions.openSelectedTask} disabled={!hasSelection} title="Edit the task and its notes (Shift+Enter, or double-click the task)">Info…</button>
        <button onClick={actions.outdentSelected} disabled={!hasSelection} title="Outdent (Alt+Shift+←)">⇤</button>
        <button onClick={actions.indentSelected} disabled={!hasSelection} title="Indent (Alt+Shift+→)">⇥</button>
        <button onClick={() => actions.moveSelected(-1)} disabled={!hasSelection} title="Move up (Alt+Shift+↑)">↑</button>
        <button onClick={() => actions.moveSelected(1)} disabled={!hasSelection} title="Move down (Alt+Shift+↓)">↓</button>
      </div>
      <ZoomSelect />
      <div className="group">
        <button
          className={showHistogram ? 'active' : ''}
          aria-pressed={showHistogram}
          onClick={toggleHistogram}
          title="Show / hide the resource histogram below the Gantt chart"
        >
          Histogram
        </button>
      </div>
    </>
  );
}

function ResourceActions() {
  const hasSelection = useStore((s) => s.selectedResourceId !== null && s.project.resources.some((r) => r.id === s.selectedResourceId));
  return (
    <div className="group">
      <button onClick={() => actions.addResource()} title="Add a resource">+ Resource</button>
      <button onClick={actions.deleteSelectedResource} disabled={!hasSelection} title="Delete the resource">Delete</button>
    </div>
  );
}
