// Suggestions while typing the resources of a task ("Alice;Bob[50%]").

/** The entry of the list under the caret: where its name starts and ends. */
interface Entry {
  /** Name typed so far, up to the caret (leading spaces removed). */
  query: string;
  /** Range of the name in the text (the "[50%]" allocation is not part of it). */
  nameStart: number;
  nameEnd: number;
}

function entryAt(text: string, caret: number): Entry {
  const start = text.lastIndexOf(';', caret - 1) + 1;
  const semi = text.indexOf(';', caret);
  const end = semi < 0 ? text.length : semi;
  const bracket = text.indexOf('[', start);
  const nameEnd = bracket >= 0 && bracket < end ? bracket : end;
  let nameStart = start;
  while (nameStart < nameEnd && text[nameStart] === ' ') nameStart++;
  return { query: text.slice(nameStart, Math.max(nameStart, Math.min(caret, nameEnd))), nameStart, nameEnd };
}

const normalize = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase();

/**
 * Resource names to suggest for the entry under the caret: those containing what is typed
 * (case and accents ignored), names starting with it first. Resources already listed in
 * the other entries are left out. Nothing is suggested in the allocation ("[50%]"),
 * nor when the entry already is the only matching name.
 */
export function resourceSuggestions(names: string[], text: string, caret: number): string[] {
  const entry = entryAt(text, caret);
  if (caret > entry.nameEnd) return [];
  const query = normalize(entry.query);
  const typed = normalize(text.slice(entry.nameStart, entry.nameEnd));
  const others = new Set(
    text
      .split(';')
      .map((part) => normalize(part.replace(/\[.*$/, '')))
      .filter((n) => n && n !== typed),
  );
  const candidates = names.filter((n) => n.trim() && !others.has(normalize(n)));
  const starting = candidates.filter((n) => normalize(n).startsWith(query));
  const containing = candidates.filter((n) => !normalize(n).startsWith(query) && normalize(n).includes(query));
  const found = [...starting, ...containing];
  if (found.length === 1 && normalize(found[0]) === typed) return [];
  return found;
}

/**
 * Puts `name` in place of the entry under the caret, keeping its allocation.
 * Returns the new text and the caret position (after the entry).
 */
export function applySuggestion(text: string, caret: number, name: string): { text: string; caret: number } {
  const { nameStart, nameEnd } = entryAt(text, caret);
  const rest = text.slice(nameEnd);
  const next = text.slice(0, nameStart) + name + rest;
  const semi = rest.indexOf(';');
  return { text: next, caret: nameStart + name.length + (semi < 0 ? rest.length : semi) };
}
