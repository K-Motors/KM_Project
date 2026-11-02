// Opening / saving project files.
// Desktop app (Tauri): system dialogs and direct file access (see desktop.ts).
// Chrome and Edge: File System Access API (true "Save" back to the same file).
// Other browsers: classic file picker and download.
import { isTauri } from '@tauri-apps/api/core';
import { FILE_EXTENSION, parseProject, serializeProject } from '../model/project';
import type { Project } from '../model/types';
import { importMspdi, isMspdi } from './mspdi';

/** True in the desktop app. */
export const isDesktop = isTauri();

interface BrowserFileHandle {
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<{ write(data: string): Promise<void>; close(): Promise<void> }>;
}

/** File on the user's disk, in the desktop app. */
export interface DesktopFile {
  path: string;
  name: string;
}

/** Reference to the file being edited, used by "Save" to write back to it. */
export type FileHandle = BrowserFileHandle | DesktopFile;

interface PickerWindow {
  showOpenFilePicker?(opts: object): Promise<BrowserFileHandle[]>;
  showSaveFilePicker?(opts: object): Promise<BrowserFileHandle>;
}

const picker = window as unknown as PickerWindow;
const FILE_TYPES = [{ description: 'KM Project', accept: { 'application/json': [FILE_EXTENSION] } }];
const OPEN_TYPES = [
  { description: 'KM Project or MS Project XML', accept: { 'application/json': [FILE_EXTENSION], 'application/xml': ['.xml'] } },
  ...FILE_TYPES,
  { description: 'MS Project XML (ProjectLibre)', accept: { 'application/xml': ['.xml'] } },
];

const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';

export interface OpenResult {
  project: Project;
  /** Null for an imported file: it must be saved as a new .kmproj file. */
  handle: FileHandle | null;
  name: string | null;
  /** Set when the file was imported from MS Project XML. */
  importWarnings?: string[];
}

/** Reads a .kmproj file, or imports an MS Project XML file (as saved by ProjectLibre). */
export function readProject(content: string, fileName: string, handle: FileHandle | null): OpenResult {
  if (isMspdi(content)) {
    const { project, warnings } = importMspdi(content, fileName.replace(/\.[^.]*$/, ''));
    return { project, handle: null, name: null, importWarnings: warnings };
  }
  return { project: parseProject(content), handle, name: fileName };
}

/** Returns null if the user cancels. Throws if the file is invalid. */
export async function openProjectFile(): Promise<OpenResult | null> {
  if (isDesktop) return (await import('./desktop')).openDesktopFile();
  if (picker.showOpenFilePicker) {
    try {
      const [handle] = await picker.showOpenFilePicker({ types: OPEN_TYPES, multiple: false });
      const file = await handle.getFile();
      return readProject(await file.text(), file.name, handle);
    } catch (e) {
      if (isAbort(e)) return null;
      throw e;
    }
  }
  const file = await pickFileFallback();
  if (!file) return null;
  return readProject(await file.text(), file.name, null);
}

function pickFileFallback(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = `${FILE_EXTENSION},.json,.xml`;
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}

export function suggestedFileName(project: Project): string {
  const base = project.name.trim().replace(/[\\/:*?"<>|]+/g, '_') || 'project';
  return base + FILE_EXTENSION;
}

/**
 * Saves the project. Without a `handle` (or for "Save as"), asks for a location.
 * Returns null if the user cancels.
 */
export async function saveProjectFile(
  project: Project,
  handle: FileHandle | null,
  saveAs: boolean,
): Promise<{ handle: FileHandle | null; name: string } | null> {
  if (isDesktop) return (await import('./desktop')).saveDesktopFile(project, handle as DesktopFile | null, saveAs);
  const data = serializeProject(project);
  if (picker.showSaveFilePicker) {
    try {
      let h = handle as BrowserFileHandle | null;
      if (!h || saveAs) {
        h = await picker.showSaveFilePicker({ types: FILE_TYPES, suggestedName: suggestedFileName(project) });
      }
      const w = await h.createWritable();
      await w.write(data);
      await w.close();
      return { handle: h, name: h.name };
    } catch (e) {
      if (isAbort(e)) return null;
      throw e;
    }
  }
  const name = suggestedFileName(project);
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { handle: null, name };
}
