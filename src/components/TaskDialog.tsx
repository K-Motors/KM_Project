import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Schedule } from '../model/scheduler';
import { applyTaskDraft, taskDraft, unknownResources, type TaskDraft } from '../model/taskEdit';
import { useStore } from '../store';
import { useResourceSuggestions } from './Suggest';

/** Task information dialog: edits all the fields of a task, and its notes. */
export function TaskDialog({ sched }: { sched: Schedule }) {
  const id = useStore((s) => s.taskDialogId);
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (id !== null && !d.open) d.showModal();
    if (id === null && d.open) d.close();
  }, [id]);

  const close = () => useStore.getState().openTaskDialog(null);
  return (
    <dialog ref={ref} className="task-dialog" onClose={close}>
      {/* key: a fresh form (and draft) for each task opened */}
      {id !== null && <TaskForm key={id} id={id} sched={sched} onClose={close} />}
    </dialog>
  );
}

function TaskForm({ id, sched, onClose }: { id: number; sched: Schedule; onClose: () => void }) {
  const project = useStore((s) => s.project);
  const [initial] = useState(() => taskDraft(project, sched, id));
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState('');

  const task = project.tasks.find((t) => t.id === id);
  const ts = sched.tasks.get(id);
  if (!initial || !draft || !task || !ts) return null;

  const row = project.tasks.indexOf(task) + 1;
  const locked = ts.summary; // computed from the subtasks
  const constrained = !!task.constraintStart;
  const field = (k: keyof TaskDraft) => ({
    value: draft[k],
    onChange: (e: { target: { value: string } }) => setDraft({ ...draft, [k]: e.target.value }),
  });

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (draft.resources !== initial.resources) {
      const unknown = unknownResources(project, draft.resources);
      if (unknown.length && !confirm(`Create the resource(s): ${unknown.join(', ')}?`)) return;
    }
    const r = applyTaskDraft(project, id, initial, draft);
    if (typeof r === 'string') return setError(r);
    useStore.getState().apply(() => r);
    onClose();
  };

  return (
    <form onSubmit={submit}>
      <header>
        <h1>Task {row}{ts.summary ? ' (summary)' : ts.milestone ? ' (milestone)' : ''}</h1>
        <button type="button" onClick={onClose} title="Close (Esc)">✕</button>
      </header>

      <div className="task-fields">
        <label className="wide">
          Name
          <input {...field('name')} autoFocus />
        </label>
        <label>
          Duration
          <input {...field('duration')} disabled={locked} title="E.g. 5, 5d, 2w; 0 = milestone" />
        </label>
        <label>
          % Done
          <input {...field('percent')} disabled={locked} />
        </label>
        <label>
          Start
          <input
            type="date"
            className={constrained ? 'constrained' : ''}
            {...field('start')}
            disabled={locked}
            title={'Sets a "start no earlier than" constraint. Clear it to remove the constraint.'}
          />
        </label>
        <label>
          Finish
          <input type="date" {...field('finish')} disabled={locked || ts.milestone} />
        </label>
        <label>
          Predecessors
          <input {...field('predecessors')} title="E.g. 3;4SS+2d" />
        </label>
        <label>
          Resources
          <ResourcesInput
            value={draft.resources}
            onChange={(resources) => setDraft({ ...draft, resources })}
            names={project.resources.map((r) => r.name)}
            disabled={locked}
          />
        </label>
        <label className="wide">
          Notes
          <textarea
            {...field('notes')}
            rows={8}
            placeholder="Free comments…"
            onKeyDown={(e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && submit()}
          />
        </label>
      </div>

      <footer>
        <span className="task-error" role="alert">{error}</span>
        <button type="button" onClick={onClose}>Cancel</button>
        <button type="submit" className="primary" title="Ctrl+Enter in the notes">OK</button>
      </footer>
    </form>
  );
}

/** Resources field, with the names of the project's resources suggested while typing. */
function ResourcesInput({ value, onChange, names, disabled }: { value: string; onChange: (v: string) => void; names: string[]; disabled: boolean }) {
  const suggest = useResourceSuggestions(names, value, onChange);
  return (
    <>
      <input
        ref={suggest.ref}
        value={value}
        disabled={disabled}
        title={disabled ? 'Summary tasks cannot have resources' : 'E.g. Alice;Bob[50%]'}
        onFocus={suggest.onFocus}
        onClick={suggest.onClick}
        onChange={(e) => {
          onChange(e.target.value);
          suggest.onInput();
        }}
        onKeyDown={suggest.onKeyDown}
        onBlur={suggest.onBlur}
      />
      {suggest.list}
    </>
  );
}
