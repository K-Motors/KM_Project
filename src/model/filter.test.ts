import { describe, expect, it } from 'vitest';
import { isoToDay } from './dates';
import { activeFilter, NO_FILTER, visibleRows, type TaskFilter } from './filter';
import { createEmptyProject } from './project';
import { scheduleProject } from './scheduler';
import type { Project, Task } from './types';

const task = (id: number, name: string, duration: number, level = 0, extra: Partial<Task> = {}): Task => ({
  id, name, level, duration, predecessors: [], ...extra,
});

/**
 * Starts Monday 2026-01-05, French holidays off.
 *   0 Phase 1          (summary)
 *   1   Études         5 d, Alice, 100 %   05/01 → 09/01
 *   2   Build          5 d, Bob, 40 %      12/01 → 16/01
 *   3 Phase 2          (summary)
 *   4   Tests          5 d, no resource    19/01 → 23/01
 *   5   Release        milestone           23/01
 */
function project(): Project {
  return {
    ...createEmptyProject(),
    startDate: '2026-01-05',
    calendar: { workingDays: [1, 2, 3, 4, 5], frenchHolidays: false, holidays: [] },
    tasks: [
      task(1, 'Phase 1', 0),
      task(2, 'Études', 5, 1, { percentComplete: 100 }),
      task(3, 'Build', 5, 1, { percentComplete: 40, predecessors: [{ taskId: 2, type: 'FS', lag: 0 }] }),
      task(4, 'Phase 2', 0),
      task(5, 'Tests', 5, 1, { predecessors: [{ taskId: 3, type: 'FS', lag: 0 }] }),
      task(6, 'Release', 0, 1, { predecessors: [{ taskId: 5, type: 'FS', lag: 0 }] }),
    ],
    resources: [
      { id: 10, name: 'Alice', capacity: 100, absences: [], groups: ['Design', 'Mechanics'] },
      { id: 11, name: 'Bob', capacity: 100, absences: [], groups: ['Mechanics'] },
      { id: 12, name: 'Carol', capacity: 100, absences: [] },
    ],
    assignments: [
      { taskId: 2, resourceId: 10, units: 100 },
      { taskId: 3, resourceId: 11, units: 100 },
    ],
    nextId: 12,
  };
}

function rows(f: Partial<TaskFilter>, today = isoToDay('2026-01-14'), p = project()) {
  return visibleRows(p, scheduleProject(p), { ...NO_FILTER, ...f }, today);
}

describe('Gantt filter', () => {
  it('shows every row without filter', () => {
    expect(rows({})).toEqual([0, 1, 2, 3, 4, 5]);
    expect(activeFilter({ ...NO_FILTER, text: '  ' }, project())).toBeNull();
  });

  it('filters by name, ignoring case and accents, and keeps the summary tasks', () => {
    expect(rows({ text: 'etudes' })).toEqual([0, 1]);
    expect(rows({ text: 'BUILD' })).toEqual([0, 2]);
    expect(rows({ text: 'nothing' })).toEqual([]);
  });

  it('shows the subtasks of a summary task whose name matches', () => {
    expect(rows({ text: 'phase 2' })).toEqual([3, 4, 5]);
    expect(rows({ text: 'phase 2', status: 'notStarted' })).toEqual([3, 4, 5]);
    expect(rows({ text: 'phase 1', resource: 11 })).toEqual([0, 2]);
  });

  it('filters by resource, or tasks without resources', () => {
    expect(rows({ resource: 10 })).toEqual([0, 1]);
    expect(rows({ resource: 'none' })).toEqual([3, 4, 5]);
  });

  it('filters by resource group, case ignored', () => {
    expect(rows({ group: 'Design' })).toEqual([0, 1]);
    expect(rows({ group: 'mechanics' })).toEqual([0, 1, 2]);
    expect(rows({ group: 'Mechanics', resource: 11 })).toEqual([0, 2]);
    expect(activeFilter({ ...NO_FILTER, group: 'design' }, project())?.group).toBe('Design');
  });

  it('ignores a group that no resource belongs to any more', () => {
    expect(rows({ group: 'Software' })).toEqual([0, 1, 2, 3, 4, 5]);
    expect(activeFilter({ ...NO_FILTER, group: 'Software' }, project())).toBeNull();
  });

  it('ignores a resource that no longer exists', () => {
    expect(rows({ resource: 99 })).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('filters by status', () => {
    expect(rows({ status: 'done' })).toEqual([0, 1]);
    expect(rows({ status: 'inProgress' })).toEqual([0, 2]);
    expect(rows({ status: 'notStarted' })).toEqual([3, 4, 5]);
    // On 2026-01-20, Build (finished 16/01, 40 %) is late; Tests (finishes 23/01) is not.
    expect(rows({ status: 'late' }, isoToDay('2026-01-20'))).toEqual([0, 2]);
    // The finish day itself is not late yet.
    expect(rows({ status: 'late' }, isoToDay('2026-01-16'))).toEqual([]);
  });

  it('filters by period, bounds included', () => {
    expect(rows({ from: '2026-01-16', to: '2026-01-19' })).toEqual([0, 2, 3, 4]);
    expect(rows({ from: '2026-01-23' })).toEqual([3, 4, 5]);
    expect(rows({ to: '2026-01-09' })).toEqual([0, 1]);
  });
});
