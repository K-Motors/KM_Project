import { dayToISO, isoToDay, mondayOf, todayDay } from './dates';
import { clampPercent } from './scheduler';
import type { Absence, Assignment, Calendar, Link, LinkType, Project, Resource, Task } from './types';

export const FILE_FORMAT = 'km-project';
export const FILE_VERSION = 1;
export const FILE_EXTENSION = '.kmproj';

function defaultCalendar(): Calendar {
  return { workingDays: [1, 2, 3, 4, 5], frenchHolidays: true, holidays: [] };
}

export function createEmptyProject(): Project {
  return {
    version: 1,
    name: 'New project',
    startDate: dayToISO(mondayOf(todayDay())),
    calendar: defaultCalendar(),
    tasks: [],
    resources: [],
    assignments: [],
    nextId: 1,
  };
}

export function createDemoProject(): Project {
  const fs = (taskId: number, lag = 0): Link => ({ taskId, type: 'FS', lag });
  const tasks: Task[] = [
    { id: 1, name: 'Scoping', level: 0, duration: 0, predecessors: [] },
    { id: 2, name: 'Write the specifications', level: 1, duration: 5, percentComplete: 100, predecessors: [] },
    { id: 3, name: 'Specifications approved', level: 1, duration: 0, percentComplete: 100, predecessors: [fs(2)] },
    { id: 4, name: 'Implementation', level: 0, duration: 0, predecessors: [fs(3)] },
    { id: 5, name: 'Mockups', level: 1, duration: 4, percentComplete: 50, predecessors: [] },
    { id: 6, name: 'Front-end development', level: 1, duration: 10, predecessors: [fs(5)] },
    { id: 7, name: 'Back-end development', level: 1, duration: 12, predecessors: [{ taskId: 6, type: 'SS', lag: 2 }] },
    { id: 8, name: 'Acceptance testing', level: 1, duration: 5, predecessors: [fs(6), fs(7)] },
    { id: 9, name: 'Go live', level: 0, duration: 0, predecessors: [fs(8)] },
  ];
  const empty = createEmptyProject();
  // Bob is off during the 4th week of the project, which delays the back-end development.
  const week4 = isoToDay(empty.startDate) + 21;
  const resources: Resource[] = [
    { id: 10, name: 'Alice', capacity: 100, absences: [] },
    { id: 11, name: 'Bob', capacity: 100, absences: [{ start: dayToISO(week4), end: dayToISO(week4 + 4), label: 'Vacation' }] },
    { id: 12, name: 'Carol', capacity: 50, absences: [] },
  ];
  const assignments: Assignment[] = [
    { taskId: 2, resourceId: 10, units: 100 },
    { taskId: 2, resourceId: 12, units: 50 },
    { taskId: 5, resourceId: 12, units: 50 },
    { taskId: 6, resourceId: 10, units: 100 },
    // Alice also helps on the back end, which overloads her while both tasks overlap.
    { taskId: 7, resourceId: 11, units: 100 },
    { taskId: 7, resourceId: 10, units: 50 },
    { taskId: 8, resourceId: 10, units: 100 },
    { taskId: 8, resourceId: 11, units: 50 },
  ];
  return { ...empty, name: 'Sample project', tasks, resources, assignments, nextId: 13 };
}

export function serializeProject(p: Project): string {
  return JSON.stringify({ format: FILE_FORMAT, ...p }, null, 2);
}

// --- File reading and validation ---

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const LINK_TYPES: LinkType[] = ['FS', 'SS', 'FF', 'SF'];

function fail(msg: string): never {
  throw new Error(`Invalid project file: ${msg}`);
}
const num = (v: unknown, what: string): number => (typeof v === 'number' && isFinite(v) ? v : fail(what));
const str = (v: unknown, what: string): string => (typeof v === 'string' ? v : fail(what));
const date = (v: unknown, what: string): string => (typeof v === 'string' && ISO.test(v) ? v : fail(what));
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
type Raw = any;

export function parseProject(text: string): Project {
  let raw: Raw;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("The file is not valid JSON.");
  }
  if (!raw || raw.format !== FILE_FORMAT) throw new Error("This file is not a KM Project file.");
  if (raw.version > FILE_VERSION) {
    throw new Error("This file was created with a newer version of the application.");
  }

  const tasks: Task[] = arr(raw.tasks).map((t: Raw, i) => ({
    id: num(t.id, `task ${i + 1} has no id`),
    name: str(t.name ?? '', `name of task ${i + 1}`),
    level: Math.max(0, Math.floor(num(t.level ?? 0, `level of task ${i + 1}`))),
    duration: Math.max(0, Math.round(num(t.duration ?? 1, `duration of task ${i + 1}`))),
    ...(t.constraintStart ? { constraintStart: date(t.constraintStart, `date of task ${i + 1}`) } : {}),
    ...(t.percentComplete ? { percentComplete: clampPercent(num(t.percentComplete, `percent complete of task ${i + 1}`)) } : {}),
    predecessors: arr(t.predecessors).map((l: Raw) => ({
      taskId: num(l.taskId, `link of task ${i + 1}`),
      type: LINK_TYPES.includes(l.type) ? (l.type as LinkType) : 'FS',
      lag: Math.round(num(l.lag ?? 0, `lag of task ${i + 1}`)),
    })),
    ...(t.notes ? { notes: str(t.notes, `notes of task ${i + 1}`) } : {}),
    ...(t.collapsed === true ? { collapsed: true } : {}),
  }));
  const resources: Resource[] = arr(raw.resources).map((r: Raw, i) => ({
    id: num(r.id, `resource ${i + 1} has no id`),
    name: str(r.name ?? '', `name of resource ${i + 1}`),
    capacity: num(r.capacity ?? 100, `capacity of resource ${i + 1}`),
    absences: arr(r.absences).map(
      (a: Raw): Absence => ({
        start: date(a.start, `absence of resource ${i + 1}`),
        end: date(a.end, `absence of resource ${i + 1}`),
        ...(a.label ? { label: String(a.label) } : {}),
      }),
    ),
    ...(arr(r.groups).length ? { groups: arr(r.groups).map((g) => str(g, `group of resource ${i + 1}`)) } : {}),
  }));
  const assignments: Assignment[] = arr(raw.assignments).map((a: Raw) => ({
    taskId: num(a.taskId, 'affectation invalide'),
    resourceId: num(a.resourceId, 'affectation invalide'),
    units: num(a.units ?? 100, 'affectation invalide'),
  }));
  const cal: Raw = raw.calendar ?? {};
  const calendar: Calendar = {
    workingDays: Array.isArray(cal.workingDays) ? cal.workingDays.filter((d: unknown) => typeof d === 'number') : [1, 2, 3, 4, 5],
    frenchHolidays: cal.frenchHolidays !== false,
    holidays: arr(cal.holidays).map((h) => date(h, 'holiday')),
  };

  const maxId = Math.max(0, ...tasks.map((t) => t.id), ...resources.map((r) => r.id));
  return {
    version: 1,
    name: str(raw.name ?? 'Project', 'project name'),
    startDate: date(raw.startDate, 'project start date'),
    calendar,
    tasks,
    resources,
    assignments,
    nextId: Math.max(maxId + 1, typeof raw.nextId === 'number' ? raw.nextId : 0),
  };
}
