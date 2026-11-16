import { describe, expect, it } from 'vitest';
import { createEmptyProject } from './project';
import { displayEnd, displayStart, scheduleProject } from './scheduler';
import { dayToISO } from './dates';
import { applyTaskDraft, taskDraft, unknownResources, type TaskDraft } from './taskEdit';
import type { Project, Task } from './types';

const task = (id: number, duration: number, extra: Partial<Task> = {}): Task => ({
  id, name: `T${id}`, level: 0, duration, predecessors: [], ...extra,
});

/** Project starting Monday 2026-01-05, Mon-Fri calendar, French holidays. */
function project(tasks: Task[]): Project {
  return {
    ...createEmptyProject(),
    startDate: '2026-01-05',
    tasks,
    resources: [{ id: 50, name: 'Alice', capacity: 100, absences: [] }],
    nextId: 100,
  };
}

/** Applies the draft returned by `edit` to task `id`. */
function edit(p: Project, id: number, change: Partial<TaskDraft>): Project | string {
  const initial = taskDraft(p, scheduleProject(p), id)!;
  return applyTaskDraft(p, id, initial, { ...initial, ...change });
}

function dates(p: Project, id: number): [string, string] {
  const s = scheduleProject(p);
  const ts = s.tasks.get(id)!;
  return [dayToISO(displayStart(ts, s.baseCal)), dayToISO(displayEnd(ts, s.baseCal))];
}

describe('task information dialog', () => {
  const p = project([task(1, 5), task(2, 2, { predecessors: [{ taskId: 1, type: 'FS', lag: 0 }] })]);

  it('fills the fields from the task and its schedule', () => {
    expect(taskDraft(p, scheduleProject(p), 2)).toEqual({
      name: 'T2', duration: '2 d', start: '2026-01-12', finish: '2026-01-13',
      percent: '0%', predecessors: '1', resources: '', notes: '',
    });
  });

  it('returns the same project when nothing changed', () => {
    expect(edit(p, 2, {})).toBe(p);
  });

  it('applies several fields at once', () => {
    const r = edit(p, 2, { name: ' Review ', duration: '3', percent: '50', resources: 'Alice', notes: 'Call Bob\nThen mail\n\n' }) as Project;
    expect(r.tasks[1]).toMatchObject({ name: 'Review', duration: 3, percentComplete: 50, notes: 'Call Bob\nThen mail' });
    expect(r.assignments).toEqual([{ taskId: 2, resourceId: 50, units: 100 }]);
  });

  it('removes empty notes', () => {
    const withNotes = edit(p, 1, { notes: 'x' }) as Project;
    expect((edit(withNotes, 1, { notes: '  \n' }) as Project).tasks[0].notes).toBeUndefined();
  });

  it('sets and clears the start constraint', () => {
    const r = edit(p, 1, { start: '2026-01-07' }) as Project;
    expect(r.tasks[0].constraintStart).toBe('2026-01-07');
    expect((edit(r, 1, { start: '' }) as Project).tasks[0].constraintStart).toBeUndefined();
  });

  it('computes the duration from the finish, after the new start', () => {
    const r = edit(p, 1, { start: '2026-01-07', finish: '2026-01-12' }) as Project;
    expect(r.tasks[0].duration).toBe(4); // Wed to Mon
    expect(dates(r, 1)).toEqual(['2026-01-07', '2026-01-12']);
  });

  it('rejects invalid input without changing anything', () => {
    expect(edit(p, 1, { duration: 'abc' })).toMatch(/duration/);
    expect(edit(p, 1, { percent: '150' })).toMatch(/percentage/);
    expect(edit(p, 1, { finish: '2026-01-01' })).toMatch(/before the start/);
    expect(edit(p, 1, { predecessors: '2' })).toMatch(/circular/);
  });

  it('ignores the computed fields of a summary task', () => {
    const s = project([task(1, 0), task(2, 4, { level: 1 })]);
    const r = edit(s, 1, { duration: '9', notes: 'Phase 1' }) as Project;
    expect(r.tasks[0]).toMatchObject({ duration: 0, notes: 'Phase 1' });
  });

  it('lists the resources to create', () => {
    expect(unknownResources(p, 'alice;Bob[50%]')).toEqual(['Bob']);
  });
});
