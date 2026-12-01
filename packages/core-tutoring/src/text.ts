/** Lowercase alphanumeric tokens. Shared by the lexical retriever and the deterministic fake sufficiency classifier — kept in one place so both agree on what a "term" is. */
export function tokenize(text: string): string[] {
  return text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
}
