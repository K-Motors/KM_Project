import { describe, expect, it } from 'vitest';
import { moveTaskTo } from './ops';
import { expandAll, hiddenByCollapse, outlineDepth, reveal, setCollapsed, showToLevel, shownAncestor, withoutCollapsed } from './outline';
import { createEmptyProject, parseProject, serializeProject } from './project';
import type { Project, Task } from './types';

// 1 Phase A          (level 0)
// 2   Design         (level 1)
// 3     Sketch       (level 2)
// 4   Build          (level 1)
// 5 Phase B          (level 0)
// 6   Test           (level 1)
// 7 Go live          (level 0)
const LEVELS = [0, 1, 2, 1, 0, 1, 0];
const project = (collapsed: number[] = []): Project => ({
  ...createEmptyProject(),
  tasks: LEVELS.map((level, i): Task => ({
    id: i + 1,
    name: `T${i + 1}`,
    level,
    duration: 1,
    predecessors: [],
    ...(collapsed.includes(i + 1) ? { collapsed: true } : {}),
  })),
  nextId: 8,
});
const collapsedIds = (p: Project) => p.tasks.filter((t) => t.collapsed).map((t) => t.id);
const shown = (p: Project) => withoutCollapsed(p.tasks, p.tasks.map((_, i) => i)).map((i) => p.tasks[i].id);

describe('outline', () => {
  it('hides the subtasks of collapsed summary tasks', () => {
    expect(shown(project())).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(shown(project([1]))).toEqual([1, 5, 6, 7]);
    expect(shown(project([2]))).toEqual([1, 2, 4, 5, 6, 7]);
    expect(shown(project([1, 2, 5]))).toEqual([1, 5, 7]);
  });

  it('ignores the flag left on a task that is no longer a summary task', () => {
    expect(hiddenByCollapse(project([4, 7]).tasks).some(Boolean)).toBe(false);
  });

  it('applies to the rows kept by the filter', () => {
    const p = project([1]);
    expect(withoutCollapsed(p.tasks, [0, 1, 4, 5])).toEqual([0, 4, 5]);
  });

  it('collapses only summary tasks', () => {
    expect(collapsedIds(setCollapsed(project(), 2, true))).toEqual([2]);
    const p = project();
    expect(setCollapsed(p, 3, true)).toBe(p);
    expect(setCollapsed(p, 1, false)).toBe(p);
    expect(collapsedIds(setCollapsed(project([1, 5]), 1, false))).toEqual([5]);
  });

  it('expands everything', () => {
    expect(collapsedIds(expandAll(project([1, 2, 7])))).toEqual([]);
    const p = project();
    expect(expandAll(p)).toBe(p);
  });

  it('shows the outline down to a level', () => {
    expect(outlineDepth(project().tasks)).toBe(3);
    expect(collapsedIds(showToLevel(project(), 1))).toEqual([1, 2, 5]);
    expect(collapsedIds(showToLevel(project([1]), 2))).toEqual([2]);
    expect(collapsedIds(showToLevel(project([1, 2]), 3))).toEqual([]);
  });

  it('reveals a hidden task by expanding its summary tasks', () => {
    expect(collapsedIds(reveal(project([1, 2, 5]), 3))).toEqual([5]);
    const p = project([5]);
    expect(reveal(p, 3)).toBe(p);
  });

  it('finds the closest task shown for the selection', () => {
    const p = project([1, 2]);
    const rows = withoutCollapsed(p.tasks, p.tasks.map((_, i) => i));
    expect(shownAncestor(p.tasks, rows, 3)).toBe(1);
    expect(shownAncestor(p.tasks, rows, 6)).toBe(6);
    expect(shownAncestor(p.tasks, [], 6)).toBe(null);
  });

  it('drops a task below a collapsed summary task as its sibling', () => {
    const p = project([1]);
    const hidden = hiddenByCollapse(p.tasks);
    // Task 7 dropped right below the collapsed "Phase A" row: the gap before task 5 (index 4).
    const moved = moveTaskTo(p, 7, 4, hidden);
    expect(moved.tasks.map((t) => `${t.id}:${t.level}`).join(' ')).toBe('1:0 2:1 3:2 4:1 7:0 5:0 6:1');
    // Without the collapse, it would have become a subtask of "Phase A".
    expect(moveTaskTo(p, 7, 4).tasks[4]).toMatchObject({ id: 7, level: 1 });
  });

  it('saves the collapsed state with the project', () => {
    const p = parseProject(serializeProject(project([1])));
    expect(collapsedIds(p)).toEqual([1]);
    expect(p.tasks[1]).not.toHaveProperty('collapsed');
  });
});
