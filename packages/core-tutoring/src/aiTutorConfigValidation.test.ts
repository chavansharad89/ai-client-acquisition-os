import { describe, expect, it } from 'vitest';

import { validateCreateAiTutorConfigVersionBody } from './aiTutorConfigValidation';

const VALID_BODY = {
  dailyAcceptedRequestLimit: 50,
  monthlyBudgetPaise: 50_000,
  maxOutputTokens: 300,
  geminiModel: null,
  fxRate: null,
  fxRateUpdatedAt: null,
  perRequestReservationPaise: null,
};

describe('validateCreateAiTutorConfigVersionBody — valid input', () => {
  it('accepts the exact approved payload', () => {
    const result = validateCreateAiTutorConfigVersionBody(VALID_BODY);
    expect(result.kind).toBe('VALID');
  });
});

describe('validateCreateAiTutorConfigVersionBody — missing fields', () => {
  it.each(Object.keys(VALID_BODY))('rejects a body missing %s', (field) => {
    const body = { ...VALID_BODY } as Record<string, unknown>;
    delete body[field];
    const result = validateCreateAiTutorConfigVersionBody(body);
    expect(result.kind).toBe('INVALID');
    if (result.kind === 'INVALID') {
      expect(result.errors.some((e) => e.kind === 'MISSING_FIELD' && e.field === field)).toBe(true);
    }
  });
});

describe('validateCreateAiTutorConfigVersionBody — unknown fields', () => {
  it('rejects an extra, unrecognized field', () => {
    const result = validateCreateAiTutorConfigVersionBody({ ...VALID_BODY, extraField: 'nope' });
    expect(result.kind).toBe('INVALID');
    if (result.kind === 'INVALID') {
      expect(result.errors.some((e) => e.kind === 'UNKNOWN_FIELD' && e.field === 'extraField')).toBe(true);
    }
  });

  it('rejects createdBy in the body — it is never client-suppliable', () => {
    const result = validateCreateAiTutorConfigVersionBody({ ...VALID_BODY, createdBy: 'attacker-user' });
    expect(result.kind).toBe('INVALID');
    if (result.kind === 'INVALID') {
      expect(result.errors.some((e) => e.kind === 'UNKNOWN_FIELD' && e.field === 'createdBy')).toBe(true);
    }
  });
});

describe('validateCreateAiTutorConfigVersionBody — invalid types', () => {
  it('rejects a string daily limit', () => {
    const result = validateCreateAiTutorConfigVersionBody({ ...VALID_BODY, dailyAcceptedRequestLimit: '50' });
    expect(result.kind).toBe('INVALID');
    if (result.kind === 'INVALID') {
      expect(result.errors.some((e) => e.kind === 'INVALID_TYPE' && e.field === 'dailyAcceptedRequestLimit')).toBe(true);
    }
  });

  it('rejects the overall body not being an object', () => {
    const result = validateCreateAiTutorConfigVersionBody('not an object');
    expect(result.kind).toBe('INVALID');
  });

  it('rejects an array body', () => {
    const result = validateCreateAiTutorConfigVersionBody([]);
    expect(result.kind).toBe('INVALID');
  });

  it('rejects a null body', () => {
    const result = validateCreateAiTutorConfigVersionBody(null);
    expect(result.kind).toBe('INVALID');
  });
});

describe('validateCreateAiTutorConfigVersionBody — unapproved values', () => {
  it('rejects a daily limit other than 50', () => {
    const result = validateCreateAiTutorConfigVersionBody({ ...VALID_BODY, dailyAcceptedRequestLimit: 51 });
    expect(result.kind).toBe('INVALID');
    if (result.kind === 'INVALID') {
      expect(result.errors.some((e) => e.kind === 'UNAPPROVED_VALUE' && e.field === 'dailyAcceptedRequestLimit')).toBe(true);
    }
  });

  it('rejects a monthly budget other than 50,000 paise', () => {
    const result = validateCreateAiTutorConfigVersionBody({ ...VALID_BODY, monthlyBudgetPaise: 60_000 });
    expect(result.kind).toBe('INVALID');
    if (result.kind === 'INVALID') {
      expect(result.errors.some((e) => e.kind === 'UNAPPROVED_VALUE' && e.field === 'monthlyBudgetPaise')).toBe(true);
    }
  });

  it('rejects a max-output-tokens other than 300', () => {
    const result = validateCreateAiTutorConfigVersionBody({ ...VALID_BODY, maxOutputTokens: 4_000 });
    expect(result.kind).toBe('INVALID');
    if (result.kind === 'INVALID') {
      expect(result.errors.some((e) => e.kind === 'UNAPPROVED_VALUE' && e.field === 'maxOutputTokens')).toBe(true);
    }
  });
});

describe('validateCreateAiTutorConfigVersionBody — invalid null usage (unresolved fields)', () => {
  it('rejects a non-null Gemini model — no model is approved', () => {
    const result = validateCreateAiTutorConfigVersionBody({ ...VALID_BODY, geminiModel: 'gemini-3.5-flash-lite' });
    expect(result.kind).toBe('INVALID');
    if (result.kind === 'INVALID') {
      expect(result.errors.some((e) => e.kind === 'INVALID_NULL_USAGE' && e.field === 'geminiModel')).toBe(true);
    }
  });

  it('rejects a non-null FX rate — no rate is Finance-approved', () => {
    const result = validateCreateAiTutorConfigVersionBody({ ...VALID_BODY, fxRate: 83.1 });
    expect(result.kind).toBe('INVALID');
    if (result.kind === 'INVALID') {
      expect(result.errors.some((e) => e.kind === 'INVALID_NULL_USAGE' && e.field === 'fxRate')).toBe(true);
    }
  });

  it('rejects a non-null per-request reservation amount — no figure is approved', () => {
    const result = validateCreateAiTutorConfigVersionBody({ ...VALID_BODY, perRequestReservationPaise: 10 });
    expect(result.kind).toBe('INVALID');
    if (result.kind === 'INVALID') {
      expect(result.errors.some((e) => e.kind === 'INVALID_NULL_USAGE' && e.field === 'perRequestReservationPaise')).toBe(true);
    }
  });

  it('rejects a non-null FX rate update timestamp', () => {
    const result = validateCreateAiTutorConfigVersionBody({ ...VALID_BODY, fxRateUpdatedAt: '2026-12-01T00:00:00.000Z' });
    expect(result.kind).toBe('INVALID');
    if (result.kind === 'INVALID') {
      expect(result.errors.some((e) => e.kind === 'INVALID_NULL_USAGE' && e.field === 'fxRateUpdatedAt')).toBe(true);
    }
  });
});

describe('validateCreateAiTutorConfigVersionBody — partial records are rejected in full', () => {
  it('reports every violation, not just the first, and never returns VALID when any check fails', () => {
    const result = validateCreateAiTutorConfigVersionBody({
      dailyAcceptedRequestLimit: 20,
      monthlyBudgetPaise: 50_000,
      maxOutputTokens: 300,
      geminiModel: 'some-model',
      fxRate: null,
      fxRateUpdatedAt: null,
      // perRequestReservationPaise intentionally omitted
    });
    expect(result.kind).toBe('INVALID');
    if (result.kind === 'INVALID') {
      expect(result.errors.length).toBeGreaterThanOrEqual(3);
      expect(result.errors.some((e) => e.kind === 'UNAPPROVED_VALUE' && e.field === 'dailyAcceptedRequestLimit')).toBe(true);
      expect(result.errors.some((e) => e.kind === 'INVALID_NULL_USAGE' && e.field === 'geminiModel')).toBe(true);
      expect(result.errors.some((e) => e.kind === 'MISSING_FIELD' && e.field === 'perRequestReservationPaise')).toBe(true);
    }
  });
});
