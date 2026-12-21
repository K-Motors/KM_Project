import { useEffect, useRef } from 'react';
import type { LinkType } from '../model/types';
import { useStore } from '../store';

/** Bars of predecessor A and successor B for each link type, plus the link path. */
const DIAGRAMS: Record<LinkType, { a: [number, number]; b: [number, number]; path: string }> = {
  FS: { a: [10, 55], b: [65, 110], path: 'M55,11 H60 V31 H65' },
  SS: { a: [20, 80], b: [35, 100], path: 'M20,11 H12 V31 H35' },
  FF: { a: [10, 75], b: [40, 95], path: 'M75,11 H103 V31 H95' },
  SF: { a: [60, 110], b: [10, 60], path: 'M60,11 H54 V21 H68 V31 H60' },
};

function LinkDiagram({ type }: { type: LinkType }) {
  const { a, b, path } = DIAGRAMS[type];
  return (
    <svg className="link-diagram" width={120} height={42} aria-hidden>
      <rect className="bar" x={a[0]} y={5} width={a[1] - a[0]} height={12} rx={2} />
      <rect className="bar" x={b[0]} y={25} width={b[1] - b[0]} height={12} rx={2} />
      <text x={a[0] + 4} y={14}>A</text>
      <text x={b[0] + 4} y={34}>B</text>
      <path className="link-line" d={path} markerEnd="url(#help-arrow)" />
    </svg>
  );
}

const LINKS: { type: LinkType; name: string; rule: string; example: string }[] = [
  {
    type: 'FS',
    name: 'Finish-to-Start (default)',
    rule: 'B can start only once A has finished.',
    example: 'Painting starts after plastering is done.',
  },
  {
    type: 'SS',
    name: 'Start-to-Start',
    rule: 'B can start only once A has started.',
    example: 'Testing starts once development has started.',
  },
  {
    type: 'FF',
    name: 'Finish-to-Finish',
    rule: 'B cannot finish before A has finished.',
    example: 'Documentation finishes when development finishes.',
  },
  {
    type: 'SF',
    name: 'Start-to-Finish',
    rule: 'B cannot finish before A has started. Rarely used.',
    example: 'The old system keeps running until the new one starts.',
  },
];

const SHORTCUTS: [string, string][] = [
  ['F1', 'Open this help'],
  ['Ctrl+S / Ctrl+Shift+S', 'Save / Save as'],
  ['Ctrl+O', 'Open'],
  ['Ctrl+Z / Ctrl+Y', 'Undo / Redo'],
  ['Insert', 'Insert a task below the selection'],
  ['Delete', 'Delete the selected task (and its subtasks)'],
  ['Shift+Enter', 'Open the task information dialog'],
  ['Alt+Shift+→ / ←', 'Indent / Outdent'],
  ['Alt+Shift+↑ / ↓', 'Move the task among its siblings'],
  ['Alt+← / Alt+→', 'Collapse / expand the summary task'],
  ['↑ / ↓', 'Select the previous / next task'],
  ['Enter / Esc', 'Confirm / cancel the cell being edited'],
];

export function HelpDialog() {
  const open = useStore((s) => s.helpOpen);
  const setHelpOpen = useStore((s) => s.setHelpOpen);
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="help"
      onClose={() => setHelpOpen(false)}
      // A click on the backdrop lands on the dialog element itself.
      onClick={(e) => e.target === e.currentTarget && setHelpOpen(false)}
    >
      <svg width={0} height={0} style={{ position: 'absolute' }} aria-hidden>
        <defs>
          <marker id="help-arrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
            <path d="M0,0 L7,3.5 L0,7 Z" className="arrow-head" />
          </marker>
        </defs>
      </svg>

      <header>
        <h1>Help</h1>
        <button onClick={() => setHelpOpen(false)} title="Close (Esc)">✕</button>
      </header>

      <div className="help-body">
        <section>
          <h2>How scheduling works</h2>
          <p>
            You don't type dates for every task: you enter <b>durations</b> and <b>dependencies</b>, and every date
            is computed so that each task starts as early as possible. Any change (duration, link, calendar…) is
            immediately propagated to the following tasks.
          </p>
        </section>

        <section>
          <h2>Predecessors</h2>
          <p>
            The <b>Predecessors</b> column lists the tasks that must happen before this one, by their <b>row number</b>.
            Each entry is written <code>&lt;row&gt;&lt;type&gt;&lt;lag&gt;</code>, and several entries are separated
            by <code>;</code>. The type and the lag are optional.
          </p>

          <h3>Link types</h3>
          <p>In the diagrams, A is the predecessor and B the task you are editing.</p>
          <table className="links">
            <tbody>
              {LINKS.map((l) => (
                <tr key={l.type}>
                  <td><code>{l.type}</code></td>
                  <td><LinkDiagram type={l.type} /></td>
                  <td>
                    <b>{l.name}</b>
                    <br />
                    {l.rule}
                    <br />
                    <i>{l.example}</i>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <h3>Lag and lead</h3>
          <p>
            Add <code>+nd</code> to wait <i>n</i> working days, or <code>-nd</code> to overlap by <i>n</i> working
            days (lead).
          </p>
          <table className="examples">
            <tbody>
              <tr><td><code>3</code></td><td>Starts right after task 3 finishes (same as <code>3FS</code>).</td></tr>
              <tr><td><code>3FS+2d</code></td><td>Starts 2 working days after task 3 finishes (e.g. drying time).</td></tr>
              <tr><td><code>3FS-1d</code></td><td>Starts 1 working day before task 3 finishes.</td></tr>
              <tr><td><code>4SS+3d</code></td><td>Starts 3 working days after task 4 starts.</td></tr>
              <tr><td><code>5FF</code></td><td>Finishes no earlier than task 5.</td></tr>
              <tr><td><code>2;4SS+1d</code></td><td>Two predecessors: the task waits for the latest of both constraints.</td></tr>
            </tbody>
          </table>
          <p className="note">
            The French ProjectLibre codes are accepted too: <code>FD</code> = FS, <code>DD</code> = SS,
            <code>DF</code> = SF, and <code>j</code> for days (<code>3FD+2j</code>).
          </p>

          <h3>In the Gantt chart</h3>
          <p>
            Hover a bar and drag the small round handle at its end onto another task to create a Finish-to-Start
            link. Double-click a link arrow to delete it. Links that would create a loop are refused.
          </p>
        </section>

        <section>
          <h2>Durations and calendar</h2>
          <ul>
            <li>Durations are in <b>working days</b>: <code>5</code>, <code>5d</code>, or weeks: <code>2w</code> (= 10 days).</li>
            <li>A duration of <code>0</code> makes a <b>milestone</b> (◆).</li>
            <li>
              Weekends, French public holidays (toolbar checkbox) and the days off of the resources assigned to a
              task are skipped: the task finishes later accordingly. Non-working days are shaded in the Gantt.
            </li>
          </ul>
        </section>

        <section>
          <h2>Start date constraint</h2>
          <p>
            Typing a start date (or picking it with the calendar button of the cell), or dragging a bar, sets a
            <b> "start no earlier than"</b> constraint (date shown in
            blue). Predecessors can still push the task later. Clear the Start cell to remove the constraint.
          </p>
        </section>

        <section>
          <h2>Summary tasks</h2>
          <ul>
            <li>Indent a task (⇥) to make it a subtask of the task above, which becomes a <b>summary task</b>.</li>
            <li>Its dates, duration and % done are computed from its subtasks and cannot be edited.</li>
            <li>A link on a summary task applies to all its subtasks.</li>
            <li>
              Click the <b>▾</b> / <b>▸</b> arrow before its name to hide or show its subtasks (Alt+← / Alt+→ on the
              selected task). <b>Collapse all</b>, <b>Expand all</b> and <b>Show level…</b> in the toolbar act on the
              whole outline. The collapsed tasks are saved with the project; row numbers do not change.
            </li>
          </ul>
        </section>

        <section>
          <h2>% Done</h2>
          <p>
            Type the progress of a task from 0 to 100. It is shown as a darker band inside the bar. For summary tasks
            and the whole project (status bar), it is the average of the subtasks weighted by their duration.
          </p>
        </section>

        <section>
          <h2>Resources</h2>
          <p>
            The <b>Resources</b> view lists the people working on the project. The <b>capacity</b> is the share of
            their time available for the project (100% = full time, 50% = half time). Select a resource to edit its
            <b> days off</b> (start, end, label).
          </p>
          <p>
            The <b>Groups</b> column gives the trades of a resource, separated by <code>;</code>
            (e.g. <code>Mechanics;Electronics</code>). A resource may belong to several groups. Groups are used to
            filter the Gantt and Workload views, to see the workload of the resources of the same trade.
          </p>
          <p>
            Assign resources in the <b>Resources</b> column of the Gantt view: <code>Alice;Bob[50%]</code>. Without a
            percentage, the resource is assigned at 100%. The existing resources are suggested while typing
            (↑ / ↓ to pick one, Enter or Tab to accept it, Esc to close the list). Typing an unknown name offers to
            create the resource.
          </p>
          <ul>
            <li>The duration of a task does not change when resources are added or removed.</li>
            <li>
              A task does not progress on the days off of any of its resources: it finishes later, and the days off are
              hatched on its bar.
            </li>
          </ul>
        </section>

        <section>
          <h2>Workload</h2>
          <p>
            The <b>Workload</b> view shows, for each resource and each period of the zoom (day, week, month), the
            <b> days of work</b> planned. A resource assigned at 50% to a task works half a day on each working day of
            the task.
          </p>
          <ul>
            <li>A cell turns <b>red</b> when the resource is overloaded on at least one day of the period (more work than its capacity).</li>
            <li>Days off are hatched (day zoom). Hover a cell to see the work, the available days and the percentage.</li>
            <li>Click ▸ to list the tasks behind the load of a resource.</li>
            <li>The histogram at the bottom shows the selected resource: work in blue, overload in red, capacity as a dashed line.</li>
            <li>The <b>Group</b> list of the toolbar (when the resources have groups) shows only the resources of a group.</li>
          </ul>
          <p>
            In the Gantt view, the <b>Histogram</b> button shows the same histogram below the Gantt chart, on the same
            time scale, to compare the load with the tasks. Pick the resource in its list; the period of the selected
            task is highlighted.
          </p>
        </section>

        <section>
          <h2>Task information and notes</h2>
          <p>
            Double-click a task (on its row number or its bar in the Gantt chart), press <kbd>Shift+Enter</kbd> or
            click <b>Info…</b> to open the <b>task information</b> dialog. It edits all the fields of the task at once,
            with the same formats as the table, plus free multi-line <b>notes</b>. <b>OK</b> applies everything as a
            single change (one Ctrl+Z undoes it); <b>Cancel</b> or <kbd>Esc</kbd> discards it.
          </p>
          <p>
            A small note icon in the <code>#</code> column shows the tasks that have notes; hover the row number or
            the bar to read them. Notes are also imported from ProjectLibre.
          </p>
        </section>

        <section>
          <h2>Filtering tasks</h2>
          <p>
            The <b>Filter</b> fields of the Gantt toolbar show only some tasks; the criteria are combined:
          </p>
          <ul>
            <li><b>Name</b>: tasks whose name contains the text (case and accents ignored). Typing the name of a summary task shows its subtasks.</li>
            <li><b>Resource</b>: tasks assigned to a resource, or tasks without resources.</li>
            <li><b>Group</b> (when the resources have groups): tasks assigned to at least one resource of the group.</li>
            <li><b>Status</b>: not started, in progress, completed, or late (not completed and the finish date is past).</li>
            <li><b>From / to</b>: tasks overlapping this period (either date may be left empty).</li>
          </ul>
          <p>
            The summary tasks of the tasks found are kept, so the outline stays readable. Row numbers do not change,
            and links to hidden tasks are not drawn. While a filter is set, tasks can be edited but not inserted,
            moved or indented; <b>Clear</b> shows all the tasks again. The histogram is not filtered.
          </p>
        </section>

        <section>
          <h2>Reordering tasks</h2>
          <p>
            Grab a task by its row number (<code>#</code> column) and drop it elsewhere; it moves with its subtasks.
            It takes the level of the row above, or becomes the first subtask when dropped right below a summary task.
          </p>
        </section>

        <section>
          <h2>Saving and emergency backup</h2>
          <p>
            In Chrome and Edge, <b>Save</b> (Ctrl+S) writes back to the file you opened. In Firefox-based browsers and
            Safari, it downloads the file instead.
          </p>
          <p>
            In the desktop app, <b>File › Recent files</b> lists the last projects opened or saved, and the last one is
            reopened at startup.
          </p>
          <p>
            Whatever the browser, unsaved work is also copied to the browser storage after each change. If the tab is
            closed or the browser crashes, a banner offers to <b>restore</b> it at the next start. This copy is only a
            safety net: it is removed once the project is saved, and it is lost if the browser data is cleared.
          </p>
        </section>

        <section>
          <h2>Importing from ProjectLibre</h2>
          <p>
            In ProjectLibre, use <b>File › Save As</b> and choose the <b>MS Project XML</b> format, then open the
            <code>.xml</code> file here with <b>Open…</b>. Tasks, links, constraints, % done, the calendar, resources,
            their days off and assignments are imported. A report lists what could not be imported exactly (e.g.
            durations in hours rounded to days). Then use <b>Save</b> to keep the project as a <code>.kmproj</code> file.
          </p>
        </section>

        <section>
          <h2>Keyboard shortcuts</h2>
          <table className="examples">
            <tbody>
              {SHORTCUTS.map(([k, v]) => (
                <tr key={k}><td><kbd>{k}</kbd></td><td>{v}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </dialog>
  );
}
