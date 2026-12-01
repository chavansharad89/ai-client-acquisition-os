import { describe, expect, it } from 'vitest';

import { normalizeDocumentText } from './textNormalization';

function normalized(input: string): string {
  const result = normalizeDocumentText(Buffer.from(input, 'utf-8'));
  if (result.kind !== 'NORMALIZED') throw new Error(`expected NORMALIZED, got ${result.kind}`);
  return result.text;
}

describe('normalizeDocumentText', () => {
  it('normalizes CRLF to LF', () => {
    expect(normalized('line one\r\nline two\r\n')).toBe('line one\nline two\n');
  });

  it('normalizes a lone CR to LF', () => {
    expect(normalized('line one\rline two')).toBe('line one\nline two');
  });

  it('normalizes a decomposed character to the same form as its precomposed equivalent (Unicode NFC)', () => {
    const decomposed = 'é'; // 'e' + combining acute accent (U+0301)
    const precomposed = 'é'; // 'é', the single precomposed character
    expect(normalized(decomposed)).toBe(normalized(precomposed));
    expect(normalized(decomposed)).toBe('é');
  });

  it('strips disallowed control characters and reports the exact count', () => {
    const withControls = 'hello\u0000\u0001world\u007F';
    const result = normalizeDocumentText(Buffer.from(withControls, 'utf-8'));
    if (result.kind !== 'NORMALIZED') throw new Error('expected NORMALIZED');
    expect(result.text).toBe('helloworld');
    expect(result.strippedControlCharCount).toBe(3);
  });

  it('preserves tab and newline, which are not disallowed control characters', () => {
    expect(normalized('a\tb\nc')).toBe('a\tb\nc');
  });

  it('never touches Markdown syntax characters', () => {
    const md = '# Heading\n\n- item one\n- item two\n\n```js\nconst x = 1;\n```\n\n| a | b |\n|---|---|\n';
    expect(normalized(md)).toBe(md);
  });

  it('returns EMPTY_CONTENT for a zero-length document', () => {
    expect(normalizeDocumentText(Buffer.from('', 'utf-8'))).toEqual({ kind: 'EMPTY_CONTENT' });
  });

  it('returns EMPTY_CONTENT for a whitespace-only document', () => {
    expect(normalizeDocumentText(Buffer.from('   \n\t\n   ', 'utf-8'))).toEqual({ kind: 'EMPTY_CONTENT' });
  });

  it('returns EMPTY_CONTENT when only disallowed control characters remain after stripping', () => {
    expect(normalizeDocumentText(Buffer.from('\u0000\u0001\u0002', 'utf-8'))).toEqual({ kind: 'EMPTY_CONTENT' });
  });

  it('is deterministic: identical input bytes always produce an identical result', () => {
    const bytes = Buffer.from('Hello\r\nWorld\u0000!', 'utf-8');
    const first = normalizeDocumentText(bytes);
    const second = normalizeDocumentText(Buffer.from(bytes)); // a fresh copy of the same bytes
    expect(second).toEqual(first);
  });
});
