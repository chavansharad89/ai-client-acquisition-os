import { NotCmsAdminError, requireCmsAdmin } from '@acos/core-cms';
import { requireUser, UnauthenticatedError } from '@acos/core-identity';
import {
  validateCreateAiTutorConfigVersionBody,
  type AiTutorConfigVersionValidationErrorKind,
} from '@acos/core-tutoring';
import { NextResponse, type NextRequest } from 'next/server';

import { commerceRepositories } from '../../../../../src/server/commerceRepositories';
import { readSessionToken } from '../../../../../src/server/session';

// GET  /api/cms/admin/ai-tutor-config -- administrative history of AI
//      Tutor configuration-version records (CMS-PO-021 v1.6 §6b).
// POST /api/cms/admin/ai-tutor-config -- creates one new, permanent
//      configuration-version record.
// -----------------------------------------------------------------------
// `request -> requireUser -> requireCmsAdmin -> validate -> repository`,
// mirroring apps/web/app/api/cms/admin/display-names/[productId]/route.ts's
// exact shape. ADMINISTRATIVE RECORDS ONLY (§6b.2): this route never
// labels any record as current or active, never selects one for
// runtime use, and has no "get current configuration" endpoint --
// there is deliberately no such thing to implement.
//
// `createdBy` is always the authenticated admin's own server-resolved
// `userId` -- never read from the request body (same principle as
// `cms_admins.created_by`/`plan_display_names.updated_by`). The
// request body is validated against the exact CMS-PO-021 §6b.3 rules
// (validateCreateAiTutorConfigVersionBody) before it ever reaches the
// repository; the repository's own input type cannot even represent an
// unapproved value or a non-null unresolved field (see
// aiTutorConfigRepository.ts's header comment).
// -----------------------------------------------------------------------

export const dynamic = 'force-dynamic';

const ERROR_MESSAGE_BY_KIND: Record<AiTutorConfigVersionValidationErrorKind, string> = {
  MISSING_FIELD: 'is required',
  UNKNOWN_FIELD: 'is not a recognized field',
  INVALID_TYPE: 'has an invalid type',
  UNAPPROVED_VALUE: 'does not match the currently approved value',
  INVALID_NULL_USAGE: 'must be null until a future, separately approved decision resolves it',
};

export async function GET(request: NextRequest) {
  try {
    const { identity, cmsAdmins, aiTutorConfigVersions } = commerceRepositories();
    const userId = await requireUser(identity, readSessionToken(request));
    await requireCmsAdmin({ cmsAdmins }, userId);

    const url = new URL(request.url);
    const limitParam = url.searchParams.get('limit');
    const limit = limitParam ? Number(limitParam) : undefined;
    if (limitParam !== null && (!Number.isFinite(limit) || limit! <= 0)) {
      return NextResponse.json(
        { error: 'limit must be a positive number', code: 'VALIDATION_ERROR', field: 'limit' },
        { status: 400 },
      );
    }

    const beforeCreatedAt = url.searchParams.get('beforeCreatedAt');
    const beforeId = url.searchParams.get('beforeId');
    const before =
      beforeCreatedAt && beforeId ? { createdAt: new Date(beforeCreatedAt), id: beforeId } : undefined;

    const records = await aiTutorConfigVersions.list({ ...(limit !== undefined ? { limit } : {}), ...(before ? { before } : {}) });
    return NextResponse.json({ records }, { status: 200 });
  } catch (err) {
    if (err instanceof UnauthenticatedError) {
      return NextResponse.json({ error: 'Unauthenticated', code: err.reason }, { status: 401 });
    }
    if (err instanceof NotCmsAdminError) {
      return NextResponse.json({ error: 'Forbidden', code: 'NOT_CMS_ADMIN' }, { status: 403 });
    }
    console.error('Unhandled error in GET /api/cms/admin/ai-tutor-config:', err);
    return NextResponse.json({ error: 'Internal error', code: 'UNKNOWN_ERROR' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const { identity, cmsAdmins, aiTutorConfigVersions } = commerceRepositories();
    const userId = await requireUser(identity, readSessionToken(request));
    await requireCmsAdmin({ cmsAdmins }, userId);

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Request body must be valid JSON', code: 'VALIDATION_ERROR' }, { status: 400 });
    }

    const result = validateCreateAiTutorConfigVersionBody(body);
    if (result.kind === 'INVALID') {
      const first = result.errors[0]!;
      return NextResponse.json(
        {
          error: `${first.field} ${ERROR_MESSAGE_BY_KIND[first.kind]}`,
          code: 'VALIDATION_ERROR',
          field: first.field,
          reason: first.kind,
          errors: result.errors,
        },
        { status: 400 },
      );
    }

    const record = await aiTutorConfigVersions.create({ ...result.value, createdBy: userId });
    return NextResponse.json({ record }, { status: 201 });
  } catch (err) {
    if (err instanceof UnauthenticatedError) {
      return NextResponse.json({ error: 'Unauthenticated', code: err.reason }, { status: 401 });
    }
    if (err instanceof NotCmsAdminError) {
      return NextResponse.json({ error: 'Forbidden', code: 'NOT_CMS_ADMIN' }, { status: 403 });
    }
    console.error('Unhandled error in POST /api/cms/admin/ai-tutor-config:', err);
    return NextResponse.json({ error: 'Internal error', code: 'UNKNOWN_ERROR' }, { status: 500 });
  }
}
