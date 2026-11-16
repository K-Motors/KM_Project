import { describe, expect, it } from 'vitest';
import { easter } from './calendar';
import { dayToISO, isoToDay } from './dates';
import { parsePercent, parsePredecessors } from './format';
import { moveTaskTo } from './ops';
import { createEmptyProject, parseProject, serializeProject } from './project';
import { displayEnd, displayStart, scheduleProject } from './scheduler';
import type { Link, Project, Task } from './types';

const fs = (taskId: number, lag = 0): Link => ({ taskId, type: 'FS', lag });
const task = (id: number, duration: number, predecessors: Link[] = [], level = 0): Task => ({
  id, name: `T${id}`, level, duration, predecessors,
});

/** Project starting Monday 2026-01-05, Mon-Fri calendar, French holidays. */
function project(tasks: Task[], extra: Partial<Project> = {}): Project {
  return { ...createEmptyProject(), startDate: '2026-01-05', tasks, nextId: 100, ...extra };
}

function dates(p: Project, id: number): [string, string] {
  const s = scheduleProject(p);
  const ts = s.tasks.get(id)!;
  return [dayToISO(displayStart(ts, s.baseCal)), dayToISO(displayEnd(ts, s.baseCal))];
}

describe('calendar', () => {
  it('computes Easter', () => {
    expect(dayToISO(easter(2026))).toBe('2026-04-05');
    expect(dayToISO(easter(2027))).toBe('2027-03-28');
  });
});

describe('scheduling', () => {
  it('skips weekends', () => {
    const p = project([task(1, 7)]);
    expect(dates(p, 1)).toEqual(['2026-01-05', '2026-01-13']);
  });

  it('chains finish-to-start with lag', () => {
    const p = project([task(1, 5), task(2, 2, [fs(1, 2)])]);
    // T1: Mon 05 → Fri 09; +2 working days (Mon 12, Tue 13); T2: Wed 14 → Thu 15
    expect(dates(p, 2)).toEqual(['2026-01-14', '2026-01-15']);
  });

  it('handles SS, FF and SF links', () => {
    const base = [task(1, 5)];
    expect(dates(project([...base, task(2, 3, [{ taskId: 1, type: 'SS', lag: 1 }])]), 2))
      .toEqual(['2026-01-06', '2026-01-08']);
    expect(dates(project([...base, task(2, 2, [{ taskId: 1, type: 'FF', lag: 0 }])]), 2))
      .toEqual(['2026-01-08', '2026-01-09']);
    expect(dates(project([task(1, 5, [], 0), task(2, 2, [{ taskId: 1, type: 'SF', lag: 0 }])], { startDate: '2026-01-05' }), 2))
      .toEqual(['2026-01-05', '2026-01-06']);
  });

  it('excludes public holidays', () => {
    const p = project([task(1, 3)], { startDate: '2026-04-03' }); // Fri 04/03, Easter Monday 04/06
    expect(dates(p, 1)).toEqual(['2026-04-03', '2026-04-08']);
  });

  it('places a milestone at the end of its predecessor', () => {
    const p = project([task(1, 5), task(2, 0, [fs(1)]), task(3, 1, [fs(2)])]);
    expect(dates(p, 2)).toEqual(['2026-01-09', '2026-01-09']);
    expect(dates(p, 3)).toEqual(['2026-01-12', '2026-01-12']);
  });

  it('computes summary tasks and propagates their links', () => {
    const p = project([
      task(1, 3),
      task(2, 0, [fs(1)]), // summary task
      task(3, 2, [], 1),
      task(4, 4, [fs(3)], 1),
    ]);
    expect(dates(p, 3)).toEqual(['2026-01-08', '2026-01-09']);
    expect(dates(p, 2)).toEqual(['2026-01-08', '2026-01-15']);
  });

  it('honours the "start no earlier than" constraint', () => {
    const p = project([{ ...task(1, 2), constraintStart: '2026-01-10' }]); // Saturday → Monday
    expect(dates(p, 1)).toEqual(['2026-01-12', '2026-01-13']);
  });

  it('stretches a task over its resource\'s vacation', () => {
    const p = project([task(1, 5)], {
      resources: [{ id: 50, name: 'Alice', capacity: 100, absences: [{ start: '2026-01-07', end: '2026-01-08' }] }],
      assignments: [{ taskId: 1, resourceId: 50, units: 100 }],
    });
    expect(dates(p, 1)).toEqual(['2026-01-05', '2026-01-13']);
  });

  it('rolls up percent complete weighted by duration', () => {
    const p = project([
      task(1, 0), // summary task
      { ...task(2, 2, [], 1), percentComplete: 100 },
      { ...task(3, 6, [], 1), percentComplete: 50 },
      task(4, 0, [], 1), // milestone: no weight
    ]);
    const s = scheduleProject(p);
    expect(s.tasks.get(1)!.percent).toBe(63); // (2×100 + 6×50) / 8 = 62.5
    expect(s.percent).toBe(63);
  });

  it('detects circular dependencies', () => {
    const p = project([task(1, 2, [fs(2)]), task(2, 2, [fs(1)])]);
    expect(scheduleProject(p).errors.length).toBeGreaterThan(0);
  });
});

describe('moving tasks', () => {
  // 1 summary (0) > 2 (1), 3 (1) ; 4 (0)
  const base = () => project([task(1, 0), task(2, 1, [], 1), task(3, 1, [], 1), task(4, 1)]);
  const order = (p: Project) => p.tasks.map((t) => `${t.id}:${t.level}`).join(' ');

  it('moves a task with its subtasks', () => {
    expect(order(moveTaskTo(base(), 1, 4))).toBe('4:0 1:0 2:1 3:1');
  });

  it('takes the level of the row above', () => {
    expect(order(moveTaskTo(base(), 4, 2))).toBe('1:0 2:1 4:1 3:1');
  });

  it('becomes the first child when dropped below a summary task', () => {
    expect(order(moveTaskTo(base(), 4, 1))).toBe('1:0 4:1 2:1 3:1');
  });

  it('ignores a drop inside the dragged subtree', () => {
    const p = base();
    expect(moveTaskTo(p, 1, 2)).toBe(p);
    expect(moveTaskTo(p, 1, 0)).toBe(p);
  });
});

describe('input and files', () => {
  it('parses predecessors', () => {
    const tasks = [task(10, 1), task(11, 1), task(12, 1)];
    expect(parsePredecessors('1;2DD+2j', tasks, 12)).toEqual([
      { taskId: 10, type: 'FS', lag: 0 },
      { taskId: 11, type: 'SS', lag: 2 },
    ]);
    expect(typeof parsePredecessors('3', tasks, 12)).toBe('string');
    expect(typeof parsePredecessors('9', tasks, 12)).toBe('string');
  });

  it('parses percentages', () => {
    expect(parsePercent('50')).toBe(50);
    expect(parsePercent('75 %')).toBe(75);
    expect(parsePercent('120')).toBeNull();
    expect(parsePercent('abc')).toBeNull();
  });

  it('reads back a saved project unchanged', () => {
    const p = project([{ ...task(1, 5), percentComplete: 40, notes: 'Line 1\nLine 2' }, { ...task(2, 2, [fs(1, -1)]), constraintStart: '2026-02-02' }]);
    expect(parseProject(serializeProject(p))).toEqual(p);
    expect(isoToDay(p.startDate)).toBeGreaterThan(0);
  });

  it('rejects a foreign file', () => {
    expect(() => parseProject('{"foo":1}')).toThrow();
    expect(() => parseProject('pas du json')).toThrow();
  });
});
