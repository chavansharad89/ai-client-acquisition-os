import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl as defaultGetSignedUrl } from '@aws-sdk/s3-request-presigner';

import type { AssetStorage, DownloadAuthorization, StoredObjectMetadata, UploadAuthorization } from './assetStorage';

// CMS-PO-010(R2) -- the Cloudflare R2 AssetStorage adapter.
// -----------------------------------------------------------------------
// The only file in this package that imports an R2/S3 SDK. Everything
// else (assetValidation.ts, assetIngestionService.ts,
// contentReplacementTransaction.ts) depends only on the provider-agnostic
// AssetStorage interface (assetStorage.ts) and is unaffected by this file
// existing. R2 exposes an S3-compatible API, so this is built on
// @aws-sdk/client-s3 + @aws-sdk/s3-request-presigner pointed at R2's
// S3-compatible endpoint (https://<accountId>.r2.cloudflarestorage.com,
// region "auto") -- no Cloudflare-specific SDK is needed.
//
// Mirrors createAnthropicResearchModel's (anthropicModel.ts) shape:
// config is passed in explicitly, never read from process.env by this
// module -- the caller supplies loadEnv().R2_* -- and a `client`/`signUrl`
// can be injected to make this fully testable without real credentials.
// -----------------------------------------------------------------------

/** Thrown for missing/blank R2 configuration -- a wiring fault, never an attacker's doing. Never includes a credential VALUE, only the names of the missing fields. */
export class R2ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'R2ConfigError';
  }
}

/** Admin direct-upload URL lifetime. Not fixed by a PO decision (unlike the 1-hour customer download below) -- an engineering default for "the admin is actively uploading right now," short enough to limit a leaked URL's usefulness. */
export const UPLOAD_AUTHORIZATION_TTL_SECONDS = 15 * 60;

/** Customer download signed-URL lifetime (CMS-PO-010(R2)-B / Secondary Decision: "exactly 1 hour"). Fixed at the provider boundary rather than left to whatever a caller passes, so the approved security property holds regardless of what a future HTTP layer requests. */
export const DOWNLOAD_AUTHORIZATION_TTL_SECONDS = 60 * 60;

export interface R2AssetStorageConfig {
  /** Cloudflare account id -- builds the R2 S3-compatible endpoint. Required unless `client` is supplied. */
  accountId?: string;
  /** R2 API token access key id. Required unless `client` is supplied. Secret. */
  accessKeyId?: string;
  /** R2 API token secret. Required unless `client` is supplied. Secret. */
  secretAccessKey?: string;
  /** R2 bucket name. Always required -- the bucket is supplied per-request to the S3-compatible API, not baked into the client, so an injected `client` does not make this optional. */
  bucketName: string;
  /** Injected S3Client for tests. When omitted, one is constructed from accountId/accessKeyId/secretAccessKey. */
  client?: S3Client;
  /** Injected signer for tests (defaults to @aws-sdk/s3-request-presigner's getSignedUrl). Never used to reach a real network in a unit test. */
  signUrl?: (
    client: S3Client,
    command: PutObjectCommand | GetObjectCommand,
    options: { expiresIn: number },
  ) => Promise<string>;
}

type RequiredConfigKey = 'accountId' | 'accessKeyId' | 'secretAccessKey';

/** The env var each required-unless-client field corresponds to -- surfaced in R2ConfigError so the message tells a deployer exactly what to set, matching loadEnv()'s "KEY NAMES only, never values" convention (packages/config/src/env.ts). */
const ENV_VAR_NAMES: Record<RequiredConfigKey, string> = {
  accountId: 'R2_ACCOUNT_ID',
  accessKeyId: 'R2_ACCESS_KEY_ID',
  secretAccessKey: 'R2_SECRET_ACCESS_KEY',
};

function requireConfigValue(config: R2AssetStorageConfig, key: RequiredConfigKey): string {
  const value = config[key];
  if (!value || !value.trim()) {
    throw new R2ConfigError(
      `createR2AssetStorage needs ${ENV_VAR_NAMES[key]} (pass loadEnv().${ENV_VAR_NAMES[key]}) ` +
        'or an injected client. It will not read the ambient environment. Values are deliberately not shown.',
    );
  }
  return value.trim();
}

/** Shared by {@link createR2AssetStorage} and {@link createR2RawObjectReader} so both build an identical client/bucket from the same config, without duplicating validation. */
function buildClientAndBucket(config: R2AssetStorageConfig): { client: S3Client; bucketName: string } {
  if (!config.bucketName || !config.bucketName.trim()) {
    throw new R2ConfigError(
      'createR2AssetStorage needs R2_BUCKET_NAME (pass loadEnv().R2_BUCKET_NAME). ' +
        'The bucket is supplied per-request to R2, so an injected client does not make this optional.',
    );
  }
  const bucketName = config.bucketName.trim();
  const client =
    config.client ??
    new S3Client({
      region: 'auto',
      endpoint: `https://${requireConfigValue(config, 'accountId')}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: requireConfigValue(config, 'accessKeyId'),
        secretAccessKey: requireConfigValue(config, 'secretAccessKey'),
      },
    });
  return { client, bucketName };
}

/** AWS SDK v3's shape for a HeadObjectCommand 404 -- distinguishes "no object at this key" (returns null, a normal outcome) from any other failure (rethrown). */
function isObjectNotFound(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const name = (error as { name?: unknown }).name;
  if (name === 'NotFound' || name === 'NoSuchKey') return true;
  const statusCode = (error as { $metadata?: { httpStatusCode?: unknown } }).$metadata?.httpStatusCode;
  return statusCode === 404;
}

/**
 * Builds the R2-backed AssetStorage adapter (CMS-PO-010(R2) Phase 3).
 *
 * `bucketName` is always required. `accountId`/`accessKeyId`/`secretAccessKey`
 * are required unless `client` is supplied (tests inject `client` and
 * `signUrl` instead; see r2AssetStorage.test.ts) -- this module never reads
 * process.env itself, matching createAnthropicResearchModel's convention.
 */
export function createR2AssetStorage(config: R2AssetStorageConfig): AssetStorage {
  const { client, bucketName } = buildClientAndBucket(config);
  const signUrl = config.signUrl ?? defaultGetSignedUrl;

  return {
    async createUploadAuthorization(key, contentType, _maxBytes): Promise<UploadAuthorization> {
      // _maxBytes is accepted for interface compliance but cannot be
      // enforced by a presigned PUT -- R2/S3 presigned PUT signs a fixed
      // Content-Length, not a ceiling, and a content-length-range
      // condition is only available via presigned POST policies, whose
      // multi-field form shape does not fit this interface's single
      // uploadUrl. The 500MB ceiling is actually gated by
      // validateAssetCandidate() against headObject()'s ACTUAL size at
      // completeAssetUpload() (assetIngestionService.ts) -- the same
      // "provider metadata is authoritative" trust model this interface
      // already establishes.
      const command = new PutObjectCommand({ Bucket: bucketName, Key: key, ContentType: contentType });
      const uploadUrl = await signUrl(client, command, { expiresIn: UPLOAD_AUTHORIZATION_TTL_SECONDS });
      return { uploadUrl, expiresAt: new Date(Date.now() + UPLOAD_AUTHORIZATION_TTL_SECONDS * 1000) };
    },

    async headObject(key): Promise<StoredObjectMetadata | null> {
      try {
        const result = await client.send(new HeadObjectCommand({ Bucket: bucketName, Key: key }));
        return {
          bytes: result.ContentLength ?? 0,
          contentType: result.ContentType ?? '',
        };
      } catch (error) {
        if (isObjectNotFound(error)) return null;
        throw error;
      }
    },

    async createDownloadAuthorization(key, _ttlSeconds): Promise<DownloadAuthorization> {
      // _ttlSeconds is part of the AssetStorage interface (provider-
      // agnostic), but CMS-PO-010(R2)-B fixes the customer download
      // signed-URL lifetime at exactly one hour -- this adapter enforces
      // that itself rather than trusting whatever a future caller passes.
      const command = new GetObjectCommand({ Bucket: bucketName, Key: key });
      const downloadUrl = await signUrl(client, command, { expiresIn: DOWNLOAD_AUTHORIZATION_TTL_SECONDS });
      return { downloadUrl, expiresAt: new Date(Date.now() + DOWNLOAD_AUTHORIZATION_TTL_SECONDS * 1000) };
    },

    async deleteObject(key): Promise<void> {
      await client.send(new DeleteObjectCommand({ Bucket: bucketName, Key: key }));
    },
  };
}

// CMS-PO-018-STAGE3-RAW-READ-001 -- a deliberately SEPARATE, narrower
// capability from AssetStorage above, never merged into that interface.
// -----------------------------------------------------------------------
// AssetStorage's existing four methods are safe for every current
// consumer (including apps/worker/cmsCleanup) to hold, because none of
// them hands over object CONTENT: headObject is metadata-only,
// createDownloadAuthorization hands control to the end-user's own
// browser/CDN via a signed URL, and deleteObject removes rather than
// reveals. A method that returns raw bytes to arbitrary in-process code
// is a materially different trust boundary -- the approved decision
// (CMS_PO_018_STAGE3_RAW_OBJECT_READ_BOUNDARY_DECISION.md) is that this
// capability is never added to AssetStorage itself, and its only
// approved caller is @acos/core-tutoring's gating wrapper
// (rawDocumentReader.ts), which is the sole place that ever imports
// RawObjectReader -- apps/worker/cmsCleanup has no reason to construct
// or hold one, and nothing here exposes it through any public/
// unauthenticated route.
// -----------------------------------------------------------------------

/** Thrown when an object's actual size -- discovered incrementally while streaming, not merely declared -- exceeds the caller's `maxBytes`. Read is aborted as soon as the cap is crossed; the object is never fully buffered first and checked after. */
export class RawObjectTooLargeError extends Error {
  readonly key: string;
  readonly maxBytes: number;
  constructor(key: string, maxBytes: number) {
    super(`object at '${key}' exceeds the ${maxBytes}-byte read cap`);
    this.name = 'RawObjectTooLargeError';
    this.key = key;
    this.maxBytes = maxBytes;
  }
}

/** Thrown for an unexpected storage-layer failure (network, permissions, provider outage) -- never for "object not found" (that's `null`, a normal outcome, matching `headObject`'s own convention) and never for an oversized object (that's {@link RawObjectTooLargeError}). The underlying provider error is deliberately not attached or stringified into this error's own message, consistent with {@link R2ConfigError}'s "never show values" convention -- only the key (not a secret) and a generic cause are surfaced. */
export class RawObjectReadError extends Error {
  readonly key: string;
  constructor(key: string, cause: unknown) {
    super(`failed to read object at '${key}'`);
    this.name = 'RawObjectReadError';
    this.key = key;
    this.cause = cause;
  }
}

export interface RawObjectReader {
  /**
   * Reads an object's full bytes, or `null` if no object exists at
   * `key` -- the same not-found convention as {@link AssetStorage.headObject}.
   * Enforces `maxBytes` twice: a fast-path rejection against the
   * provider's declared `Content-Length` before any byte is streamed,
   * and a second, authoritative check against the ACTUAL streamed byte
   * count (aborting mid-stream the instant it's exceeded) -- the
   * declared header is never trusted alone, the same "provider metadata
   * is a hint, the real check is live" posture {@link AssetStorage}'s own
   * upload-authorization/completion split already establishes.
   */
  readObjectBytes(key: string, maxBytes: number): Promise<Buffer | null>;
}

/**
 * Builds the R2-backed {@link RawObjectReader} (CMS-PO-018-STAGE3-RAW-READ-001).
 * Shares {@link createR2AssetStorage}'s own client/bucket construction
 * and config validation via {@link buildClientAndBucket} -- same
 * credentials, same bucket, same "never read process.env, never show
 * values" posture -- but returns a distinct, narrower interface that is
 * never attached to the `AssetStorage` object itself.
 */
export function createR2RawObjectReader(config: R2AssetStorageConfig): RawObjectReader {
  const { client, bucketName } = buildClientAndBucket(config);

  return {
    async readObjectBytes(key, maxBytes): Promise<Buffer | null> {
      let result;
      try {
        result = await client.send(new GetObjectCommand({ Bucket: bucketName, Key: key }));
      } catch (error) {
        if (isObjectNotFound(error)) return null;
        throw new RawObjectReadError(key, error);
      }

      // Fast-path: reject on the provider's declared size before
      // streaming a single byte, when it reports one.
      if (typeof result.ContentLength === 'number' && result.ContentLength > maxBytes) {
        throw new RawObjectTooLargeError(key, maxBytes);
      }

      const body = result.Body;
      if (!body) return Buffer.alloc(0);

      const chunks: Buffer[] = [];
      let total = 0;
      try {
        // AWS SDK v3's Body is an async-iterable byte stream in the
        // Node.js runtime (not the browser ReadableStream variant) --
        // this package already targets Node (see r2AssetStorage's own
        // S3Client usage elsewhere), so this is safe to assume here.
        for await (const chunk of body as AsyncIterable<Uint8Array>) {
          total += chunk.length;
          if (total > maxBytes) {
            // Authoritative check: the ACTUAL streamed total, not the
            // (possibly absent or wrong) declared Content-Length.
            // Abort immediately -- never finish reading an oversized
            // object just to throw afterward.
            throw new RawObjectTooLargeError(key, maxBytes);
          }
          chunks.push(Buffer.from(chunk));
        }
      } catch (error) {
        if (error instanceof RawObjectTooLargeError) throw error;
        throw new RawObjectReadError(key, error);
      }
      return Buffer.concat(chunks);
    },
  };
}
