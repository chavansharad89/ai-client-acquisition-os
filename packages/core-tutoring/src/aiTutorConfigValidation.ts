import type { CreateAiTutorConfigVersionInput } from './aiTutorConfigRepository';

// CMS-PO-021 v1.6 §6b.3 -- the single, strict validation boundary
// between an arbitrary HTTP request body and the literal-typed
// `CreateAiTutorConfigVersionInput` the repository requires. This is
// the ONLY place in this package that is allowed to look at an
// unvalidated client-supplied value for this feature; everything past
// this function sees only the already-narrowed literal shape.
// -----------------------------------------------------------------------
// Exactly seven client-supplied fields are permitted -- `createdBy` is
// NOT one of them; the caller (the API route) sources it from the
// authenticated session, never from this body, and this function has
// no field for it at all.
// -----------------------------------------------------------------------

export type AiTutorConfigVersionValidationErrorKind =
  | 'MISSING_FIELD'
  | 'UNKNOWN_FIELD'
  | 'INVALID_TYPE'
  | 'UNAPPROVED_VALUE'
  | 'INVALID_NULL_USAGE';

export interface AiTutorConfigVersionValidationError {
  readonly kind: AiTutorConfigVersionValidationErrorKind;
  readonly field: string;
}

export type ValidateCreateAiTutorConfigVersionBodyResult =
  | { readonly kind: 'VALID'; readonly value: Omit<CreateAiTutorConfigVersionInput, 'createdBy'> }
  | { readonly kind: 'INVALID'; readonly errors: readonly AiTutorConfigVersionValidationError[] };

const ALLOWED_FIELDS = [
  'dailyAcceptedRequestLimit',
  'monthlyBudgetPaise',
  'maxOutputTokens',
  'geminiModel',
  'fxRate',
  'fxRateUpdatedAt',
  'perRequestReservationPaise',
] as const;

type AllowedField = (typeof ALLOWED_FIELDS)[number];

const EXACT_NUMERIC_FIELDS: ReadonlyArray<{ readonly field: AllowedField; readonly requiredValue: number }> = [
  { field: 'dailyAcceptedRequestLimit', requiredValue: 50 },
  { field: 'monthlyBudgetPaise', requiredValue: 50_000 },
  { field: 'maxOutputTokens', requiredValue: 300 },
];

const REQUIRED_NULL_FIELDS: readonly AllowedField[] = ['geminiModel', 'fxRate', 'fxRateUpdatedAt', 'perRequestReservationPaise'];

/**
 * Validates a create request body against CMS-PO-021 §6b.3's exact
 * rules: every one of the seven fields must be present; the three
 * mandatory numeric fields must each equal their single approved
 * value; the three explicitly-permitted-unresolved fields must each be
 * exactly `null`; no other field is accepted. A record failing any
 * single check is rejected in full -- this function never returns a
 * partially-valid result.
 */
export function validateCreateAiTutorConfigVersionBody(
  body: unknown,
): ValidateCreateAiTutorConfigVersionBodyResult {
  const errors: AiTutorConfigVersionValidationError[] = [];

  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { kind: 'INVALID', errors: [{ kind: 'INVALID_TYPE', field: '(body)' }] };
  }
  const record = body as Record<string, unknown>;

  for (const key of Object.keys(record)) {
    if (!(ALLOWED_FIELDS as readonly string[]).includes(key)) {
      errors.push({ kind: 'UNKNOWN_FIELD', field: key });
    }
  }

  for (const field of ALLOWED_FIELDS) {
    if (!(field in record)) {
      errors.push({ kind: 'MISSING_FIELD', field });
    }
  }

  for (const { field, requiredValue } of EXACT_NUMERIC_FIELDS) {
    if (!(field in record)) continue; // already reported as MISSING_FIELD above
    const value = record[field];
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      errors.push({ kind: 'INVALID_TYPE', field });
    } else if (value !== requiredValue) {
      errors.push({ kind: 'UNAPPROVED_VALUE', field });
    }
  }

  for (const field of REQUIRED_NULL_FIELDS) {
    if (!(field in record)) continue; // already reported as MISSING_FIELD above
    if (record[field] !== null) {
      errors.push({ kind: 'INVALID_NULL_USAGE', field });
    }
  }

  if (errors.length > 0) {
    return { kind: 'INVALID', errors };
  }

  return {
    kind: 'VALID',
    value: {
      dailyAcceptedRequestLimit: 50,
      monthlyBudgetPaise: 50_000,
      maxOutputTokens: 300,
      geminiModel: null,
      fxRate: null,
      fxRateUpdatedAt: null,
      perRequestReservationPaise: null,
    },
  };
}
