// Stage 3, Task 5.1 (CMS-PO-018-STAGE3-AUTH-001) — isolated, offline PDF
// extraction validation harness. Pinned pdfjs-dist@5.5.207 only. No CMS,
// R2, PostgreSQL, tutoring route, or external-provider connection exists
// anywhere in this file or this package. Never wired into production.
//
// Security posture: enableScripting is explicitly false (never relies on
// pdf.js's own default, which is true and is the precondition for
// CVE-2026-16633 / GHSA-hq66-cqwq-w95j); isEvalSupported is explicitly
// false; no PDF "action" (OpenAction, JavaScript, embedded-file launch)
// is ever invoked — this harness only ever calls page.getTextContent().
// -----------------------------------------------------------------------

import { readFile, stat } from 'node:fs/promises';
import { basename } from 'node:path';
import process from 'node:process';

import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // configurable resource limit
const MAX_PAGES = 2000; // configurable resource limit, guards a crafted huge page count
const PER_FILE_TIMEOUT_MS = 15_000;

/** @returns {Promise<{status:'ok', pages: Array<{page:number, text:string}>, pageCount:number} | {status:'malformed'|'encrypted'|'timeout'|'oversized', error:string}>} */
async function extractOne(filePath) {
  const { size } = await stat(filePath);
  if (size > MAX_FILE_SIZE_BYTES) {
    return { status: 'oversized', error: `file is ${size} bytes, exceeds configured limit ${MAX_FILE_SIZE_BYTES}` };
  }

  const data = new Uint8Array(await readFile(filePath));

  const loadingTask = getDocument({
    data,
    // Never execute embedded JS / PDF actions. Explicit, not relying on
    // pdf.js's own default (which is `enableScripting: true`).
    enableScripting: false,
    isEvalSupported: false,
    // Stop a crafted file from forcing network/filesystem fetches for
    // missing fonts/resources this harness never needs to resolve.
    disableFontFace: true,
    useSystemFonts: false,
  });

  const timeout = new Promise((_, reject) =>
    setTimeout(() => reject(new Error('extraction timeout')), PER_FILE_TIMEOUT_MS),
  );

  let doc;
  try {
    doc = await Promise.race([loadingTask.promise, timeout]);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes('timeout')) return { status: 'timeout', error: message };
    if (/password|encrypt/i.test(message) || err?.name === 'PasswordException') {
      return { status: 'encrypted', error: message };
    }
    return { status: 'malformed', error: message };
  }

  try {
    const pageCount = doc.numPages;
    if (pageCount > MAX_PAGES) {
      await doc.destroy();
      return { status: 'oversized', error: `page count ${pageCount} exceeds configured limit ${MAX_PAGES}` };
    }
    const pages = [];
    for (let i = 1; i <= pageCount; i++) {
      const page = await Promise.race([doc.getPage(i), timeout]);
      const content = await Promise.race([page.getTextContent(), timeout]);
      const text = content.items.map((it) => ('str' in it ? it.str : '')).join('');
      pages.push({ page: i, text });
      page.cleanup();
    }
    return { status: 'ok', pages, pageCount };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes('timeout')) return { status: 'timeout', error: message };
    return { status: 'malformed', error: message };
  } finally {
    // Resource cleanup: always release the document, even on a thrown
    // error above (caught) or a successful run.
    await doc.destroy().catch(() => undefined);
  }
}

async function main() {
  const dir = process.argv[2];
  if (!dir) {
    console.error('usage: node src/runHarness.mjs <corpus-dir>');
    process.exit(1);
  }
  const fg = await import('node:fs/promises');
  const entries = (await fg.readdir(dir)).filter((f) => f.endsWith('.pdf')).sort();

  const results = [];
  // Sequential, not Promise.all — "avoid uncontrolled parallel
  // processing" per the task's own requirement; one file's extraction
  // never overlaps another's.
  for (const entry of entries) {
    const filePath = `${dir}/${entry}`;
    const startedAt = process.hrtime.bigint();
    const memBefore = process.memoryUsage().heapUsed;
    let result;
    try {
      result = await extractOne(filePath);
    } catch (err) {
      result = { status: 'malformed', error: err instanceof Error ? err.message : String(err) };
    }
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    const memAfter = process.memoryUsage().heapUsed;
    results.push({
      file: basename(filePath),
      durationMs: Math.round(durationMs * 100) / 100,
      heapDeltaBytes: memAfter - memBefore,
      ...result,
    });
  }

  console.log(JSON.stringify(results, null, 2));
}

main();
