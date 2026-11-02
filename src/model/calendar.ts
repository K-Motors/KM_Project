import { dayParts, isoToDay, weekday, ymdToDay } from './dates';
import type { Calendar } from './types';

/** Easter Sunday (Meeus/Jones/Butcher algorithm). */
export function easter(y: number): number {
  const a = y % 19;
  const b = Math.floor(y / 100);
  const c = y % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return ymdToDay(y, month - 1, day);
}

export function frenchHolidays(y: number): number[] {
  const e = easter(y);
  return [
    ymdToDay(y, 0, 1), // New Year's Day
    e + 1, // Easter Monday
    ymdToDay(y, 4, 1), // Labour Day
    ymdToDay(y, 4, 8), // Victory in Europe Day
    e + 39, // Ascension Day
    e + 50, // Whit Monday
    ymdToDay(y, 6, 14), // Bastille Day
    ymdToDay(y, 7, 15), // Assumption Day
    ymdToDay(y, 10, 1), // All Saints' Day
    ymdToDay(y, 10, 11), // Armistice Day
    ymdToDay(y, 11, 25), // Christmas Day
  ];
}

/** Range of days off, bounds included. */
export type DayRange = [number, number];

// Safeguard against a calendar without any working day.
const MAX_SCAN = 3660;

/**
 * Working calendar. Computations use "boundaries": boundary b is the
 * beginning of day b. A task occupies days [start, end).
 */
export class WorkCalendar {
  private readonly workingDays: Set<number>;
  private readonly holidays = new Set<number>();
  private readonly holidayYears = new Set<number>();

  constructor(
    private readonly cal: Calendar,
    private readonly absences: DayRange[] = [],
  ) {
    this.workingDays = new Set(cal.workingDays);
    for (const h of cal.holidays) this.holidays.add(isoToDay(h));
  }

  /** Task calendar: the project calendar minus the resources' absences. */
  withAbsences(absences: DayRange[]): WorkCalendar {
    return absences.length ? new WorkCalendar(this.cal, [...this.absences, ...absences]) : this;
  }

  get hasAbsences(): boolean {
    return this.absences.length > 0;
  }

  isBaseWorking(day: number): boolean {
    if (!this.workingDays.has(weekday(day))) return false;
    if (this.cal.frenchHolidays) {
      const { y } = dayParts(day);
      if (!this.holidayYears.has(y)) {
        this.holidayYears.add(y);
        for (const h of frenchHolidays(y)) this.holidays.add(h);
      }
    }
    return !this.holidays.has(day);
  }

  isAbsent(day: number): boolean {
    return this.absences.some(([s, e]) => day >= s && day <= e);
  }

  isWorking(day: number): boolean {
    return this.isBaseWorking(day) && !this.isAbsent(day);
  }

  nextWorking(day: number): number {
    for (let i = 0; i < MAX_SCAN; i++) if (this.isWorking(day + i)) return day + i;
    return day;
  }

  prevWorking(day: number): number {
    for (let i = 0; i < MAX_SCAN; i++) if (this.isWorking(day - i)) return day - i;
    return day;
  }

  /** End boundary after n working days counted from boundary b. */
  addWork(b: number, n: number): number {
    if (n <= 0) return b;
    let d = this.nextWorking(b);
    for (let k = 1; k < n; k++) d = this.nextWorking(d + 1);
    return d + 1;
  }

  /** Start boundary such that n working days end at boundary e. */
  subWork(e: number, n: number): number {
    if (n <= 0) return e;
    let d = this.prevWorking(e - 1);
    for (let k = 1; k < n; k++) d = this.prevWorking(d - 1);
    return d;
  }

  /** Shifts a boundary by a (signed) number of working days. */
  shift(b: number, lag: number): number {
    if (lag > 0) return this.addWork(b, lag);
    if (lag < 0) return this.subWork(b, -lag);
    return b;
  }

  /** Number of working days in [s, e). */
  countWork(s: number, e: number): number {
    let n = 0;
    for (let d = s; d < e; d++) if (this.isWorking(d)) n++;
    return n;
  }
}
