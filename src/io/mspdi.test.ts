// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { dayToISO } from '../model/dates';
import { displayEnd, displayStart, scheduleProject } from '../model/scheduler';
import { importMspdi, isMspdi } from './mspdi';

// Shaped like a ProjectLibre "MS Project XML" export.
const XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Project xmlns="http://schemas.microsoft.com/project">
  <Name>website.xml</Name>
  <Title>Website</Title>
  <StartDate>2026-01-05T08:00:00</StartDate>
  <MinutesPerDay>480</MinutesPerDay>
  <CalendarUID>1</CalendarUID>
  <Calendars>
    <Calendar>
      <UID>1</UID><Name>Standard</Name><IsBaseCalendar>1</IsBaseCalendar>
      <WeekDays>
        <WeekDay><DayType>1</DayType><DayWorking>0</DayWorking></WeekDay>
        <WeekDay><DayType>2</DayType><DayWorking>1</DayWorking></WeekDay>
        <WeekDay><DayType>3</DayType><DayWorking>1</DayWorking></WeekDay>
        <WeekDay><DayType>4</DayType><DayWorking>1</DayWorking></WeekDay>
        <WeekDay><DayType>5</DayType><DayWorking>1</DayWorking></WeekDay>
        <WeekDay><DayType>6</DayType><DayWorking>1</DayWorking></WeekDay>
        <WeekDay><DayType>7</DayType><DayWorking>0</DayWorking></WeekDay>
        <WeekDay>
          <DayType>0</DayType><DayWorking>0</DayWorking>
          <TimePeriod><FromDate>2026-01-12T00:00:00</FromDate><ToDate>2026-01-12T23:59:00</ToDate></TimePeriod>
        </WeekDay>
      </WeekDays>
    </Calendar>
    <Calendar>
      <UID>2</UID><Name>Bob</Name><IsBaseCalendar>0</IsBaseCalendar><BaseCalendarUID>1</BaseCalendarUID>
      <Exceptions>
        <Exception>
          <TimePeriod><FromDate>2026-01-07T00:00:00</FromDate><ToDate>2026-01-08T23:59:00</ToDate></TimePeriod>
          <Name>Vacation</Name><DayWorking>0</DayWorking>
        </Exception>
      </Exceptions>
    </Calendar>
  </Calendars>
  <Tasks>
    <Task><UID>0</UID><ID>0</ID><Name>Website</Name><OutlineLevel>0</OutlineLevel><Summary>1</Summary></Task>
    <Task><UID>10</UID><ID>1</ID><Name>Design</Name><OutlineLevel>1</OutlineLevel><Summary>1</Summary>
      <Duration>PT80H0M0S</Duration></Task>
    <Task><UID>11</UID><ID>2</ID><Name>Mockups</Name><OutlineLevel>2</OutlineLevel>
      <Duration>PT24H0M0S</Duration><PercentComplete>50</PercentComplete>
      <Notes>Two variants.
Ask the client.</Notes></Task>
    <Task><UID>12</UID><ID>3</ID><Name>Review</Name><OutlineLevel>2</OutlineLevel>
      <Duration>PT12H0M0S</Duration>
      <PredecessorLink><PredecessorUID>11</PredecessorUID><Type>1</Type><LinkLag>9600</LinkLag><LagFormat>7</LagFormat></PredecessorLink>
    </Task>
    <Task><UID>13</UID><ID>4</ID><Name>Approved</Name><OutlineLevel>1</OutlineLevel><Milestone>1</Milestone>
      <Duration>PT0H0M0S</Duration>
      <PredecessorLink><PredecessorUID>12</PredecessorUID><Type>1</Type></PredecessorLink>
    </Task>
    <Task><UID>14</UID><ID>5</ID><Name>Build</Name><OutlineLevel>1</OutlineLevel>
      <Duration>PT40H0M0S</Duration><ConstraintType>4</ConstraintType><ConstraintDate>2026-02-02T08:00:00</ConstraintDate>
      <PredecessorLink><PredecessorUID>11</PredecessorUID><Type>3</Type><LinkLag>4800</LinkLag><LagFormat>7</LagFormat></PredecessorLink>
    </Task>
  </Tasks>
  <Resources>
    <Resource><UID>0</UID><ID>0</ID></Resource>
    <Resource><UID>1</UID><ID>1</ID><Name>Alice</Name><Group>Mechanics, electronics</Group><Type>1</Type><MaxUnits>1.00</MaxUnits><CalendarUID>1</CalendarUID></Resource>
    <Resource><UID>2</UID><ID>2</ID><Name>Bob</Name><Group>Electronics</Group><Type>1</Type><MaxUnits>0.50</MaxUnits><CalendarUID>2</CalendarUID></Resource>
    <Resource><UID>3</UID><ID>3</ID><Name>Concrete</Name><Type>0</Type></Resource>
  </Resources>
  <Assignments>
    <Assignment><UID>1</UID><TaskUID>11</TaskUID><ResourceUID>1</ResourceUID><Units>1</Units></Assignment>
    <Assignment><UID>2</UID><TaskUID>11</TaskUID><ResourceUID>2</ResourceUID><Units>0.5</Units></Assignment>
    <Assignment><UID>3</UID><TaskUID>14</TaskUID><ResourceUID>-65535</ResourceUID><Units>1</Units></Assignment>
  </Assignments>
</Project>`;

describe('MS Project XML import', () => {
  const { project: p, warnings } = importMspdi(XML);

  it('recognises MSPDI files', () => {
    expect(isMspdi(XML)).toBe(true);
    expect(isMspdi('{"format":"km-project"}')).toBe(false);
  });

  it('imports the project and its calendar', () => {
    expect(p.name).toBe('Website');
    expect(p.startDate).toBe('2026-01-05');
    expect(p.calendar).toEqual({ workingDays: [1, 2, 3, 4, 5], frenchHolidays: false, holidays: ['2026-01-12'] });
  });

  it('imports tasks, hierarchy, durations, links and constraints', () => {
    expect(p.tasks.map((t) => [t.name, t.level, t.duration])).toEqual([
      ['Design', 0, 10],
      ['Mockups', 1, 3],
      ['Review', 1, 2], // 1.5 day rounded
      ['Approved', 0, 0],
      ['Build', 0, 5],
    ]);
    const [, mockups, review, , build] = p.tasks;
    expect(mockups.percentComplete).toBe(50);
    expect(mockups.notes).toBe('Two variants.\nAsk the client.');
    expect(review.notes).toBeUndefined();
    expect(review.predecessors).toEqual([{ taskId: mockups.id, type: 'FS', lag: 2 }]);
    expect(build.predecessors).toEqual([{ taskId: mockups.id, type: 'SS', lag: 1 }]);
    expect(build.constraintStart).toBe('2026-02-02');
  });

  it('imports work resources, their days off and assignments', () => {
    expect(p.resources.map((r) => [r.name, r.capacity, r.absences])).toEqual([
      ['Alice', 100, []],
      ['Bob', 50, [{ start: '2026-01-07', end: '2026-01-08', label: 'Vacation' }]],
    ]);
    const [alice, bob] = p.resources;
    expect(alice.groups).toEqual(['Mechanics', 'electronics']);
    expect(bob.groups).toEqual(['electronics']); // spelling of the group already imported
    expect(p.assignments).toEqual([
      { taskId: p.tasks[1].id, resourceId: alice.id, units: 100 },
      { taskId: p.tasks[1].id, resourceId: bob.id, units: 50 },
    ]);
  });

  it('reports what was not imported exactly', () => {
    expect(warnings).toContain('Durations that are not whole days were rounded to the nearest day');
    expect(warnings).toContain('Material resources were ignored');
  });

  it('produces a project that schedules as expected', () => {
    const s = scheduleProject(p);
    const dates = (i: number) => {
      const ts = s.tasks.get(p.tasks[i].id)!;
      return [dayToISO(displayStart(ts, s.baseCal)), dayToISO(displayEnd(ts, s.baseCal))];
    };
    // Mockups: 3 days from Mon 05, Bob off on 07–08 → finishes Fri 09.
    expect(dates(1)).toEqual(['2026-01-05', '2026-01-09']);
    // Review: 2 working days of lag (Mon 12 is a holiday: Tue 13, Wed 14) → Thu 15 to Fri 16.
    expect(dates(2)).toEqual(['2026-01-15', '2026-01-16']);
    expect(scheduleProject(p).errors).toEqual([]);
  });

  it('rejects other XML files', () => {
    expect(() => importMspdi('<html></html>')).toThrow();
    expect(() => importMspdi('<Project><Tasks>')).toThrow();
  });
});
