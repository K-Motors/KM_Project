import { useEffect, useRef, useState } from 'react';
import * as actions from '../actions';
import { isDesktop } from '../io/file';
import { useRecentFiles } from '../io/recent';
import { activeFilter, NO_FILTER, type StatusFilter } from '../model/filter';
import { existingGroup, projectGroups } from '../model/groups';
import { outlineDepth } from '../model/outline';
import type { ISODate } from '../model/types';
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
        {view === 'workload' && (
          <>
            <ZoomSelect />
            <WorkloadGroupSelect />
          </>
        )}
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

/** Resource group shown in the workload view (only when the resources have groups). */
function WorkloadGroupSelect() {
  const project = useStore((s) => s.project);
  const group = useStore((s) => existingGroup(s.project, s.workloadGroup));
  const setGroup = useStore((s) => s.setWorkloadGroup);
  const groups = projectGroups(project);
  if (!groups.length) return null;
  return (
    <div className={`group filter ${group !== null ? 'filter-active' : ''}`}>
      <label title="Show only the resources of this group">
        <span className="filter-label">Group</span>
        <select value={group ?? ''} onChange={(e) => setGroup(e.target.value || null)}>
          <option value="">All resources</option>
          {groups.map((g) => (
            <option key={g} value={g}>{g}</option>
          ))}
        </select>
      </label>
    </div>
  );
}

function GanttActions() {
  const hasSelection = useStore((s) => s.selectedId !== null);
  const filtered = useStore((s) => activeFilter(s.ganttFilter, s.project) !== null);
  const showHistogram = useStore((s) => s.showHistogram);
  const toggleHistogram = useStore((s) => s.toggleHistogram);
  // Insert, indent, outdent and move depend on the neighbouring rows, which the filter may hide.
  const rowTitle = (title: string) => (filtered ? `${title} — clear the filter first` : title);
  return (
    <>
      <div className="group">
        <button onClick={() => actions.addTask()} disabled={filtered} title={rowTitle('Insert a task (Insert)')}>+ Task</button>
        <button onClick={actions.deleteSelected} disabled={!hasSelection} title="Delete the task (Delete)">Delete</button>
        <button onClick={actions.openSelectedTask} disabled={!hasSelection} title="Edit the task and its notes (Shift+Enter, or double-click the task)">Info…</button>
        <button onClick={actions.outdentSelected} disabled={!hasSelection || filtered} title={rowTitle('Outdent (Alt+Shift+←)')}>⇤</button>
        <button onClick={actions.indentSelected} disabled={!hasSelection || filtered} title={rowTitle('Indent (Alt+Shift+→)')}>⇥</button>
        <button onClick={() => actions.moveSelected(-1)} disabled={!hasSelection || filtered} title={rowTitle('Move up (Alt+Shift+↑)')}>↑</button>
        <button onClick={() => actions.moveSelected(1)} disabled={!hasSelection || filtered} title={rowTitle('Move down (Alt+Shift+↓)')}>↓</button>
      </div>
      <OutlineActions />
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
      <GanttFilter />
    </>
  );
}

/** Collapse / expand the summary tasks (disabled when there is none). */
function OutlineActions() {
  const depth = useStore((s) => outlineDepth(s.project.tasks));
  const none = depth < 2;
  return (
    <div className="group">
      <button onClick={actions.collapseAll} disabled={none} title="Collapse all the summary tasks (Alt+← on the selected one)">
        ▸ Collapse all
      </button>
      <button onClick={actions.expandAll} disabled={none} title="Expand all the summary tasks (Alt+→ on the selected one)">
        ▾ Expand all
      </button>
      <select
        value=""
        disabled={none}
        title="Show the tasks down to this outline level"
        onChange={(e) => e.target.value && actions.showOutlineLevel(Number(e.target.value))}
      >
        <option value="">Show level…</option>
        {Array.from({ length: depth }, (_, i) => (
          <option key={i} value={i + 1}>{i + 1 === depth ? `Level ${i + 1} (all)` : `Level ${i + 1}`}</option>
        ))}
      </select>
    </div>
  );
}

const STATUSES: [StatusFilter, string][] = [
  ['all', 'Any status'],
  ['notStarted', 'Not started'],
  ['inProgress', 'In progress'],
  ['done', 'Completed'],
  ['late', 'Late'],
];

/** Filter of the Gantt rows: the criteria are combined. */
function GanttFilter() {
  const project = useStore((s) => s.project);
  const filter = useStore((s) => s.ganttFilter);
  const setFilter = useStore((s) => s.setGanttFilter);
  const applied = activeFilter(filter, project);
  const active = applied !== null;
  // A deleted resource shows as "Any resource", as it is ignored (same for a group no longer used).
  const resource = applied?.resource ?? null;
  const group = applied?.group ?? null;
  const groups = projectGroups(project);

  return (
    <div className={`group filter ${active ? 'filter-active' : ''}`}>
      <span className="filter-label">Filter</span>
      <input
        type="search"
        placeholder="Name…"
        title="Tasks whose name, or the name of one of their summary tasks, contains this text"
        value={filter.text}
        onChange={(e) => setFilter({ text: e.target.value })}
        onKeyDown={(e) => e.key === 'Escape' && setFilter({ text: '' })}
      />
      <select
        value={resource === null ? '' : String(resource)}
        title="Tasks assigned to this resource"
        onChange={(e) => {
          const v = e.target.value;
          setFilter({ resource: v === '' ? null : v === 'none' ? 'none' : Number(v) });
        }}
      >
        <option value="">Any resource</option>
        <option value="none">No resource</option>
        {project.resources.map((r) => (
          <option key={r.id} value={r.id}>{r.name}</option>
        ))}
      </select>
      {groups.length > 0 && (
        <select
          value={group ?? ''}
          title="Tasks assigned to at least one resource of this group"
          onChange={(e) => setFilter({ group: e.target.value || null })}
        >
          <option value="">Any group</option>
          {groups.map((g) => (
            <option key={g} value={g}>{g}</option>
          ))}
        </select>
      )}
      <select
        value={filter.status}
        title="Late: not completed and the finish date is past"
        onChange={(e) => setFilter({ status: e.target.value as StatusFilter })}
      >
        {STATUSES.map(([v, label]) => (
          <option key={v} value={v}>{label}</option>
        ))}
      </select>
      <label title="Tasks overlapping this period">
        From
        <DateFilterInput value={filter.from} onChange={(from) => setFilter({ from })} />
      </label>
      <label title="Tasks overlapping this period">
        to
        <DateFilterInput value={filter.to} onChange={(to) => setFilter({ to })} />
      </label>
      <button onClick={() => setFilter(NO_FILTER)} disabled={!active} title="Show all the tasks">
        Clear
      </button>
    </div>
  );
}

/**
 * Optional date of the filter. Like the date cells, it reacts to the native "change" event
 * only: React's onChange also fires while browsing months in the WebKit picker.
 */
function DateFilterInput({ value, onChange }: { value: ISODate | null; onChange: (v: ISODate | null) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (ref.current && ref.current.value !== (value ?? '')) ref.current.value = value ?? '';
  }, [value]);

  useEffect(() => {
    const input = ref.current;
    if (!input) return;
    const handler = () => onChangeRef.current(input.value || null);
    input.addEventListener('change', handler);
    return () => input.removeEventListener('change', handler);
  }, []);

  return <input ref={ref} type="date" defaultValue={value ?? ''} />;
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
