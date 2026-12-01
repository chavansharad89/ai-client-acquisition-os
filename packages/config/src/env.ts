import { z } from 'zod';

// -----------------------------------------------------------------------
// Typed, validated environment loading. This is configuration plumbing
// (matching .env.example 1:1), not business logic — every var listed in
// .env.example at the repo root must have a corresponding field here.
//
// Intentionally NOT called automatically at import time: each app
// (apps/web, apps/worker) must explicitly call loadEnv() once at its own
// boot, so that failures are attributable to a specific process and so
// unit tests that don't need real env vars aren't forced to provide them.
//
// TWO RULES THIS FILE EXISTS TO ENFORCE:
//
//   1. Every secret production needs is declared HERE. A module that
//      reaches for process.env itself is a secret nobody validated, that
//      fails on first use rather than at boot, and that no deployment
//      checklist knows about. `new Anthropic()` reading
//      ANTHROPIC_API_KEY out of the ambient environment was exactly that.
//
//   2. No value ever appears in an error or a log. The failure message
//      below is built from KEY NAMES and generic reasons only — never
//      from Zod's own serialisation, which happily prints the received
//      value for enum mismatches and would put DATABASE_URL's password
//      in a crash log the first time somebody fat-fingered it.
// -----------------------------------------------------------------------

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),

  // Carries a password in the userinfo component — treated as a secret.
  DATABASE_URL: z.string().url(),

  // Publishable. This one is handed to the browser for Razorpay Checkout,
  // which is why it is NOT in SECRET_KEYS below.
  RAZORPAY_KEY_ID: z.string().trim().min(1),
  RAZORPAY_KEY_SECRET: z.string().trim().min(1),
  RAZORPAY_WEBHOOK_SECRET: z.string().trim().min(1),

  // ₹1,499 Client Finder SUBSCRIPTION (requirement/
  // CLIENT_FINDER_1499_ENGINEERING_IMPLEMENTATION_PLAN.md Revision 5,
  // §H.3 item 1). The Razorpay Plan representing the recurring charge is
  // created externally (dashboard or a one-time API call), not by this
  // application — this is that Plan's id. OPTIONAL, like
  // RESEARCH_PROVIDER's sibling provider keys: a deployment that has not
  // yet created the Plan still boots; POST /api/payments/create-subscription
  // fails deterministically only when actually called without it.
  RAZORPAY_SUBSCRIPTION_PLAN_ID: z.string().trim().min(1).optional(),

  // Subscription period length (PO-D10/IRL-P: "configurable at the
  // engineering/configuration level"). Snapshotted onto each
  // subscription_periods row AT ACTIVATION (migration 0040) — changing
  // this value never retroactively alters an already-granted period.
  CLIENT_FINDER_SUBSCRIPTION_DURATION_DAYS: z.coerce.number().int().positive().default(30),

  META_PIXEL_ID: z.string().trim().min(1),
  META_CAPI_ACCESS_TOKEN: z.string().trim().min(1),
  // Graph API versions are part of the request path. Restrict this to
  // Meta's version format so a malformed environment value cannot change
  // the destination URL.
  META_CAPI_API_VERSION: z
    .string()
    .regex(/^v\d+\.\d+$/)
    .default('v20.0'),

  // Used by @acos/core-research, @acos/core-outreach and
  // @acos/core-proposal. Previously read implicitly by the Anthropic SDK
  // constructor, which meant a deployment could boot cleanly and then
  // fail on the first research call instead of at startup — this schema
  // still validates it at load time whenever it IS supplied.
  //
  // OPTIONAL (Global Entity Architecture, C-3B / zero-AI requirement):
  // Anthropic is no longer the one provider a deployment cannot do
  // without. A deployment with no AI provider credential at all
  // (ANTHROPIC_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY all absent) must
  // still boot and run the deterministic search pipeline — AI remains
  // optional at runtime, never mandatory at boot. apps/worker/src/index.ts
  // is the one place that turns "this provider's credential is absent"
  // into "skip this attempt," never into a boot-time crash.
  ANTHROPIC_API_KEY: z.string().trim().min(1).optional(),

  // Multi-Model Research Provider (requirement/
  // MULTI_MODEL_RESEARCH_PROVIDER_*.md) — OPTIONAL, unlike every other
  // provider key above. Anthropic remains the required, always-supported
  // provider; these are deliberately `.optional()` so an Anthropic-only
  // deployment keeps booting without them. A provider selected via
  // RESEARCH_PROVIDER/RESEARCH_FALLBACK_PROVIDER without its matching
  // credential fails deterministically only when @acos/core-research's
  // createResearchModel() actually instantiates that provider — never at
  // boot for a provider nobody selected.
  OPENAI_API_KEY: z.string().trim().min(1).optional(),
  GEMINI_API_KEY: z.string().trim().min(1).optional(),

  // Provider + model selection primitive (system-wide default only —
  // per-user selection is a deferred, separately-tracked open decision).
  RESEARCH_PROVIDER: z.enum(['anthropic', 'openai', 'gemini']).default('anthropic'),
  RESEARCH_MODEL: z.string().trim().min(1).optional(),
  // A single optional fallback — not a routing/strategy engine. Absent
  // by default: no fallback occurs unless explicitly configured.
  RESEARCH_FALLBACK_PROVIDER: z.enum(['anthropic', 'openai', 'gemini']).optional(),
  RESEARCH_FALLBACK_MODEL: z.string().trim().min(1).optional(),

  // HMAC key for signed download grants (@acos/core-entitlements). This
  // one is ours to generate rather than a provider's, so a real minimum
  // length is enforceable and worth enforcing: a short key makes the
  // grant signature forgeable, and a forged grant is unpaid access to a
  // paid product.
  DOWNLOAD_GRANT_SECRET: z.string().trim().min(32),

  // Phase 18 — production DiscoveryProvider (Google Places API, New).
  // Required, not defaulted: a missing key must fail at boot rather than
  // silently falling back to the "not configured" stub (see
  // apps/worker/src/searchWorker/providers.ts).
  GOOGLE_PLACES_API_KEY: z.string().trim().min(1),
  GOOGLE_PLACES_API_BASE_URL: z.string().url().default('https://places.googleapis.com/v1'),
  DISCOVERY_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(10000),

  // Phase 18 — production SourceDocumentProvider (homepage-only HTTP
  // fetch, see packages/core-research/src/sourceDocumentProvider.ts).
  SOURCE_FETCH_TIMEOUT_MS: z.coerce.number().int().positive().default(10000),
  SOURCE_FETCH_MAX_BYTES: z.coerce.number().int().positive().default(2_000_000),
  SOURCE_FETCH_USER_AGENT: z.string().trim().min(1).default('ACOS-ResearchBot/1.0'),

  WORKER_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(15000),
  WORKER_BATCH_SIZE: z.coerce.number().int().positive().default(25),
  // 5, not 8. This defaulted to 8 while the worker's own default was 5,
  // and since nothing read the variable the real budget was 5 — so
  // wiring it up at 8 would have silently widened production behaviour
  // as a side effect of a plumbing fix. apps/worker/src/config.ts
  // asserts the two still agree.
  WORKER_MAX_ATTEMPTS: z.coerce.number().int().positive().max(20).default(5),

  // How long webhook_events.payload keeps the verbatim provider body
  // before it is narrowed to the retention allowlist. Bounded rather than
  // free: 0 would redact payloads the moment they arrive, destroying the
  // dispute forensics the column exists for, and an unbounded value would
  // reinstate the indefinite retention this is here to end. See
  // docs/SECURITY.md "Webhook payload retention".
  WEBHOOK_PAYLOAD_RETENTION_DAYS: z.coerce.number().int().min(30).max(400).default(180),

  OTEL_EXPORTER_OTLP_ENDPOINT: z.string().optional(),

  // Absolute origin this deployment is served from — needed to build an
  // absolute claim-link URL (DEC-014) for an email, which has no request
  // object to read a Host header from. Defaulted for local dev only;
  // every real deployment must set its own.
  APP_BASE_URL: z.string().url().default('http://localhost:3000'),

  // DEC-014's claim/setup link is delivered by email. No transactional
  // email provider is wired up yet (see @acos/core-entitlements'
  // createClaimEmailSender) — this stays OPTIONAL and unenumerated on
  // purpose: setting it to an unimplemented provider name fails
  // deterministically only when createClaimEmailSender actually resolves
  // it, the same "optional provider selector" shape RESEARCH_PROVIDER's
  // sibling keys already use above.
  EMAIL_PROVIDER: z.string().trim().min(1).optional(),

  // Development-only Gmail SMTP sender, selected by EMAIL_PROVIDER=
  // gmail-dev (see @acos/core-entitlements' createClaimEmailSender,
  // which refuses this provider name outright in production regardless
  // of whether these are set). Both stay optional here for the same
  // reason EMAIL_PROVIDER does: an unset value is a normal, working
  // non-production state (claim links just log to the console), not a
  // validation failure.
  GMAIL_DEV_USER: z.string().trim().email().optional(),
  GMAIL_DEV_APP_PASSWORD: z.string().trim().min(1).optional(),

  // Production transactional email, selected by EMAIL_PROVIDER=resend
  // (AUTH-PO-12 — see @acos/core-identity's createActivationEmailSender).
  // Both stay optional here for the same reason GMAIL_DEV_USER/
  // GMAIL_DEV_APP_PASSWORD do: unset is a normal, working non-production
  // state. createActivationEmailSender itself refuses EMAIL_PROVIDER=
  // resend without both of these set, in any environment.
  RESEND_API_KEY: z.string().trim().min(1).optional(),
  RESEND_FROM_EMAIL: z.string().trim().email().optional(),

  // CMS-PO-010(R2) asset storage. OPTIONAL at this phase, like
  // RAZORPAY_SUBSCRIPTION_PLAN_ID above: no admin upload or customer
  // download HTTP endpoint exists yet to call createR2AssetStorage()
  // (@acos/core-cms), so a deployment without these still boots. They
  // become load-bearing only when that HTTP layer is built and wired up.
  //
  // R2_ACCOUNT_ID: the Cloudflare account id (not a secret by itself —
  // it appears in the R2 S3-compatible endpoint URL) used to build
  // https://<accountId>.r2.cloudflarestorage.com.
  //
  // R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY: an R2 API token's S3
  // credentials (Cloudflare dashboard -> R2 -> Manage API Tokens).
  // R2_SECRET_ACCESS_KEY is secret.
  //
  // R2_BUCKET_NAME: the bucket CMS assets are stored in. Not a secret,
  // but not defaulted either — createR2AssetStorage() refuses to start
  // without a real value rather than guessing one.
  R2_ACCOUNT_ID: z.string().trim().min(1).optional(),
  R2_ACCESS_KEY_ID: z.string().trim().min(1).optional(),
  R2_SECRET_ACCESS_KEY: z.string().trim().min(1).optional(),
  R2_BUCKET_NAME: z.string().trim().min(1).optional(),

  // Customer Fulfillment Phase B parallel-run boundary (spec §14/§17
  // Phase 4): while false (the default, and the only value this must
  // have in production until Stage 4 is explicitly authorized),
  // /access/[productId] keeps reading deliverables.ts unchanged for
  // every product, exactly as spec §14 requires ("existing... page keep
  // working against the old manifest unchanged until verified"). Set
  // true only in a non-production Stage 2/3 verification environment to
  // exercise the CMS-backed read path for ai_income_99/ai_freelancing_499
  // (the only two CMS-eligible products reachable from this page —
  // ai_client_acquisition_1499 is out of CMS scope by design, see
  // @acos/core-subscriptions' cmsAccess.ts, and always reads the legacy
  // manifest regardless of this flag).
  // Deliberately NOT z.coerce.boolean(): that coerces via JS's Boolean(),
  // under which the literal string "false" is truthy — an operator
  // setting CMS_ACCESS_CUTOVER_ENABLED=false would then actually enable
  // it. Only the literal strings "true"/"false" are accepted.
  CMS_ACCESS_CUTOVER_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),

  // AI Tutoring idempotency-key digest (Stage 3, CMS-PO-018-STAGE3-AUTH-001,
  // Gate A Decision B: `CMS_PO_018_STAGE3_GATE_A_STORAGE_DECISION.md`).
  // The raw client-supplied idempotency key is never persisted — only
  // HMAC-SHA256(secret, rawKey) is — so this secret's confidentiality is
  // what stands between "a recognized replay" and "a forgeable one."
  // OPTIONAL at the env-validation level, like R2_*/RAZORPAY_SUBSCRIPTION_PLAN_ID
  // above: a deployment that has not yet wired the Postgres-backed
  // tutoring accounting path still boots. @acos/core-tutoring's
  // `loadHmacKeyVersions()` is what actually fails closed — loudly, by
  // throwing, never by silently generating or defaulting a secret — the
  // moment this value is genuinely needed and absent.
  TUTORING_IDEMPOTENCY_HMAC_SECRET: z.string().trim().min(1).optional(),
  // The version number TUTORING_IDEMPOTENCY_HMAC_SECRET is currently
  // assigned. Every newly-computed digest is tagged with this version;
  // it is never inferred or guessed.
  TUTORING_IDEMPOTENCY_HMAC_KEY_VERSION: z.coerce.number().int().positive().default(1),
  // At most ONE historical secret, for a bounded rotation-overlap
  // window (Gate A Decision B) — not an unbounded key history. Both of
  // these, or neither, must be set; `loadHmacKeyVersions()` enforces
  // that pairing and rejects a previous version equal to the current one.
  TUTORING_IDEMPOTENCY_HMAC_SECRET_PREVIOUS: z.string().trim().min(1).optional(),
  TUTORING_IDEMPOTENCY_HMAC_KEY_VERSION_PREVIOUS: z.coerce.number().int().positive().optional(),
});

export type Env = z.infer<typeof envSchema>;
export type EnvKey = keyof Env;

/**
 * Variables whose VALUE must never be printed, logged, or returned.
 *
 * RAZORPAY_KEY_ID is deliberately absent: it is the publishable key that
 * goes to the browser for Checkout, and redacting it would suggest a
 * confidentiality it does not have. DATABASE_URL is deliberately present:
 * it carries a password.
 */
export const SECRET_KEYS = [
  'DATABASE_URL',
  'RAZORPAY_KEY_SECRET',
  'RAZORPAY_WEBHOOK_SECRET',
  'META_CAPI_ACCESS_TOKEN',
  'ANTHROPIC_API_KEY',
  'OPENAI_API_KEY',
  'GEMINI_API_KEY',
  'DOWNLOAD_GRANT_SECRET',
  'GOOGLE_PLACES_API_KEY',
  'GMAIL_DEV_APP_PASSWORD',
  'RESEND_API_KEY',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'TUTORING_IDEMPOTENCY_HMAC_SECRET',
  'TUTORING_IDEMPOTENCY_HMAC_SECRET_PREVIOUS',
] as const satisfies readonly EnvKey[];

export type SecretKey = (typeof SECRET_KEYS)[number];

export function isSecretKey(key: string): key is SecretKey {
  return (SECRET_KEYS as readonly string[]).includes(key);
}

/**
 * Thrown when the environment is not usable. Carries the offending KEY
 * NAMES and never their values.
 */
export class EnvValidationError extends Error {
  readonly missing: readonly string[];
  readonly invalid: readonly string[];

  constructor(missing: readonly string[], invalid: readonly string[]) {
    const parts: string[] = [];
    if (missing.length > 0) parts.push(`missing: ${missing.join(', ')}`);
    if (invalid.length > 0) parts.push(`invalid: ${invalid.join(', ')}`);
    super(
      `Invalid environment configuration (${parts.join('; ')}). ` +
        `See .env.example for the full list. Values are deliberately not shown.`,
    );
    this.name = 'EnvValidationError';
    this.missing = [...missing];
    this.invalid = [...invalid];
  }
}

/**
 * Validates process.env against the schema above and returns a typed
 * object. Throws (fails fast) on any missing/invalid variable — this is
 * meant to be called once at process boot in apps/web and apps/worker,
 * per architecture §11 (secrets validated at boot, not first request).
 */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (result.success) return result.data;

  // Built from paths, not from Zod's message: `error.toString()` embeds
  // the received value for enum mismatches, and a crash log is exactly
  // where a password must not appear.
  const missing: string[] = [];
  const invalid: string[] = [];
  for (const issue of result.error.issues) {
    const key = String(issue.path[0] ?? '(root)');
    const absent = issue.code === 'invalid_type' && source[key] === undefined;
    const bucket = absent ? missing : invalid;
    if (!bucket.includes(key)) bucket.push(key);
  }
  throw new EnvValidationError(missing.sort(), invalid.sort());
}

/**
 * A representation of the config that is safe to log.
 *
 * Secrets become `[redacted]` — not a truncated prefix, not a length.
 * A prefix identifies a key well enough to be worth stealing, and a
 * length narrows a brute force; neither helps anyone debugging, because
 * the useful question is "is it set?", which `[redacted]` vs `[unset]`
 * answers exactly.
 */
export function redactedEnv(env: Env): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  // Iterate the SCHEMA's keys, not Object.entries(env): Zod v3 omits an
  // absent `.optional()` field from the parsed object entirely rather
  // than setting it to `undefined`, so an unset optional secret (e.g.
  // OPENAI_API_KEY on an Anthropic-only deployment) would otherwise never
  // reach this loop at all and silently fall out of the summary.
  for (const key of Object.keys(envSchema.shape) as EnvKey[]) {
    const value = env[key];
    if (value === undefined) {
      out[key] = '[unset]';
    } else if (isSecretKey(key)) {
      out[key] = '[redacted]';
    } else {
      out[key] = typeof value === 'number' ? value : String(value);
    }
  }
  return out;
}

/**
 * Refuses to start if a secret has been exposed to the browser bundle.
 *
 * Next.js inlines any variable named `NEXT_PUBLIC_*` into client
 * JavaScript at build time, where it is world-readable forever. Copying
 * a secret to such a name — usually to make one page work — is a
 * plausible, quiet, unrecoverable mistake, so this makes it loud. Called
 * from loadEnvOrExit; safe to call anywhere.
 */
export function assertNoPublicSecrets(source: NodeJS.ProcessEnv = process.env): void {
  const exposed: string[] = [];
  for (const [key, value] of Object.entries(source)) {
    if (!key.startsWith('NEXT_PUBLIC_') || !value) continue;
    for (const secret of SECRET_KEYS) {
      const secretValue = source[secret];
      if (secretValue && secretValue.length >= 8 && value.includes(secretValue)) {
        // The NAME of the offending public variable, never either value.
        exposed.push(`${key} (contains ${secret})`);
      }
    }
  }
  if (exposed.length > 0) {
    throw new EnvValidationError(
      [],
      exposed.map((e) => `${e} — NEXT_PUBLIC_* is inlined into client JavaScript`),
    );
  }
}
