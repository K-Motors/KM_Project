// Import of MS Project XML files (MSPDI), the format ProjectLibre saves as "MS Project XML".
// Reference: https://learn.microsoft.com/office-project/xml-data-interchange/project-xml-data-interchange-schema-reference
import { dayToISO, isoToDay } from '../model/dates';
import { parseGroups, projectGroups } from '../model/groups';
import { createEmptyProject } from '../model/project';
import { clampPercent } from '../model/scheduler';
import type { Absence, Assignment, Calendar, Link, LinkType, Project, Resource, Task } from '../model/types';

export interface ImportResult {
  project: Project;
  /** What could not be imported exactly, for the import report. */
  warnings: string[];
}

// MSPDI link types: 0 = FF, 1 = FS, 2 = SF, 3 = SS.
const LINK_TYPES: LinkType[] = ['FF', 'FS', 'SF', 'SS'];
// Lag formats expressed in elapsed time (calendar days) and in percent of the predecessor duration.
const ELAPSED_LAG_FORMATS = new Set([4, 6, 8, 10, 12]);
const PERCENT_LAG_FORMATS = new Set([19, 20]);
// Constraint types: 2 = Must Start On, 4 = Start No Earlier Than.
const START_CONSTRAINTS = new Set([2, 4]);
const ASAP = 0;
const UNASSIGNED_RESOURCE = -65535;

export function isMspdi(text: string): boolean {
  return /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<Project[\s>]/.test(text);
}

/** Direct child elements with the given tag name (MSPDI uses a default namespace). */
function children(el: Element | null, tag: string): Element[] {
  if (!el) return [];
  return Array.from(el.children).filter((c) => c.localName === tag);
}
const child = (el: Element | null, tag: string) => children(el, tag)[0] ?? null;
const text = (el: Element | null, tag: string) => child(el, tag)?.textContent?.trim() ?? '';
const num = (el: Element | null, tag: string, fallback = 0) => {
  const v = parseFloat(text(el, tag));
  return isFinite(v) ? v : fallback;
};
const flag = (el: Element | null, tag: string) => text(el, tag) === '1';
/** "2026-11-02T08:00:00" → "2026-11-02". */
const datePart = (s: string) => (/^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : '');

/** ISO 8601 duration ("PT40H0M0S", "P2DT4H") → minutes. */
function durationMinutes(s: string): number {
  const m = /^-?P(?:(\d+(?:\.\d+)?)Y)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(s);
  if (!m) return 0;
  const [, , , d, h, min, sec] = m.map((v) => parseFloat(v ?? '0'));
  return d * 24 * 60 + h * 60 + min + sec / 60;
}

/** Collects warnings, grouping identical messages ("… (3 tasks)"). */
class Report {
  private counts = new Map<string, number>();
  add(msg: string) {
    this.counts.set(msg, (this.counts.get(msg) ?? 0) + 1);
  }
  list(): string[] {
    return [...this.counts].map(([msg, n]) => (n > 1 ? `${msg} (×${n})` : msg));
  }
}

/** Non-working exceptions of a calendar, as date ranges (bounds included). */
function nonWorkingExceptions(cal: Element | null): { start: string; end: string; name: string }[] {
  const ranges: { start: string; end: string; name: string }[] = [];
  const add = (el: Element, name: string) => {
    for (const tp of children(el, 'TimePeriod')) {
      const start = datePart(text(tp, 'FromDate'));
      const end = datePart(text(tp, 'ToDate'));
      if (start && end && end >= start) ranges.push({ start, end, name });
    }
  };
  // MS Project 2007+ format.
  for (const ex of children(child(cal, 'Exceptions'), 'Exception')) {
    if (!flag(ex, 'DayWorking')) add(ex, text(ex, 'Name'));
  }
  // Older format, still written by ProjectLibre: WeekDay entries with DayType 0.
  for (const wd of children(child(cal, 'WeekDays'), 'WeekDay')) {
    if (text(wd, 'DayType') === '0' && !flag(wd, 'DayWorking')) add(wd, '');
  }
  return ranges;
}

/** Working days of the week (0 = Sunday), or null if the calendar does not define them. */
function workingDays(cal: Element | null): number[] | null {
  const days = new Set<number>();
  let defined = false;
  for (const wd of children(child(cal, 'WeekDays'), 'WeekDay')) {
    const type = num(wd, 'DayType', 0); // 1 = Sunday … 7 = Saturday
    if (type < 1 || type > 7) continue;
    defined = true;
    if (flag(wd, 'DayWorking')) days.add(type - 1);
  }
  return defined ? [...days].sort() : null;
}

export function importMspdi(xml: string, fallbackName = 'Imported project'): ImportResult {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('The XML file is malformed.');
  const root = doc.documentElement;
  if (root.localName !== 'Project') throw new Error('This XML file is not an MS Project / ProjectLibre file.');
  const report = new Report();

  const minutesPerDay = num(root, 'MinutesPerDay', 480) || 480;
  const toDays = (minutes: number) => minutes / minutesPerDay;
  const empty = createEmptyProject();
  const startDate = datePart(text(root, 'StartDate')) || empty.startDate;

  // --- Calendars ---
  const calendars = new Map(children(child(root, 'Calendars'), 'Calendar').map((c) => [text(c, 'UID'), c]));
  const baseCal = calendars.get(text(root, 'CalendarUID')) ?? [...calendars.values()].find((c) => flag(c, 'IsBaseCalendar')) ?? null;
  const holidays = new Set<string>();
  for (const r of nonWorkingExceptions(baseCal)) {
    for (let d = isoToDay(r.start); d <= isoToDay(r.end); d++) holidays.add(dayToISO(d));
  }
  const calendar: Calendar = {
    workingDays: workingDays(baseCal) ?? [1, 2, 3, 4, 5],
    // Imported dates should match the source file, which has its own holidays.
    frenchHolidays: false,
    holidays: [...holidays].sort(),
  };

  // --- Tasks ---
  let nextId = 1;
  const taskIds = new Map<string, number>(); // MSPDI UID → our id
  const rawTasks = children(child(root, 'Tasks'), 'Task')
    .filter((t) => num(t, 'OutlineLevel', 1) > 0 && !flag(t, 'IsNull')) // level 0 is the project summary
    .sort((a, b) => num(a, 'ID') - num(b, 'ID'));
  for (const t of rawTasks) taskIds.set(text(t, 'UID'), nextId++);

  const tasks: Task[] = rawTasks.map((t) => {
    const id = taskIds.get(text(t, 'UID'))!;
    const name = text(t, 'Name') || `Task ${id}`;
    const exact = toDays(durationMinutes(text(t, 'Duration')));
    let duration = flag(t, 'Milestone') ? 0 : Math.round(exact);
    if (!flag(t, 'Milestone') && exact > 0 && duration === 0) duration = 1;
    if (!flag(t, 'Summary') && Math.abs(exact - duration) > 0.01) {
      report.add('Durations that are not whole days were rounded to the nearest day');
    }

    const predecessors: Link[] = [];
    for (const l of children(t, 'PredecessorLink')) {
      const pred = taskIds.get(text(l, 'PredecessorUID'));
      if (pred === undefined) {
        report.add('Links to tasks outside the project were ignored');
        continue;
      }
      const format = num(l, 'LagFormat', 7);
      let lag = 0;
      if (PERCENT_LAG_FORMATS.has(format)) {
        report.add('Lags expressed as a percentage were ignored');
      } else {
        const minutes = num(l, 'LinkLag') / 10; // LinkLag is in tenths of minutes
        const exactLag = ELAPSED_LAG_FORMATS.has(format) ? minutes / 1440 : toDays(minutes);
        lag = Math.round(exactLag);
        if (ELAPSED_LAG_FORMATS.has(format)) report.add('Elapsed-time lags were converted to working days');
        else if (Math.abs(exactLag - lag) > 0.01) report.add('Lags that are not whole days were rounded to the nearest day');
      }
      predecessors.push({ taskId: pred, type: LINK_TYPES[num(l, 'Type', 1)] ?? 'FS', lag });
    }

    const task: Task = { id, name, level: num(t, 'OutlineLevel', 1) - 1, duration, predecessors };
    const constraint = num(t, 'ConstraintType', ASAP);
    const constraintDate = datePart(text(t, 'ConstraintDate'));
    if (START_CONSTRAINTS.has(constraint) && constraintDate) task.constraintStart = constraintDate;
    else if (constraint !== ASAP && !flag(t, 'Summary')) {
      report.add('Constraints other than "start no earlier than" / "must start on" were ignored');
    }
    const pct = clampPercent(num(t, 'PercentComplete'));
    if (pct) task.percentComplete = pct;
    const notes = text(t, 'Notes');
    if (notes) task.notes = notes;
    return task;
  });

  // --- Resources ---
  const resourceIds = new Map<string, number>();
  const resources: Resource[] = [];
  for (const r of children(child(root, 'Resources'), 'Resource')) {
    const name = text(r, 'Name');
    if (!name) continue; // UID 0 is an unnamed placeholder
    if (text(r, 'Type') === '0') {
      report.add('Material resources were ignored');
      continue;
    }
    if (resources.some((x) => x.name.toLowerCase() === name.toLowerCase())) {
      report.add('Resources with a duplicate name were merged');
      resourceIds.set(text(r, 'UID'), resources.find((x) => x.name.toLowerCase() === name.toLowerCase())!.id);
      continue;
    }
    const resCal = calendars.get(text(r, 'CalendarUID')) ?? null;
    // The project calendar's days off are holidays, not personal days off.
    const isHoliday = (a: { start: string; end: string }) => {
      for (let d = isoToDay(a.start); d <= isoToDay(a.end); d++) if (!holidays.has(dayToISO(d))) return false;
      return true;
    };
    const own = resCal === baseCal ? [] : nonWorkingExceptions(resCal).filter((a) => !isHoliday(a));
    const absences: Absence[] = own.map((a) => ({
      start: a.start,
      end: a.end,
      ...(a.name ? { label: a.name } : {}),
    }));
    const days = workingDays(resCal);
    if (days && days.join() !== calendar.workingDays.join()) {
      report.add('Resource-specific working weeks were not imported (only days off are)');
    }
    const id = nextId++;
    resourceIds.set(text(r, 'UID'), id);
    const groups = parseGroups(text(r, 'Group'), projectGroups({ ...empty, resources }));
    resources.push({ id, name, capacity: Math.round(num(r, 'MaxUnits', 1) * 100) || 100, absences, ...(groups.length ? { groups } : {}) });
  }

  // --- Assignments ---
  const summaryIds = new Set(tasks.filter((t, i) => tasks[i + 1]?.level > t.level).map((t) => t.id));
  const assignments: Assignment[] = [];
  for (const a of children(child(root, 'Assignments'), 'Assignment')) {
    if (num(a, 'ResourceUID') === UNASSIGNED_RESOURCE) continue;
    const taskId = taskIds.get(text(a, 'TaskUID'));
    const resourceId = resourceIds.get(text(a, 'ResourceUID'));
    if (taskId === undefined || resourceId === undefined) continue;
    if (summaryIds.has(taskId)) {
      report.add('Resources assigned to summary tasks were ignored');
      continue;
    }
    if (assignments.some((x) => x.taskId === taskId && x.resourceId === resourceId)) continue;
    assignments.push({ taskId, resourceId, units: Math.round(num(a, 'Units', 1) * 100) || 100 });
  }

  const name = text(root, 'Title') || text(root, 'Name').replace(/\.(xml|pod|mpp)$/i, '') || fallbackName;
  return {
    project: { ...empty, name, startDate, calendar, tasks, resources, assignments, nextId },
    warnings: report.list(),
  };
}
