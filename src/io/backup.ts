// Emergency backup: the project being edited is copied to the browser storage after each change,
// so that unsaved work can be restored after a crash or a closed tab. It is not a save:
// the backup is removed as soon as the project is saved (or replaced without pending changes).
import { parseProject, serializeProject } from '../model/project';
import type { Project } from '../model/types';

const STORAGE_KEY = 'km-project.backup';

export interface Backup {
  project: Project;
  /** Name of the file the project came from, if any. */
  fileName: string | null;
  /** Time of the backup (ms since epoch). */
  savedAt: number;
}

export function writeBackup(project: Project, fileName: string | null) {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ savedAt: Date.now(), fileName, project: serializeProject(project) }),
    );
  } catch {
    // Storage full or unavailable (private mode, blocked site data): no backup, nothing else to do.
  }
}

export function readBackup(): Backup | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    return { project: parseProject(data.project), fileName: data.fileName ?? null, savedAt: Number(data.savedAt) || 0 };
  } catch {
    return null; // unreadable or invalid backup: ignore it
  }
}

export function clearBackup() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage unavailable: nothing to clear.
  }
}

const DELAY_MS = 1000;
let timer: ReturnType<typeof setTimeout> | undefined;
let pending: (() => void) | undefined;

/** Writes (or clears) the backup after a short delay, so that typing does not write on every key. */
export function scheduleBackup(project: Project, fileName: string | null, dirty: boolean) {
  clearTimeout(timer);
  pending = dirty ? () => writeBackup(project, fileName) : clearBackup;
  timer = setTimeout(flushBackup, DELAY_MS);
}

/** Runs the pending backup now (e.g. when the page is being closed). */
export function flushBackup() {
  clearTimeout(timer);
  pending?.();
  pending = undefined;
}
