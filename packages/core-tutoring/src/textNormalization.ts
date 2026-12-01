// Task 6B, Phase 1 (CMS text ingestion): deterministic normalization for
// an already-UTF-8-validated text/markdown document.
// -----------------------------------------------------------------------
// This function assumes `bytes` has ALREADY been validated as well-formed
// UTF-8 by the caller (in practice, `readTextDocument()`'s own
// `isValidUtf8` check, which runs before this module is ever invoked on
// real data) -- it does not re-validate encoding itself, and will decode
// invalid byte sequences leniently (substituting U+FFFD) rather than
// rejecting them, exactly like `Buffer#toString('utf-8')` always does.
// -----------------------------------------------------------------------

export type NormalizationResult =
  | { readonly kind: 'NORMALIZED'; readonly text: string; readonly strippedControlCharCount: number }
  | { readonly kind: 'EMPTY_CONTENT' };

/**
 * C0 controls other than `\t`/`\n`, plus DEL and the C1 range -- never
 * semantic Markdown syntax (`#`, `` ` ``, `-`, `|`, etc. are all ordinary
 * printable characters and are never touched by this normalization).
 * `\r` is excluded here because the CRLF/CR -> LF pass below already
 * removes every `\r` before this check runs.
 */
const DISALLOWED_CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;

/**
 * Normalizes an already-UTF-8-validated text/markdown document:
 * CRLF/CR -> LF, Unicode NFC, and disallowed-control-character removal
 * (counted, never silently dropped without being reported). Deterministic:
 * identical input bytes always produce an identical result.
 *
 * Returns `EMPTY_CONTENT` (a valid, expected outcome -- not an error) when
 * the document is empty or contains only whitespace once normalized.
 *
 * Markdown syntax is never rendered or altered beyond the rules above --
 * this function never removes a heading marker, list marker, code-fence
 * marker, or any other meaningful content.
 */
export function normalizeDocumentText(bytes: Buffer): NormalizationResult {
  let text = bytes.toString('utf-8');

  // CRLF / lone CR -> LF, before anything else, so every later rule
  // operates on a single canonical line-ending form.
  text = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  // Unicode NFC: a decomposed character (base + combining mark) and its
  // precomposed equivalent must normalize to the same sequence, so
  // identical-looking documents produce identical chunks regardless of
  // how an author's editor encoded them.
  text = text.normalize('NFC');

  let strippedControlCharCount = 0;
  text = text.replace(DISALLOWED_CONTROL_CHARS_RE, () => {
    strippedControlCharCount += 1;
    return '';
  });

  if (text.trim().length === 0) {
    return { kind: 'EMPTY_CONTENT' };
  }

  return { kind: 'NORMALIZED', text, strippedControlCharCount };
}
