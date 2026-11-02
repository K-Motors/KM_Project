// Text ⇄ value conversion for the editable table cells.
import type { Assignment, Link, LinkType, Resource, Task } from './types';

// French codes (as in the French version of ProjectLibre) are accepted as input too.
const LABEL_TYPE: Record<string, LinkType> = {
  FS: 'FS', SS: 'SS', FF: 'FF', SF: 'SF',
  FD: 'FS', DD: 'SS', DF: 'SF',
};

export function formatPercent(p: number): string {
  return `${p}%`;
}

/** "50" or "50%", between 0 and 100. Returns null if invalid. */
export function parsePercent(text: string): number | null {
  const m = /^(\d+(?:[.,]\d+)?)\s*%?$/.exec(text.trim());
  if (!m) return null;
  const n = Math.round(parseFloat(m[1].replace(',', '.')));
  return n <= 100 ? n : null;
}

export function formatDuration(days: number): string {
  return `${days} d`;
}

/** "5", "5d", "5 days", "2w" (5-day weeks). French units (j, s) are accepted too. Returns null if invalid. */
export function parseDuration(text: string): number | null {
  const m = /^(\d+(?:[.,]\d+)?)\s*(d|days?|j|jours?|w|wk|weeks?|s|sem|semaines?)?$/i.exec(text.trim());
  if (!m) return null;
  const n = parseFloat(m[1].replace(',', '.'));
  const week = m[2] && /^[ws]/i.test(m[2]);
  return Math.round(week ? n * 5 : n);
}

/** E.g. "2;3SS+2d;5FF-1d" — numbers are row numbers. */
export function formatPredecessors(links: Link[], tasks: Task[]): string {
  return links
    .map((l) => {
      const row = tasks.findIndex((t) => t.id === l.taskId) + 1;
      if (!row) return '';
      const type = l.type === 'FS' && !l.lag ? '' : l.type;
      const lag = l.lag ? `${l.lag > 0 ? '+' : ''}${l.lag}d` : '';
      return `${row}${type}${lag}`;
    })
    .filter(Boolean)
    .join(';');
}

export function parsePredecessors(text: string, tasks: Task[], selfId: number): Link[] | string {
  const links: Link[] = [];
  for (const part of text.split(/[;,]/).map((s) => s.trim()).filter(Boolean)) {
    const m = /^(\d+)\s*([a-z]{2})?\s*(?:([+-])\s*(\d+)\s*[dj]?)?$/i.exec(part);
    if (!m) return `"${part}" is not understood (e.g. 3, 3FS+2d, 4SS).`;
    const task = tasks[+m[1] - 1];
    if (!task) return `Task ${m[1]} does not exist.`;
    if (task.id === selfId) return `A task cannot depend on itself.`;
    const type = m[2] ? LABEL_TYPE[m[2].toUpperCase()] : 'FS';
    if (!type) return `Unknown link type "${m[2]}" (FS, SS, FF or SF).`;
    const lag = m[4] ? (m[3] === '-' ? -1 : 1) * +m[4] : 0;
    if (!links.some((l) => l.taskId === task.id)) links.push({ taskId: task.id, type, lag });
  }
  return links;
}

/** E.g. "Alice;Bob[50%]" — units are omitted when 100%. */
export function formatAssignments(taskId: number, assignments: Assignment[], resources: Resource[]): string {
  return assignments
    .filter((a) => a.taskId === taskId)
    .map((a) => {
      const r = resources.find((r) => r.id === a.resourceId);
      if (!r) return '';
      return a.units === 100 ? r.name : `${r.name}[${a.units}%]`;
    })
    .filter(Boolean)
    .join(';');
}

/** Parses "Alice;Bob[50%]". Returns an error message if invalid. */
export function parseAssignments(text: string): { name: string; units: number }[] | string {
  const entries: { name: string; units: number }[] = [];
  for (const part of text.split(';').map((s) => s.trim()).filter(Boolean)) {
    const m = /^(.*?)\s*(?:\[\s*(\d+(?:[.,]\d+)?)\s*%?\s*\])?$/.exec(part);
    const name = m?.[1].trim();
    if (!m || !name || /[[\]]/.test(name)) return `"${part}" is not understood (e.g. Alice;Bob[50%]).`;
    const units = m[2] ? Math.round(parseFloat(m[2].replace(',', '.'))) : 100;
    if (units <= 0 || units > 1000) return `Invalid allocation for ${name} (1% to 1000%).`;
    if (entries.some((e) => e.name.toLowerCase() === name.toLowerCase())) return `${name} is listed twice.`;
    entries.push({ name, units });
  }
  return entries;
}
