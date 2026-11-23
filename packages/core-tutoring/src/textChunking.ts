import { createHash } from 'node:crypto';

// Task 6B, Phase 1 (CMS text ingestion): deterministic, section-aware
// chunking for already-normalized text/markdown.
// -----------------------------------------------------------------------
// This is a genuinely different chunker from `chunking.ts`'s existing
// `chunkPages()` (fixed 700-char slices of already-page-bounded PDF
// text, no overlap, no structural awareness) -- a text/markdown lesson
// has no page concept, needs overlap to keep context across a chunk
// boundary, and benefits from not splitting mid-paragraph/mid-heading/
// mid-code-fence when avoidable. `chunking.ts` itself is not modified or
// reused here.
//
// Structure recognition is deliberately lightweight and line-pattern-
// based, not a full Markdown AST parser: headings (`#`-`######`), fenced
// code blocks (``` ... ```), and blank-line-separated paragraphs are
// enough to drive sensible chunk boundaries. List items and table rows
// are treated as ordinary paragraph content for boundary purposes (their
// own line-level syntax is preserved verbatim either way, since nothing
// here rewrites line content). Markdown is never rendered to HTML.
// -----------------------------------------------------------------------

export const DEFAULT_MAX_CHUNK_CHARS = 1500;
export const DEFAULT_OVERLAP_CHARS = 150;

export interface ChunkingOptions {
  readonly maxChars?: number;
  readonly overlapChars?: number;
}

export interface TextChunk {
  readonly index: number;
  readonly text: string;
  /** The heading stack in effect where this chunk's content begins -- e.g. `["Setup", "Installing dependencies"]`. Never duplicated into `text` itself. */
  readonly headingPath: readonly string[];
  /** Character offsets into the normalized input text this chunk's own (non-overlap) content spans -- the source-location metadata a citation can point back to. */
  readonly startOffset: number;
  readonly endOffset: number;
}

type BlockKind = 'heading' | 'code-fence' | 'paragraph';

interface Block {
  readonly kind: BlockKind;
  readonly startOffset: number;
  readonly endOffset: number;
  /** The heading stack in effect AT this block (for a heading block, includes the heading itself). */
  readonly headingPath: readonly string[];
}

const HEADING_RE = /^(#{1,6})[ \t]+(.*)$/;
const FENCE_RE = /^(```|~~~)/;

/**
 * Splits already-normalized text into heading / code-fence / paragraph
 * blocks, tracking the heading stack as nesting changes (a new heading
 * pops every tracked heading at the same level or deeper, then pushes
 * itself). An unterminated fence at end-of-file is still captured as a
 * fence block through the end of the text, rather than losing its
 * content or misclassifying it as a paragraph.
 */
function splitIntoBlocks(text: string): Block[] {
  const lines = text.split('\n');
  const lineStartOffsets: number[] = [];
  {
    let offset = 0;
    for (const line of lines) {
      lineStartOffsets.push(offset);
      offset += line.length + 1; // +1 for the '\n' this split() consumed
    }
  }

  const blocks: Block[] = [];
  const headingStack: string[] = [];
  const headingLevels: number[] = [];

  let paragraphStartLine = -1;
  let inFence = false;
  let fenceStartLine = -1;

  const flushParagraph = (endLineExclusive: number): void => {
    if (paragraphStartLine === -1) return;
    const lastLine = endLineExclusive - 1;
    blocks.push({
      kind: 'paragraph',
      startOffset: lineStartOffsets[paragraphStartLine]!,
      endOffset: lineStartOffsets[lastLine]! + lines[lastLine]!.length,
      headingPath: [...headingStack],
    });
    paragraphStartLine = -1;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const trimmed = line.trim();

    if (inFence) {
      if (FENCE_RE.test(trimmed)) {
        blocks.push({
          kind: 'code-fence',
          startOffset: lineStartOffsets[fenceStartLine]!,
          endOffset: lineStartOffsets[i]! + line.length,
          headingPath: [...headingStack],
        });
        inFence = false;
      }
      continue;
    }

    if (FENCE_RE.test(trimmed)) {
      flushParagraph(i);
      inFence = true;
      fenceStartLine = i;
      continue;
    }

    const headingMatch = HEADING_RE.exec(line);
    if (headingMatch) {
      flushParagraph(i);
      const level = headingMatch[1]!.length;
      const headingText = headingMatch[2]!.trim();
      while (headingLevels.length > 0 && headingLevels[headingLevels.length - 1]! >= level) {
        headingLevels.pop();
        headingStack.pop();
      }
      headingLevels.push(level);
      headingStack.push(headingText);
      blocks.push({
        kind: 'heading',
        startOffset: lineStartOffsets[i]!,
        endOffset: lineStartOffsets[i]! + line.length,
        headingPath: [...headingStack],
      });
      continue;
    }

    if (trimmed.length === 0) {
      flushParagraph(i);
      continue;
    }

    if (paragraphStartLine === -1) paragraphStartLine = i;
  }

  flushParagraph(lines.length);
  if (inFence) {
    const lastLine = lines.length - 1;
    blocks.push({
      kind: 'code-fence',
      startOffset: lineStartOffsets[fenceStartLine]!,
      endOffset: lineStartOffsets[lastLine]! + lines[lastLine]!.length,
      headingPath: [...headingStack],
    });
  }

  return blocks;
}

function tailOverlap(s: string, overlapChars: number): string {
  if (overlapChars <= 0 || s.length === 0) return '';
  return s.slice(Math.max(0, s.length - overlapChars));
}

/**
 * Splits one block that exceeds `maxChars` on its own into multiple
 * pieces. A fenced code block is split only at line boundaries (never
 * mid-line) -- if a single LINE inside the fence still exceeds
 * `maxChars`, that line is hard-split, which is a documented, accepted
 * degradation for pathological input, not a silent corruption: the
 * resulting chunk's text is still exactly the original bytes, just
 * divided at a point with no better boundary available. A paragraph is
 * split at the nearest sentence boundary (`. `, `! `, `? `) found within
 * a look-back window of the last 20% of `maxChars`; if none exists in
 * that window, it falls back to a hard character-count split.
 */
function splitOversizedBlock(
  text: string,
  block: Block,
  maxChars: number,
  overlapChars: number,
  initialOverlap: string,
): Array<{ text: string; startOffset: number; endOffset: number; headingPath: readonly string[] }> {
  const full = text.slice(block.startOffset, block.endOffset);
  const pieceBounds: Array<{ start: number; end: number }> = [];
  let pos = 0;

  while (pos < full.length) {
    let end = Math.min(pos + maxChars, full.length);
    if (end < full.length) {
      if (block.kind === 'code-fence') {
        const lastNewline = full.lastIndexOf('\n', end - 1);
        if (lastNewline > pos) end = lastNewline + 1;
        // else: a single line longer than maxChars -- hard split at `end`, unavoidable.
      } else {
        const lookBackStart = Math.max(pos, end - Math.floor(maxChars * 0.2));
        const window = full.slice(lookBackStart, end);
        const sentenceEndRe = /[.!?][ \n]/g;
        let lastMatchEnd = -1;
        let m: RegExpExecArray | null;
        while ((m = sentenceEndRe.exec(window)) !== null) {
          lastMatchEnd = lookBackStart + m.index + m[0].length;
        }
        if (lastMatchEnd > pos) end = lastMatchEnd;
        // else: no sentence boundary in the look-back window -- hard split at `end`.
      }
    }
    pieceBounds.push({ start: pos, end });
    pos = end;
  }

  const pieces: Array<{ text: string; startOffset: number; endOffset: number; headingPath: readonly string[] }> = [];
  let pendingOverlap = initialOverlap;
  for (const { start, end } of pieceBounds) {
    const rawText = full.slice(start, end);
    const chunkText = pendingOverlap + rawText;
    pieces.push({
      text: chunkText,
      startOffset: block.startOffset + start,
      endOffset: block.startOffset + end,
      headingPath: block.headingPath,
    });
    pendingOverlap = tailOverlap(chunkText, overlapChars);
  }
  return pieces;
}

/**
 * Assembles deterministic, overlapping, section-aware chunks from
 * already-normalized text. Greedily packs consecutive blocks into a
 * chunk up to `maxChars` (including the carried-over overlap from the
 * previous chunk); a block that alone exceeds `maxChars` is split via
 * {@link splitOversizedBlock}. Overlap is carried from the END of one
 * chunk to the START of the next, EXCEPT when the next chunk begins with
 * a heading -- a new section already establishes its own context via
 * the heading itself, so re-prepending the previous section's trailing
 * text there would add noise rather than useful continuity.
 */
export function chunkNormalizedText(text: string, options: ChunkingOptions = {}): TextChunk[] {
  const maxChars = options.maxChars ?? DEFAULT_MAX_CHUNK_CHARS;
  const overlapChars = options.overlapChars ?? DEFAULT_OVERLAP_CHARS;

  const blocks = splitIntoBlocks(text);
  if (blocks.length === 0) return [];

  const assembled: Array<{ text: string; startOffset: number; endOffset: number; headingPath: readonly string[] }> = [];
  let pendingOverlap = '';
  let i = 0;

  while (i < blocks.length) {
    const block = blocks[i]!;
    const blockLength = block.endOffset - block.startOffset;

    if (blockLength > maxChars) {
      const pieces = splitOversizedBlock(text, block, maxChars, overlapChars, pendingOverlap);
      assembled.push(...pieces);
      pendingOverlap = tailOverlap(pieces[pieces.length - 1]!.text, overlapChars);
      i += 1;
      continue;
    }

    const chunkStartOffset = block.startOffset;
    let chunkEndOffset = block.endOffset;
    let j = i;

    while (j + 1 < blocks.length) {
      const next = blocks[j + 1]!;
      const candidateLength = pendingOverlap.length + (next.endOffset - chunkStartOffset);
      if (candidateLength > maxChars) break;
      j += 1;
      chunkEndOffset = blocks[j]!.endOffset;
    }

    const rawText = text.slice(chunkStartOffset, chunkEndOffset);
    const chunkText = pendingOverlap + rawText;
    assembled.push({ text: chunkText, startOffset: chunkStartOffset, endOffset: chunkEndOffset, headingPath: block.headingPath });

    const following = blocks[j + 1];
    pendingOverlap = following && following.kind !== 'heading' ? tailOverlap(chunkText, overlapChars) : '';

    i = j + 1;
  }

  return assembled.map((piece, index) => ({
    index,
    text: piece.text,
    headingPath: piece.headingPath,
    startOffset: piece.startOffset,
    endOffset: piece.endOffset,
  }));
}

/**
 * Deterministic chunk identity: a pure function of the owning document's
 * identity, the exact source version it was generated from, and the
 * chunk's own index within that version -- same inputs always produce
 * the same id, and changing any one input (including just the index)
 * changes it.
 */
export function computeChunkId(contentItemId: string, sourceVersion: string, chunkIndex: number): string {
  return createHash('sha256').update(`${contentItemId}|${sourceVersion}|${chunkIndex}`).digest('hex');
}
