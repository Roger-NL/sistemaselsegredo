import { NextResponse } from 'next/server';
import { requireAdminPrincipal } from "@/server/auth/route-guards";
import { RequestAuthError } from "@/server/auth/request-auth";
import { updateSchedulingStatusByAdmin } from '@/server/scheduling/service';
import { RateLimitError, consumeRateLimit, rateLimitErrorResponse } from '@/server/http/rate-limit';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const principal = await requireAdminPrincipal(req);

    const body = await req.json();
    const { sessionId, decision, reason } = body as {
      sessionId?: string;
      decision?: 'confirm' | 'pending' | 'reject';
      reason?: string;
    };

    if (
      typeof sessionId !== 'string' ||
      sessionId.length > 256 ||
      !decision ||
      !['confirm', 'pending', 'reject'].includes(decision) ||
      (reason !== undefined && (typeof reason !== 'string' || reason.length > 2_000))
    ) {
      return NextResponse.json({ error: 'Missing decision payload.' }, { status: 400 });
    }

    await consumeRateLimit({
      namespace: 'admin-scheduling-decision',
      identifier: principal.uid,
      limit: 30,
      windowMs: 10 * 60 * 1000,
    });

    await updateSchedulingStatusByAdmin({ sessionId, decision, reason });
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof RequestAuthError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof RateLimitError) return rateLimitErrorResponse(error);
    const message = error instanceof Error ? error.message : 'Failed to update scheduling status.';
    if (message === 'SLOT_NO_LONGER_AVAILABLE') return NextResponse.json({ error: message }, { status: 409 });
    const code = /^[A-Z0-9_]+$/.test(message) ? message : 'UNEXPECTED_ERROR';
    console.error(JSON.stringify({ level: 'error', event: 'admin_scheduling_decision_failed', code }));
    return NextResponse.json({
      error: code === 'UNEXPECTED_ERROR' ? 'Failed to update scheduling status.' : code,
    }, { status: 500 });
  }
}
