import { describe, expect, it } from 'vitest';
import { applySuggestion, resourceSuggestions } from './suggest';

const NAMES = ['Alice', 'Bob', 'Carol', 'Élodie', 'Alban'];
const at = (text: string) => resourceSuggestions(NAMES, text, text.length);

describe('resource suggestions', () => {
  it('suggests every resource in an empty field', () => {
    expect(at('')).toEqual(NAMES);
  });

  it('matches the start of the name first, then any part (case and accents ignored)', () => {
    expect(at('al')).toEqual(['Alice', 'Alban']);
    expect(at('o')).toEqual(['Bob', 'Carol', 'Élodie']);
    expect(at('elo')).toEqual(['Élodie']);
    expect(at('zz')).toEqual([]);
  });

  it('completes the entry under the caret and leaves out those already listed', () => {
    expect(at('Alice; ')).toEqual(['Bob', 'Carol', 'Élodie', 'Alban']);
    expect(at('Alice[50%];a')).toEqual(['Alban', 'Carol']);
    // Caret in the first entry of "Al;Bob".
    expect(resourceSuggestions(NAMES, 'Al;Bob', 2)).toEqual(['Alice', 'Alban']);
  });

  it('suggests nothing in the allocation, nor for a name already complete', () => {
    expect(at('Bob[5')).toEqual([]);
    expect(at('bob')).toEqual([]);
    expect(at('Al')).toHaveLength(2);
  });

  it('replaces the entry under the caret, keeping its allocation', () => {
    expect(applySuggestion('al', 2, 'Alice')).toEqual({ text: 'Alice', caret: 5 });
    expect(applySuggestion('Bob; al', 7, 'Alice')).toEqual({ text: 'Bob; Alice', caret: 10 });
    expect(applySuggestion('al[50%];Bob', 2, 'Alice')).toEqual({ text: 'Alice[50%];Bob', caret: 10 });
  });
});
