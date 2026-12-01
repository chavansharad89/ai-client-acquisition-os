// Component 11 (usage, rate and cost controls).
// -----------------------------------------------------------------------
// KNOWN, EXPLICITLY FLAGGED LIMITATION: this ledger is process-local
// only — it is NOT persisted across restarts and NOT shared across
// multiple instances. CMS-PO-018's Stage 2 authorization permits no
// database migration, so a real persistent/shared ledger (mirroring the
// Stage 1 prototype's `ledger.py` design, re-implemented against ACOS's
// own persistence layer) is deferred to a later, separately-scoped
// change — see the Stage 2 implementation report's "Open issues".
//
// The question-cap figure passed in by a caller is a conservative
// PLACEHOLDER pending CMS-PO-017 §13 items 3 (question cap) and 4
// (budget) — not a considered production limit.
//
// Reservations are deliberately irreversible: there is no release/
// refund method, matching the Stage 1/1.1 prototype's own design
// decision ("never release a reservation if the request outcome is
// uncertain" — restated here as "there is nothing to release at all").
// -----------------------------------------------------------------------

export interface UsageLedgerConfig {
  readonly maxQuestionsTotal: number;
}

export class UsageLimitExceededError extends Error {
  constructor() {
    super('usage ledger: configured question limit reached');
    this.name = 'UsageLimitExceededError';
  }
}

export class InMemoryUsageLedger {
  private count = 0;
  private queue: Promise<void> = Promise.resolve();

  constructor(private readonly config: UsageLedgerConfig) {
    if (!Number.isInteger(config.maxQuestionsTotal) || config.maxQuestionsTotal < 1) {
      throw new RangeError('UsageLedgerConfig.maxQuestionsTotal must be a positive integer');
    }
  }

  /**
   * Atomically reserves one question-slot, or throws fail-closed.
   * Serialized via an internal promise chain (an async mutex) so
   * concurrent callers within this one process can never both observe
   * "one slot remaining" and both proceed — the classic check-then-act
   * race the Stage 1 prototype's file-lock served the same purpose for.
   */
  async reserve(): Promise<void> {
    const previous = this.queue;
    let release!: () => void;
    this.queue = new Promise((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      if (this.count + 1 > this.config.maxQuestionsTotal) {
        throw new UsageLimitExceededError();
      }
      this.count += 1;
    } finally {
      release();
    }
  }

  get currentCount(): number {
    return this.count;
  }

  get remaining(): number {
    return this.config.maxQuestionsTotal - this.count;
  }
}
