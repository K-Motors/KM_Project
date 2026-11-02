// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDemoProject } from '../model/project';
import { clearBackup, flushBackup, readBackup, scheduleBackup, writeBackup } from './backup';

describe('emergency backup', () => {
  afterEach(() => {
    clearBackup();
    vi.useRealTimers();
  });

  it('writes and reads back the project', () => {
    const p = createDemoProject();
    writeBackup(p, 'plan.kmproj');
    const b = readBackup()!;
    expect(b.project).toEqual(p);
    expect(b.fileName).toBe('plan.kmproj');
    expect(b.savedAt).toBeGreaterThan(0);
  });

  it('writes after a delay when there are unsaved changes, and clears once saved', () => {
    vi.useFakeTimers();
    const p = createDemoProject();
    scheduleBackup(p, null, true);
    expect(readBackup()).toBeNull();
    vi.advanceTimersByTime(1000);
    expect(readBackup()?.project).toEqual(p);
    scheduleBackup(p, 'plan.kmproj', false);
    flushBackup();
    expect(readBackup()).toBeNull();
  });

  it('ignores an unreadable backup', () => {
    localStorage.setItem('km-project.backup', '{broken');
    expect(readBackup()).toBeNull();
  });
});
