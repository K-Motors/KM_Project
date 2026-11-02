import { describe, expect, it } from 'vitest';
import { isoToDay } from './dates';
import { parseAssignments } from './format';
import { deleteResource, setTaskResources } from './ops';
import { createEmptyProject } from './project';
import { scheduleProject } from './scheduler';
import type { Project, Task } from './types';
import { computeWorkload, periodLoad } from './workload';

const task = (id: number, duration: number, level = 0): Task => ({ id, name: `T${id}`, level, duration, predecessors: [] });

/** Monday 2026-01-05; Alice full time, Bob half time. */
function project(extra: Partial<Project> = {}): Project {
  return {
    ...createEmptyProject(),
    startDate: '2026-01-05',
    tasks: [task(1, 5), task(2, 5)],
    resources: [
      { id: 10, name: 'Alice', capacity: 100, absences: [] },
      { id: 11, name: 'Bob', capacity: 50, absences: [] },
    ],
    assignments: [],
    nextId: 12,
    ...extra,
  };
}

const MON = isoToDay('2026-01-05');

function workload(p: Project) {
  return computeWorkload(p, scheduleProject(p), MON, MON + 14);
}

describe('workload', () => {
  it('counts days of work per day according to the allocation', () => {
    const p = project({ assignments: [{ taskId: 1, resourceId: 10, units: 50 }] });
    const alice = workload(p).resources[0];
    expect(alice.total).toBe(2.5);
    expect(Array.from(alice.load.slice(0, 7))).toEqual([0.5, 0.5, 0.5, 0.5, 0.5, 0, 0]);
  });

  it('reports overloads against the capacity', () => {
    const p = project({
      assignments: [
        { taskId: 1, resourceId: 10, units: 100 },
        { taskId: 2, resourceId: 10, units: 50 },
        { taskId: 2, resourceId: 11, units: 50 },
      ],
    });
    const w = workload(p);
    const [alice, bob] = w.resources;
    expect(periodLoad(w, alice, MON, MON + 7)).toEqual({ load: 7.5, capacity: 5, overloaded: true });
    expect(periodLoad(w, bob, MON, MON + 7)).toEqual({ load: 2.5, capacity: 2.5, overloaded: false });
  });

  it('removes days off from the capacity and moves the work after them', () => {
    const p = project({
      resources: [{ id: 10, name: 'Alice', capacity: 100, absences: [{ start: '2026-01-07', end: '2026-01-08' }] }],
      assignments: [{ taskId: 1, resourceId: 10, units: 100 }],
    });
    const alice = workload(p).resources[0];
    expect(Array.from(alice.capacity.slice(0, 5))).toEqual([1, 1, 0, 0, 1]);
    expect(Array.from(alice.load.slice(0, 9))).toEqual([1, 1, 0, 0, 1, 0, 0, 1, 1]);
  });
});

describe('assignments', () => {
  it('parses resource lists', () => {
    expect(parseAssignments('Alice; Bob [50%]')).toEqual([
      { name: 'Alice', units: 100 },
      { name: 'Bob', units: 50 },
    ]);
    expect(parseAssignments('')).toEqual([]);
    expect(typeof parseAssignments('Alice;alice')).toBe('string');
    expect(typeof parseAssignments('Bob[0%]')).toBe('string');
  });

  it('creates missing resources and replaces the task assignments', () => {
    let p = project({ assignments: [{ taskId: 1, resourceId: 11, units: 100 }] });
    p = setTaskResources(p, 1, [{ name: 'alice', units: 100 }, { name: 'Carol', units: 25 }]);
    expect(p.resources.map((r) => r.name)).toEqual(['Alice', 'Bob', 'Carol']);
    expect(p.assignments).toEqual([
      { taskId: 1, resourceId: 10, units: 100 },
      { taskId: 1, resourceId: 12, units: 25 },
    ]);
  });

  it('deletes the assignments of a deleted resource', () => {
    const p = deleteResource(project({ assignments: [{ taskId: 1, resourceId: 10, units: 100 }] }), 10);
    expect(p.assignments).toEqual([]);
  });
});
