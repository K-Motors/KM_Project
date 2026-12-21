/** Calendar date in ISO format "YYYY-MM-DD". */
export type ISODate = string;

/** FS = finish→start, SS = start→start, FF = finish→finish, SF = start→finish. */
export type LinkType = 'FS' | 'SS' | 'FF' | 'SF';

export interface Link {
  /** Id of the predecessor task. */
  taskId: number;
  type: LinkType;
  /** Lag in working days (may be negative). */
  lag: number;
}

export interface Task {
  id: number;
  name: string;
  /** Outline level (0 = root). A task followed by deeper tasks is a summary task. */
  level: number;
  /** Duration in working days; 0 = milestone. */
  duration: number;
  /** "Start no earlier than" constraint (set by typing a date or dragging the bar). */
  constraintStart?: ISODate;
  /** Percent complete, 0–100 (omitted = 0). */
  percentComplete?: number;
  predecessors: Link[];
  /** Free multi-line notes (omitted = none). */
  notes?: string;
  /** Summary task whose subtasks are hidden in the Gantt view (omitted = expanded). */
  collapsed?: boolean;
}

export interface Absence {
  start: ISODate;
  end: ISODate;
  label?: string;
}

export interface Resource {
  id: number;
  name: string;
  /** Capacity in % (100 = full time). */
  capacity: number;
  absences: Absence[];
  /** Groups (trades) the resource belongs to, e.g. "Mechanics" (omitted = none). */
  groups?: string[];
}

export interface Assignment {
  taskId: number;
  resourceId: number;
  /** Allocation in % of the capacity. */
  units: number;
}

export interface Calendar {
  /** Working days of the week (0 = Sunday … 6 = Saturday). */
  workingDays: number[];
  frenchHolidays: boolean;
  /** Additional non-working days. */
  holidays: ISODate[];
}

export interface Project {
  version: 1;
  name: string;
  startDate: ISODate;
  calendar: Calendar;
  tasks: Task[];
  resources: Resource[];
  assignments: Assignment[];
  nextId: number;
}
