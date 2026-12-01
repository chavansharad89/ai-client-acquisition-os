export {
  isResolvedScope,
  assertResolvedScope,
  resolveTopicDocumentScope,
  ScopeResolutionError,
  UnresolvedScopeError,
  type ResolvedScope,
  type ScopeRejectionReason,
  type TutoringContentDeps,
} from './scope';

export {
  assertChunksWithinScope,
  UnauthorizedChunkError,
  type DocumentChunk,
} from './chunkAuthorization';

export { chunkPages, type PageText, type PageChunk } from './chunking';

export { LexicalDocumentRetriever, type DocumentRetriever } from './retrieval';

export {
  DeterministicFakeSufficiencyClassifier,
  type SufficiencyClassifier,
  type SufficiencyLabel,
  type SufficiencyResult,
} from './sufficiency';

export {
  DeterministicFakeAnswerGenerator,
  RefusedGenerationError,
  validateGeneratedAnswer,
  type AnswerGenerator,
  type Citation,
  type ClaimToEvidence,
  type GeneratedAnswer,
  type GenerationOutcome,
} from './generation';

export { buildGenerationContext, type GenerationContext } from './generationContext';

export {
  DeterministicFakeAnswerVerifier,
  type AnswerVerifier,
  type VerificationResult,
} from './verification';

export { InMemoryUsageLedger, UsageLimitExceededError, type UsageLedgerConfig } from './usageLedger';

export { askAboutTopic, type AskResult, type TutoringPipelineDeps } from './pipeline';

export {
  resolveIdempotentRequest,
  isReplay,
  answerNoLongerAvailableMessage,
  ANSWER_NO_LONGER_AVAILABLE_MESSAGE,
  type IdempotentRequestRecord,
  type IncomingIdempotentRequest,
  type IdempotencyResolution,
  type IdempotentRequestStatus,
  type RetainedAnswerContent,
} from './idempotency';

export {
  loadHmacKeyVersions,
  IdempotencyKeyConfigError,
  UnknownKeyVersionError,
  type HmacKeyVersions,
  type HmacKeyEnv,
} from './idempotencyDigest';

export {
  acceptTutoringRequest,
  reconcileTutoringRequest,
  markTutoringRequestFailed,
  markTutoringRequestProcessing,
  recoverStaleProcessingRequests,
  istDateString,
  istMonthString,
  DAILY_QUESTION_LIMIT,
  MONTHLY_BUDGET_CEILING_PAISE,
  type AcceptTutoringRequestInput,
  type AcceptanceOutcome,
  type ReconcileTutoringRequestInput,
  type ReconciliationOutcome,
  type SqlPool,
} from './acceptanceTransaction';

export {
  readTextDocument,
  type ReadTextDocumentResult,
  type RawDocumentReaderDeps,
  type RawDocumentReaderStorage,
} from './rawDocumentReader';

export { normalizeDocumentText, type NormalizationResult } from './textNormalization';

export {
  chunkNormalizedText,
  computeChunkId,
  DEFAULT_MAX_CHUNK_CHARS,
  DEFAULT_OVERLAP_CHARS,
  type ChunkingOptions,
  type TextChunk,
} from './textChunking';

export { publishDocumentChunks, type PublishOutcome } from './chunkPersistence';

export {
  ingestTextDocument,
  type IngestOutcome,
  type IngestTextDocumentOptions,
} from './ingestTextDocument';

export {
  retrieveRelevantChunks,
  MAX_QUERY_LENGTH,
  MAX_RESULTS,
  type RetrievalOutcome,
  type RetrievedChunk,
  type RetrieveRelevantChunksDeps,
  type RetrieveRelevantChunksOptions,
} from './retrieveRelevantChunks';

export {
  PostgresDocumentRetriever,
  InvalidRetrievedChunkError,
  type RetrieveRelevantChunksFn,
} from './postgresDocumentRetriever';

export {
  RETENTION_DAYS,
  DEFAULT_BATCH_SIZE as RETENTION_DEFAULT_BATCH_SIZE,
  DEFAULT_MAX_BATCHES as RETENTION_DEFAULT_MAX_BATCHES,
  retentionCutoff,
  redactExpiredAnswers,
  type AnswerRedactionStore,
  type AnswerRetentionRunOptions,
  type AnswerRetentionRunResult,
} from './answerRetention';

export { createAnswerRedactionStore } from './answerRetentionPgStore';

export {
  createPgAiTutorConfigVersionRepository,
  type AiTutorConfigVersion,
  type AiTutorConfigVersionRepository,
  type CreateAiTutorConfigVersionInput,
  type ListAiTutorConfigVersionsOptions,
  type SqlClient as AiTutorConfigSqlClient,
} from './aiTutorConfigRepository';

export {
  validateCreateAiTutorConfigVersionBody,
  type AiTutorConfigVersionValidationError,
  type AiTutorConfigVersionValidationErrorKind,
  type ValidateCreateAiTutorConfigVersionBodyResult,
} from './aiTutorConfigValidation';
