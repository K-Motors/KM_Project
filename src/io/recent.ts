// Recently opened or saved project files (desktop app), most recent first.
// Kept in the app's local storage; the files themselves stay readable across restarts
// thanks to the persisted file access scope (see src-tauri/src/lib.rs).
import { create } from 'zustand';
import type { DesktopFile } from './file';

const STORAGE_KEY = 'km-project.recent';
const MAX_FILES = 10;

function read(): DesktopFile[] {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(data)
      ? data.filter((f) => typeof f?.path === 'string' && typeof f?.name === 'string').slice(0, MAX_FILES)
      : [];
  } catch {
    return []; // unreadable list or storage unavailable
  }
}

function write(files: DesktopFile[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(files));
  } catch {
    // Storage full or unavailable: the list is only kept for this session.
  }
}

interface RecentFiles {
  files: DesktopFile[];
  /** Puts the file at the top of the list. */
  add(file: DesktopFile): void;
  remove(path: string): void;
  clear(): void;
}

export const useRecentFiles = create<RecentFiles>()((set, get) => {
  const update = (files: DesktopFile[]) => {
    write(files);
    set({ files });
  };
  return {
    files: read(),
    add: (file) => update([{ path: file.path, name: file.name }, ...get().files.filter((f) => f.path !== file.path)].slice(0, MAX_FILES)),
    remove: (path) => update(get().files.filter((f) => f.path !== path)),
    clear: () => update([]),
  };
});
