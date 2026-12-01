export { resolveDisplayName } from './displayName';
export type { DisplayNameDeps } from './displayName';

export { createPgPlanDisplayNameRepository } from './planDisplayNameRepository';
export type {
  PlanDisplayNameRepository,
  SqlClient as PlanDisplayNameSqlClient,
} from './planDisplayNameRepository';

export type { PlanDisplayName } from './types';

export { fakePlanDisplayNameRepository } from './testing/fakePlanDisplayNameRepository';

export { createPgContentItemRepository } from './contentItemRepository';
export type {
  ContentItemRepository,
  SqlClient as ContentItemSqlClient,
} from './contentItemRepository';

export type {
  ContentItem,
  ContentNodeType,
  ContentLifecycleStatus,
  NewContentItem,
  NewContainerContentItem,
  NewAssetContentItem,
  NewReplacementAssetItem,
} from './types';

export { fakeContentItemRepository } from './testing/fakeContentItemRepository';
export { FakeUniqueViolationError } from './testing/fakeContentItemRepository';

export { createPgContentItemProgressRepository } from './contentItemProgressRepository';
export type { ContentItemProgressRepository } from './contentItemProgressRepository';
export type { ContentItemProgress } from './types';
export { fakeContentItemProgressRepository } from './testing/fakeContentItemProgressRepository';

export { publishReplacementTransaction } from './contentReplacementTransaction';
export type { SqlPool, PublishReplacementInput } from './contentReplacementTransaction';

export { createPgObsoleteObjectRepository } from './obsoleteObjectRepository';
export type {
  ObsoleteObjectRepository,
  ObsoleteContentObject,
  NewObsoleteContentObject,
} from './obsoleteObjectRepository';

export { createPgUploadSessionRepository } from './uploadSessionRepository';
export type {
  UploadSessionRepository,
  UploadSession,
  NewUploadSession,
} from './uploadSessionRepository';
export { fakeUploadSessionRepository } from './testing/fakeUploadSessionRepository';

export type { AssetStorage, UploadAuthorization, DownloadAuthorization, StoredObjectMetadata } from './assetStorage';
export { fakeAssetStorage } from './testing/fakeAssetStorage';
export type { FakeAssetStorage } from './testing/fakeAssetStorage';

export {
  createR2AssetStorage,
  R2ConfigError,
  RawObjectReadError,
  RawObjectTooLargeError,
  UPLOAD_AUTHORIZATION_TTL_SECONDS,
  DOWNLOAD_AUTHORIZATION_TTL_SECONDS,
} from './r2AssetStorage';
export type { R2AssetStorageConfig } from './r2AssetStorage';

// CMS-PO-018-STAGE3-RAW-READ-001 (independent review finding
// RAW-READ-REV-1): `createR2RawObjectReader`/`RawObjectReader` are
// deliberately NOT exported from this public index. The approved
// decision requires raw-object reading to be mediated exclusively
// through `@acos/core-tutoring`'s `readTextDocument()` -- exporting the
// R2 capability itself here would let any package that already depends
// on `@acos/core-cms` (including `apps/worker/cmsCleanup`) construct and
// call it directly with an arbitrary key, bypassing that gating
// entirely. Nothing in this repository currently imports these two
// names via the public package path (only `index.ts` itself and
// `r2AssetStorage.test.ts` reference them, both via the internal
// `./r2AssetStorage` relative path) -- removing them from this index
// closes the gap structurally rather than relying on nobody writing
// that import.

export {
  createR2DirectUploadTarget,
  migratePlusLegacyAssetsToR2,
  PLUS_LEGACY_MIGRATION_PRODUCT_ID,
  PreconditionFailedError,
} from './legacyAssetR2Migration';
export type {
  LegacyAssetUploadReport,
  R2DirectUploadConfig,
  R2DirectUploadTarget,
  R2ObjectMetadata,
  ReadLocalLegacyFile,
} from './legacyAssetR2Migration';
export { fakeR2DirectUploadTarget } from './testing/fakeR2DirectUploadTarget';

export {
  MAX_ASSET_BYTES,
  MAX_TEXT_ASSET_BYTES,
  validateAssetCandidate,
  buildAssetStorageKey,
  parseAssetStorageKey,
  assetKindForExtension,
  normalizeAssetExtension,
} from './assetValidation';
export type { AssetCandidate, ParsedAssetStorageKey } from './assetValidation';

export { toPublicContentItem } from './contentItemDto';
export type { PublicContentItem } from './contentItemDto';

export {
  requestAssetUploadAuthorization,
  completeAssetUpload,
  publishReplacement,
} from './assetIngestionService';
export type {
  AssetIngestionServiceDeps,
  RequestAssetUploadAuthorizationInput,
  AssetUploadAuthorization,
  CompleteAssetUploadInput,
  CompleteNewAssetInput,
  CompleteReplacementAssetInput,
} from './assetIngestionService';

export { isCmsEligibleProduct } from './cmsEligibility';

export { backfillContentItemsFromDeliverables, extensionOfLegacyStorageKey } from './deliverablesBackfill';
export type { DeliverableBackfillRowReport } from './deliverablesBackfill';

export { setDisplayNameOverride } from './displayNameService';
export type { DisplayNameServiceDeps } from './displayNameService';

export {
  createContainer,
  createAsset,
  getContentItem,
  listChildren,
  listRoots,
  listByOwningProduct,
  updateContentMetadata,
  setLifecycleStatus,
  archiveContentItem,
} from './contentService';
export type { ContentServiceDeps } from './contentService';

export {
  listPublishedContentForPlans,
  getPublishedContentItemForPlans,
} from './customerContentService';
export type { CustomerContentServiceDeps } from './customerContentService';

export { createPgCmsAdminRepository } from './cmsAdminRepository';
export type {
  CmsAdminRepository,
  SqlClient as CmsAdminSqlClient,
} from './cmsAdminRepository';
export type { CmsAdmin } from './types';
export { fakeCmsAdminRepository } from './testing/fakeCmsAdminRepository';

export { requireCmsAdmin, NotCmsAdminError } from './cmsAdminAuthorization';
export type { CmsAdminAuthorizationDeps } from './cmsAdminAuthorization';

export { CmsValidationError } from './errors';
export type { CmsValidationReason } from './errors';
