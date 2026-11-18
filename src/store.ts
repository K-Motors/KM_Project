import { create } from 'zustand';
import { clearBackup, readBackup, type Backup } from './io/backup';
import type { FileHandle } from './io/file';
import { NO_FILTER, type TaskFilter } from './model/filter';
import { createDemoProject } from './model/project';
import type { Project } from './model/types';

export type Zoom = 'day' | 'week' | 'month';
export type View = 'gantt' | 'resources' | 'workload';

const HISTORY_MAX = 100;

interface AppState {
  project: Project;
  selectedId: number | null;
  selectedResourceId: number | null;
  view: View;
  past: Project[];
  future: Project[];
  fileHandle: FileHandle | null;
  fileName: string | null;
  dirty: boolean;
  zoom: Zoom;
  helpOpen: boolean;
  /** Task shown in the task information dialog. */
  taskDialogId: number | null;
  /** Backup of unsaved work found at startup, until restored or discarded. */
  recovery: Backup | null;
  /** Resource histogram below the Gantt chart. */
  showHistogram: boolean;
  /** Filter of the Gantt view rows (not saved in the project, not undoable). */
  ganttFilter: TaskFilter;
  /** Resource group shown in the workload view; null = all the resources. */
  workloadGroup: string | null;

  select(id: number | null): void;
  selectResource(id: number | null): void;
  setView(view: View): void;
  setZoom(zoom: Zoom): void;
  setHelpOpen(open: boolean): void;
  openTaskDialog(id: number | null): void;
  restoreRecovery(): void;
  discardRecovery(): void;
  toggleHistogram(): void;
  setGanttFilter(patch: Partial<TaskFilter>): void;
  setWorkloadGroup(group: string | null): void;
  /** Applies a change to the project and records it in the undo history. */
  apply(fn: (p: Project) => Project): void;
  undo(): void;
  redo(): void;
  load(project: Project, fileHandle: FileHandle | null, fileName: string | null): void;
  markSaved(fileHandle: FileHandle | null, fileName: string): void;
}

export const useStore = create<AppState>()((set, get) => ({
  project: createDemoProject(),
  selectedId: null,
  selectedResourceId: null,
  view: 'gantt',
  past: [],
  future: [],
  fileHandle: null,
  fileName: null,
  dirty: false,
  zoom: 'day',
  helpOpen: false,
  taskDialogId: null,
  recovery: readBackup(),
  showHistogram: false,
  ganttFilter: NO_FILTER,
  workloadGroup: null,

  select: (selectedId) => set({ selectedId }),
  selectResource: (selectedResourceId) => set({ selectedResourceId }),
  setView: (view) => set({ view }),
  setZoom: (zoom) => set({ zoom }),
  setHelpOpen: (helpOpen) => set({ helpOpen }),
  openTaskDialog: (taskDialogId) => set({ taskDialogId }),
  toggleHistogram: () => set({ showHistogram: !get().showHistogram }),
  setGanttFilter: (patch) => set({ ganttFilter: { ...get().ganttFilter, ...patch } }),
  setWorkloadGroup: (workloadGroup) => set({ workloadGroup }),

  apply: (fn) => {
    const { project, past } = get();
    const next = fn(project);
    if (next === project) return;
    set({ project: next, past: [...past, project].slice(-HISTORY_MAX), future: [], dirty: true });
  },

  undo: () => {
    const { past, project, future } = get();
    if (!past.length) return;
    set({ project: past[past.length - 1], past: past.slice(0, -1), future: [project, ...future], dirty: true });
  },

  redo: () => {
    const { past, project, future } = get();
    if (!future.length) return;
    set({ project: future[0], past: [...past, project], future: future.slice(1), dirty: true });
  },

  load: (project, fileHandle, fileName) =>
    set({ project, fileHandle, fileName, past: [], future: [], dirty: false, selectedId: null, selectedResourceId: null, taskDialogId: null, ganttFilter: NO_FILTER, workloadGroup: null }),

  markSaved: (fileHandle, fileName) => set({ fileHandle, fileName, dirty: false }),

  restoreRecovery: () => {
    const { recovery } = get();
    if (!recovery) return;
    get().load(recovery.project, null, recovery.fileName);
    set({ dirty: true, recovery: null }); // still to be saved
  },

  discardRecovery: () => {
    clearBackup();
    set({ recovery: null });
  },
}));
