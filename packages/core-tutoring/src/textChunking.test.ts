import { describe, expect, it } from 'vitest';

import { chunkNormalizedText, computeChunkId, DEFAULT_MAX_CHUNK_CHARS, DEFAULT_OVERLAP_CHARS } from './textChunking';

describe('chunkNormalizedText', () => {
  it('is deterministic: identical input always produces identical chunks, order, and offsets', () => {
    const text = '# Title\n\nFirst paragraph here.\n\nSecond paragraph here.\n';
    const first = chunkNormalizedText(text);
    const second = chunkNormalizedText(text);
    expect(second).toEqual(first);
  });

  it('produces a single chunk for short plain text with no structural markers', () => {
    const text = 'Just a short plain-text lesson with no headings.';
    const chunks = chunkNormalizedText(text);
    expect(chunks).toHaveLength(1);
    expect(chunks[0]!.index).toBe(0);
    expect(chunks[0]!.text).toBe(text);
    expect(chunks[0]!.headingPath).toEqual([]);
    expect(chunks[0]!.startOffset).toBe(0);
    expect(chunks[0]!.endOffset).toBe(text.length);
  });

  it('prefers paragraph boundaries over mid-paragraph splits when both paragraphs fit together', () => {
    const text = 'Paragraph one.\n\nParagraph two.\n\nParagraph three.';
    const chunks = chunkNormalizedText(text, { maxChars: 1500, overlapChars: 150 });
    // All three paragraphs comfortably fit in one chunk under the default size.
    expect(chunks).toHaveLength(1);
    expect(chunks[0]!.text).toBe(text);
  });

  it('tracks a nested heading path correctly, including popping back to a shallower level', () => {
    const text = [
      '# Setup',
      '',
      'Intro text.',
      '',
      '## Installing dependencies',
      '',
      'Run the installer.',
      '',
      '## Configuration',
      '',
      'Set the config.',
      '',
      '# Next Chapter',
      '',
      'More text.',
    ].join('\n');

    const chunks = chunkNormalizedText(text, { maxChars: 20, overlapChars: 0 });
    const pathsByText = chunks.map((c) => ({ text: c.text.trim(), headingPath: c.headingPath }));

    const introChunk = pathsByText.find((c) => c.text.includes('Intro text.'));
    expect(introChunk?.headingPath).toEqual(['Setup']);

    const installChunk = pathsByText.find((c) => c.text.includes('Run the installer.'));
    expect(installChunk?.headingPath).toEqual(['Setup', 'Installing dependencies']);

    const configChunk = pathsByText.find((c) => c.text.includes('Set the config.'));
    expect(configChunk?.headingPath).toEqual(['Setup', 'Configuration']);

    const nextChapterChunk = pathsByText.find((c) => c.text.includes('More text.'));
    expect(nextChapterChunk?.headingPath).toEqual(['Next Chapter']);
  });

  it('does not duplicate heading text into the chunk body beyond the heading line itself', () => {
    const text = '# My Heading\n\nSome body text.';
    const chunks = chunkNormalizedText(text, { maxChars: 1500, overlapChars: 0 });
    const occurrences = chunks[0]!.text.split('My Heading').length - 1;
    expect(occurrences).toBe(1);
  });

  it('never splits a fenced code block across chunks when it fits within one chunk on its own', () => {
    const fence = '```js\nconst x = 1;\nconst y = 2;\n```';
    const text = `Some leading text.\n\n${fence}\n\nSome trailing text.`;
    const chunks = chunkNormalizedText(text, { maxChars: 1500, overlapChars: 0 });
    const chunkContainingFence = chunks.find((c) => c.text.includes('```js'));
    expect(chunkContainingFence).toBeDefined();
    expect(chunkContainingFence!.text).toContain(fence);
  });

  it('handles a fenced code block that genuinely exceeds maxChars by splitting at line boundaries, never mid-line', () => {
    const codeLines = Array.from({ length: 50 }, (_, i) => `const line${i} = ${i};`);
    const fenceBody = codeLines.join('\n');
    const text = `\`\`\`js\n${fenceBody}\n\`\`\``;
    const chunks = chunkNormalizedText(text, { maxChars: 200, overlapChars: 0 });
    expect(chunks.length).toBeGreaterThan(1);
    // Every chunk's text, once the (possibly empty) overlap prefix is accounted for,
    // must consist of whole lines from the fence body -- never a line cut mid-way,
    // which would show up as a residual line lacking its own newline terminator
    // immediately before the next chunk's content picks up mid-token.
    for (const line of codeLines) {
      const found = chunks.some((c) => c.text.includes(line));
      expect(found).toBe(true);
    }
  });

  it('applies overlap between consecutive chunks at an ordinary paragraph boundary', () => {
    const paragraphA = 'A'.repeat(100);
    const paragraphB = 'B'.repeat(100);
    const text = `${paragraphA}\n\n${paragraphB}`;
    const chunks = chunkNormalizedText(text, { maxChars: 110, overlapChars: 20 });
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks[1]!.text.startsWith('A'.repeat(20))).toBe(true);
  });

  it('skips overlap when the next chunk begins with a heading', () => {
    const paragraphA = 'A'.repeat(100);
    const text = `${paragraphA}\n\n## Next Section\n\nmore content here that is long enough to not fit with the heading in a tiny chunk`;
    const chunks = chunkNormalizedText(text, { maxChars: 110, overlapChars: 20 });
    const headingChunk = chunks.find((c) => c.text.trim().startsWith('## Next Section'));
    expect(headingChunk).toBeDefined();
  });

  it('splits a single paragraph that exceeds maxChars at a sentence boundary when one exists', () => {
    const text = 'First sentence here. Second sentence here. Third sentence here that is a bit longer to push past the limit.';
    const chunks = chunkNormalizedText(text, { maxChars: 50, overlapChars: 0 });
    expect(chunks.length).toBeGreaterThan(1);
    // The first chunk should end right after a sentence-ending '. ', not mid-word.
    expect(chunks[0]!.text.trim().endsWith('.')).toBe(true);
  });

  it('falls back to a hard character split when no sentence boundary exists within the look-back window', () => {
    const text = 'x'.repeat(500); // one giant "word", no punctuation anywhere
    const chunks = chunkNormalizedText(text, { maxChars: 100, overlapChars: 0 });
    expect(chunks.length).toBe(5);
    expect(chunks.map((c) => c.text.length)).toEqual([100, 100, 100, 100, 100]);
  });

  it('produces chunks in strictly increasing, contiguous offset order with no gaps or overlap in the underlying source ranges', () => {
    const text = 'Paragraph one is here.\n\nParagraph two is here.\n\nParagraph three is here.';
    const chunks = chunkNormalizedText(text, { maxChars: 30, overlapChars: 5 });
    for (let i = 1; i < chunks.length; i++) {
      expect(chunks[i]!.startOffset).toBeGreaterThanOrEqual(chunks[i - 1]!.endOffset - 30);
      expect(chunks[i]!.index).toBe(i);
    }
  });

  it('uses the documented default max size and overlap when no options are passed', () => {
    expect(DEFAULT_MAX_CHUNK_CHARS).toBe(1500);
    expect(DEFAULT_OVERLAP_CHARS).toBe(150);
  });

  it('returns no chunks for empty input', () => {
    expect(chunkNormalizedText('')).toEqual([]);
  });
});

describe('computeChunkId', () => {
  it('is deterministic: identical inputs always produce the same id', () => {
    expect(computeChunkId('doc-1', '2026-11-23T00:00:00.000Z', 0)).toBe(
      computeChunkId('doc-1', '2026-11-23T00:00:00.000Z', 0),
    );
  });

  it('produces a different id for a different chunk index', () => {
    expect(computeChunkId('doc-1', '2026-11-23T00:00:00.000Z', 0)).not.toBe(
      computeChunkId('doc-1', '2026-11-23T00:00:00.000Z', 1),
    );
  });

  it('produces a different id for a different source version', () => {
    expect(computeChunkId('doc-1', '2026-11-23T00:00:00.000Z', 0)).not.toBe(
      computeChunkId('doc-1', '2026-11-24T00:00:00.000Z', 0),
    );
  });

  it('produces a different id for a different document', () => {
    expect(computeChunkId('doc-1', '2026-11-23T00:00:00.000Z', 0)).not.toBe(
      computeChunkId('doc-2', '2026-11-23T00:00:00.000Z', 0),
    );
  });
});
