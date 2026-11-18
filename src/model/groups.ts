// Resource groups (trades such as "Mechanics" or "Electronics"): a resource may belong to several.
import type { Project, Resource } from './types';

const key = (g: string) => g.trim().toLowerCase();

/** Every group used by the project's resources, case-insensitively unique, sorted. */
export function projectGroups(project: Project): string[] {
  const seen = new Map<string, string>();
  for (const r of project.resources) for (const g of r.groups ?? []) if (!seen.has(key(g))) seen.set(key(g), g);
  return [...seen.values()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
}

/**
 * Groups typed as text, separated by ";" or ",". Duplicates are dropped (case ignored), and a group
 * already used in `known` keeps its spelling, so that "mechanics" joins "Mechanics".
 */
export function parseGroups(text: string, known: string[] = []): string[] {
  const out: string[] = [];
  for (const part of text.split(/[;,]/)) {
    const g = part.trim().replace(/\s+/g, ' ');
    if (!g || out.some((o) => key(o) === key(g))) continue;
    out.push(known.find((k) => key(k) === key(g)) ?? g);
  }
  return out;
}

export const formatGroups = (groups: string[] | undefined) => (groups ?? []).join('; ');

/** True if the resource belongs to the group (case ignored). */
export const inGroup = (r: Resource, group: string) => (r.groups ?? []).some((g) => key(g) === key(group));

/** The group as spelled in the project, or null if no resource belongs to it any more. */
export const existingGroup = (project: Project, group: string | null) =>
  group === null ? null : (projectGroups(project).find((g) => key(g) === key(group)) ?? null);
