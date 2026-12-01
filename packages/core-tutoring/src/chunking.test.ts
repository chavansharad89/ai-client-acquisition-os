import { describe, expect, it } from 'vitest';

import { chunkPages } from './chunking';

describe('chunkPages', () => {
  it('produces one chunk per page for short text, each carrying its own page number', () => {
    const chunks = chunkPages('doc-1', [
      { page: 1, text: 'Short page one.' },
      { page: 2, text: 'Short page two.' },
    ]);
    expect(chunks).toHaveLength(2);
    expect(chunks[0]?.page).toBe(1);
    expect(chunks[1]?.page).toBe(2);
  });

  it('never lets a chunk span two source pages', () => {
    const longText = 'word '.repeat(500); // well over the 700-char chunk size
    const chunks = chunkPages('doc-1', [
      { page: 1, text: longText },
      { page: 2, text: 'short' },
    ]);
    const page1Chunks = chunks.filter((c) => c.page === 1);
    const page2Chunks = chunks.filter((c) => c.page === 2);
    expect(page1Chunks.length).toBeGreaterThan(1);
    expect(page2Chunks).toHaveLength(1);
    // No chunk's text ever contains content from both pages' source strings.
    expect(chunks.every((c) => !c.text.includes('short') || c.page === 2)).toBe(true);
  });

  it('skips a blank page entirely', () => {
    const chunks = chunkPages('doc-1', [{ page: 1, text: '   ' }]);
    expect(chunks).toHaveLength(0);
  });
});
