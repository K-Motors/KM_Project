import { describe, expect, it } from 'vitest';
import { existingGroup, formatGroups, inGroup, parseGroups, projectGroups } from './groups';
import { createEmptyProject } from './project';
import type { Project } from './types';

const project = (): Project => ({
  ...createEmptyProject(),
  resources: [
    { id: 1, name: 'Alice', capacity: 100, absences: [], groups: ['Mechanics', 'Electronics'] },
    { id: 2, name: 'Bob', capacity: 100, absences: [], groups: ['electronics'] },
    { id: 3, name: 'Carol', capacity: 100, absences: [] },
  ],
});

describe('resource groups', () => {
  it('lists the groups of the project once, sorted', () => {
    expect(projectGroups(project())).toEqual(['Electronics', 'Mechanics']);
    expect(projectGroups(createEmptyProject())).toEqual([]);
  });

  it('parses the typed groups', () => {
    expect(parseGroups(' Mechanics ; Electronics,,  Software  ')).toEqual(['Mechanics', 'Electronics', 'Software']);
    expect(parseGroups('Mechanics;MECHANICS')).toEqual(['Mechanics']);
    expect(parseGroups('  ')).toEqual([]);
    expect(parseGroups('quality   control')).toEqual(['quality control']);
  });

  it('keeps the spelling of the groups already used', () => {
    expect(parseGroups('mechanics;Software', ['Mechanics', 'Electronics'])).toEqual(['Mechanics', 'Software']);
  });

  it('formats the groups', () => {
    expect(formatGroups(['Mechanics', 'Electronics'])).toBe('Mechanics; Electronics');
    expect(formatGroups(undefined)).toBe('');
  });

  it('tells whether a resource belongs to a group, case ignored', () => {
    const [alice, bob, carol] = project().resources;
    expect(inGroup(alice, 'mechanics')).toBe(true);
    expect(inGroup(bob, 'Electronics')).toBe(true);
    expect(inGroup(bob, 'Mechanics')).toBe(false);
    expect(inGroup(carol, 'Mechanics')).toBe(false);
  });

  it('finds a group still in use', () => {
    expect(existingGroup(project(), 'MECHANICS')).toBe('Mechanics');
    expect(existingGroup(project(), 'Software')).toBeNull();
    expect(existingGroup(project(), null)).toBeNull();
  });
});
