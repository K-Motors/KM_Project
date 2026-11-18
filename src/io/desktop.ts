// Desktop app (Tauri) integration: system file dialogs, direct file access, files opened
// from the file manager, recent files, window title and close confirmation.
// Only loaded in the desktop app (dynamic imports), so the web version does not ship it.
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { ask, open, save } from '@tauri-apps/plugin-dialog';
import { readTextFile, writeTextFile } from '@tauri-apps/plugin-fs';
import { confirmDiscard, showOpened } from '../actions';
import { FILE_EXTENSION, serializeProject } from '../model/project';
import type { Project } from '../model/types';
import { useStore } from '../store';
import { windowTitle } from '../version';
import { flushBackup } from './backup';
import { readProject, suggestedFileName, type DesktopFile, type OpenResult } from './file';
import { useRecentFiles } from './recent';

const fileName = (path: string) => path.split(/[\\/]/).pop() ?? path;

async function openPath(path: string): Promise<OpenResult> {
  return readProject(await readTextFile(path), fileName(path), { path, name: fileName(path) });
}

/** Returns null if the user cancels. */
export async function openDesktopFile(): Promise<OpenResult | null> {
  const path = await open({
    multiple: false,
    directory: false,
    filters: [
      { name: 'KM Project or MS Project XML', extensions: [FILE_EXTENSION.slice(1), 'xml'] },
      { name: 'KM Project', extensions: [FILE_EXTENSION.slice(1)] },
      { name: 'MS Project XML (ProjectLibre)', extensions: ['xml'] },
    ],
  });
  return path ? openPath(path) : null;
}

/** Writes back to `file`, or asks for a location (new file or "Save as"). Returns null if the user cancels. */
export async function saveDesktopFile(
  project: Project,
  file: DesktopFile | null,
  saveAs: boolean,
): Promise<{ handle: DesktopFile; name: string } | null> {
  let path = file?.path ?? null;
  if (!path || saveAs) {
    path = await save({
      defaultPath: file?.name ?? suggestedFileName(project),
      filters: [{ name: 'KM Project', extensions: [FILE_EXTENSION.slice(1)] }],
    });
    if (!path) return null;
    if (!path.toLowerCase().endsWith(FILE_EXTENSION)) path += FILE_EXTENSION;
  }
  await writeTextFile(path, serializeProject(project));
  return { handle: { path, name: fileName(path) }, name: fileName(path) };
}

/** Opens a file of the "Recent files" list; a file that cannot be read is removed from the list. */
export async function openRecentFile(path: string) {
  if (!confirmDiscard()) return;
  try {
    showOpened(await openPath(path));
  } catch (e) {
    useRecentFiles.getState().remove(path);
    alert(`Cannot open ${path}:\n${e instanceof Error ? e.message : String(e)}\n\nIt has been removed from the recent files.`);
  }
}

/** Opens a file given by the system (double-click in the file manager). */
async function openFromSystem(path: string) {
  if (!confirmDiscard()) return;
  try {
    showOpened(await openPath(path));
  } catch (e) {
    alert(e instanceof Error ? e.message : String(e));
  }
}

function currentTitle(): string {
  const { dirty, fileName, project } = useStore.getState();
  return windowTitle(fileName ?? project.name, dirty);
}

export async function setupDesktop() {
  const win = getCurrentWindow();

  // Window title: file name, with a dot when modified.
  let title = '';
  const updateTitle = () => {
    const t = currentTitle();
    if (t !== title) void win.setTitle((title = t));
  };
  updateTitle();
  useStore.subscribe(updateTitle);

  // Recent files: every .kmproj file opened or saved (imported XML files have no file handle).
  useStore.subscribe((s, prev) => {
    const file = s.fileHandle as DesktopFile | null;
    if (file && file !== prev.fileHandle) useRecentFiles.getState().add(file);
  });

  // Closing the window: confirm when there are unsaved changes.
  await win.onCloseRequested(async (event) => {
    flushBackup();
    if (!useStore.getState().dirty) return;
    const quit = await ask('Unsaved changes will be lost. Quit anyway?', { title: 'KM Project', kind: 'warning' });
    if (!quit) event.preventDefault();
  });

  // File the app was launched with, and files sent by macOS while running.
  await listen<string>('open-file', async () => {
    const path = await invoke<string | null>('take_pending_file');
    if (path) await openFromSystem(path);
  });
  const pending = await invoke<string | null>('take_pending_file');
  if (pending) await openFromSystem(pending);
  else await reopenLastFile();
}

/**
 * Reopens the last file at startup, unless unsaved work is waiting to be restored.
 * Silent if the file cannot be read (moved, deleted, drive not mounted).
 */
async function reopenLastFile() {
  const { recovery, dirty } = useStore.getState();
  const last = useRecentFiles.getState().files[0];
  if (recovery || dirty || !last) return;
  try {
    const r = await openPath(last.path);
    if (!useStore.getState().dirty) showOpened(r);
  } catch {
    // Keep the demo project; the file stays in the list in case it comes back.
  }
}
