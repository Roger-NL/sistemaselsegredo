import "server-only";
import { prepareOperationalNotifications } from "@/server/notifications/outbox";
import { scheduleOperationalNotifications } from "@/server/notifications/background";
import type { RequestPrincipal } from "@/server/auth/principal";
import { RequestAuthError } from "@/server/auth/request-auth";
import { getAdminDb } from "@/server/firebase";
import { assertOnlyKeys, RequestPayloadError } from "@/server/http/request";
import { consumeRateLimit } from "@/server/http/rate-limit";
import { isTestOwnerUid } from "@/server/superuser/policy";
import { accountStatus } from "@/server/workspace/validation";
import { decodeFirstDayProgress, encodeFirstDayProgress, resetFirstDayProgress } from "@/features/first-day/first-day-progress";
import type { FirstDayAccountReading } from "@/features/first-day/first-day-account";
import { trackFirstDayReading } from "./reading-analytics";

export const firstDayReadings = () => getAdminDb().collection("first_day_readings");

function reading(uid: string, data: Record<string, unknown> = {}): FirstDayAccountReading {
  return {
    uid, revision: typeof data.revision === "number" ? data.revision : 0,
    snapshot: typeof data.snapshot === "string" ? data.snapshot : null,
    ...(typeof data.resetRevision === "number" && { resetRevision: data.resetRevision }),
  };
}

export async function getFirstDayAccountReading(uid: string): Promise<FirstDayAccountReading> {
  const [stored, owner] = await Promise.all([firstDayReadings().doc(uid).get(),
    isTestOwnerUid(uid) ? getAdminDb().collection("learning_states").doc(uid).get() : undefined]);
  return { ...reading(uid, stored.data()), ...(owner?.data()?.testMode === true && { testMode: true }) };
}

export async function saveFirstDayAccountReading(principal: RequestPrincipal, input: Record<string, unknown>) {
  assertOnlyKeys(input, ["snapshot", "revision", "importGuest", "resetAll"]);
  const resetAll = input.resetAll === true;
  if ((input.resetAll !== undefined && (!resetAll || input.importGuest)) ||
    (input.importGuest !== undefined && input.importGuest !== true) || !Number.isSafeInteger(input.revision) || Number(input.revision) < 0 ||
    typeof input.snapshot !== "string" || Buffer.byteLength(input.snapshot) > 32_768)
    throw new RequestPayloadError("Progresso de First Day inválido.");
  let parsed;
  try { parsed = JSON.parse(input.snapshot); } catch { throw new RequestPayloadError("Progresso de First Day inválido."); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || !("pageId" in parsed) || (!parsed.counts || typeof parsed.counts !== "object" || Array.isArray(parsed.counts)))
    throw new RequestPayloadError("Progresso de First Day inválido.");
  const decoded = decodeFirstDayProgress(input.snapshot);
  const progress = resetAll ? resetFirstDayProgress(decoded, "all") : decoded;
  const snapshot = encodeFirstDayProgress(progress);
  await consumeRateLimit({ namespace: "first-day-reading", identifier: principal.uid, limit: 120, windowMs: 60_000 });
  const ref = firstDayReadings().doc(principal.uid);
  const user = getAdminDb().collection("users").doc(principal.uid);
  const result = await getAdminDb().runTransaction(async tx => {
    const [stored, profile, owner, booking] = await Promise.all([tx.get(ref), tx.get(user),
      isTestOwnerUid(principal.uid) ? tx.get(getAdminDb().collection("learning_states").doc(principal.uid)) : undefined,
      input.importGuest === true ? tx.get(getAdminDb().collection("demo_live_classes").doc(principal.uid)) : undefined]);
    if (!profile.exists || !["active", "pending"].includes(accountStatus(profile.data()?.accountStatus)))
      throw new RequestAuthError("Seu acesso ao estudo está indisponível.", 403);
    if (owner?.data()?.testMode === true)
      throw new RequestPayloadError("A leitura de teste fica apenas nesta sessão.", 409);
    const current = reading(principal.uid, stored.data());
    if (snapshot === current.snapshot && (!resetAll || current.resetRevision === Number(input.revision) + 1))
      return { reading: current, notifications: [] };
    if (input.importGuest === true && (current.revision > 0 || current.snapshot || booking?.exists)) {
      throw new RequestPayloadError("Esta conta já tem leitura ou agendamento. Seu percurso foi preservado.", 409);
    }
    if (input.revision !== current.revision) throw new RequestPayloadError("O First Day mudou em outra sessão. Recarregue a leitura.", 409);
    const revision = current.revision + 1;
    const next = { ...current, revision, snapshot, ...(resetAll && { resetRevision: revision }) };
    const at = new Date().toISOString();
    const { metrics, activityChanged, justStarted, justFinished } = trackFirstDayReading(stored.data() ?? {}, decodeFirstDayProgress(current.snapshot), progress, at, input.importGuest === true);
    const enqueue = await prepareOperationalNotifications(tx, justFinished ? [{
      kind: "study_completed", entityId: "first-day", userId: principal.uid, userName: String(profile.data()?.name || "Aluno"),
      userEmail: principal.email || "", occurredAt: at,
    }] : []);
    tx.set(ref, { ...next, ...(activityChanged && { updatedAt: at }), ...(metrics && { metrics }) }, { merge: true });
    if (justStarted || justFinished) {
      tx.create(user.collection("student_activity").doc(), { kind: "learning", title: justFinished ? "First Day concluído" : "First Day iniciado", at });
    }
    return { reading: next, notifications: enqueue() };
  });
  scheduleOperationalNotifications(result.notifications);
  return result.reading;
}
