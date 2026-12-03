import "server-only";
import { firstDayReadings } from "@/server/first-day/reading";
import { storedFirstDayStudy } from "@/features/first-day/first-day-account";
import { createHash } from "node:crypto";
import { getAdminDb } from "@/server/firebase";
import type { RequestPrincipal } from "@/server/auth/principal";
import { RequestAuthError } from "@/server/auth/request-auth";
import { assertOnlyKeys, RequestPayloadError } from "@/server/http/request";
import { consumeRateLimit } from "@/server/http/rate-limit";
import { accountStatus, priorLiveClassCredit } from "@/server/workspace/validation";
import { monthKey, offsetMonth } from "@/features/live-class/calendar";
import { LIVE_CLASS_REQUEST_ACTIVITY, liveClassRequestTime, type AdminLiveClassAvailability, type LiveClassAvailability, type LiveClassBooking } from "@/contracts/live-class";
import { assertTeacherCalendarAvailable, availableClassSlots, teacherCalendarConfigured } from "./availability";
import { writeOperationalNotifications } from "@/server/notifications/outbox";
import { scheduleOperationalNotifications } from "@/server/notifications/background";
import { overlapsBooking, readTeacherReservations, reserveTeacherInterval } from "@/server/scheduling/teacher-schedule";

// Separate from legacy paid sessions: no Premium entitlement or purchase waiting period.
const bookings = () => getAdminDb().collection("demo_live_classes");
const locks = () => getAdminDb().collection("demo_live_class_slots");
const learning = (uid: string) => getAdminDb().collection("learning_states").doc(uid);
const profile = (uid: string) => getAdminDb().collection("users").doc(uid);
const studentRequestTitle = "Aula gratuita solicitada; aguardando confirmação do professor";
export const liveClassTimezone = () => process.env.LIVE_CLASS_TIMEZONE || process.env.GOOGLE_CALENDAR_TIMEZONE || "Europe/Lisbon";
const lockId = (start: string) => createHash("sha256").update(start).digest("hex");
function active(exists: boolean, data: Record<string, unknown> = {}) {
  if (!exists || !["active", "pending"].includes(accountStatus(data.accountStatus))) throw new RequestAuthError("Seu acesso à aula está indisponível. Fale com o professor.", 403);
}
function checkedMonth(value: string | null, timezone: string, now = new Date()) {
  const current = monthKey(now, timezone), month = value || current;
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month < current || month > offsetMonth(current, 2)) throw new RequestPayloadError("Escolha um mês entre o atual e os próximos dois meses.");
  return month;
}

async function unreservedSlots(month: string, timezone: string, now: Date) {
  const slots = await availableClassSlots(month, timezone, now);
  if (!slots.length) return slots;
  const [reserved, held] = await Promise.all([
    readTeacherReservations(slots[0].start),
    locks().where("month", "==", month).get(),
  ]);
  const taken = new Set(held.docs.map(doc => doc.data().start));
  return slots.filter(slot => !taken.has(slot.start) && !reserved.some(other => overlapsBooking(slot, other)));
}

export async function getAdminLiveClassAvailability(requestedMonth: string | null): Promise<AdminLiveClassAvailability> {
  const now = new Date();
  const timezone = liveClassTimezone();
  const month = checkedMonth(requestedMonth, timezone, now);
  return { month, currentMonth: monthKey(now, timezone), timezone, slots: await unreservedSlots(month, timezone, now) };
}

export async function getLiveClass(principal: RequestPrincipal, requestedMonth: string | null): Promise<LiveClassAvailability> {
  const timezone = liveClassTimezone(), now = new Date(), month = checkedMonth(requestedMonth, timezone, now);
  const [user, saved, reading, existing] = await Promise.all([
    profile(principal.uid).get(), learning(principal.uid).get(), firstDayReadings().doc(principal.uid).get(), bookings().doc(principal.uid).get(),
  ]);
  const { completed, total, finished } = storedFirstDayStudy(reading.data()?.snapshot);
  const eligible = saved.data()?.testMode !== true && user.exists && ["active", "pending"].includes(accountStatus(user.data()?.accountStatus))
    && (finished || priorLiveClassCredit(saved.data()));
  const booking = existing.exists ? existing.data() as LiveClassBooking : null;
  const slots = eligible && (!booking || booking.status === "cancelled") ? await unreservedSlots(month, timezone, now) : [];
  return { userId: principal.uid, eligible, completed, total, month, timezone, slots, booking };
}
export async function bookLiveClass(principal: RequestPrincipal, body: Record<string, unknown>) {
  assertOnlyKeys(body, ["start"]);
  if (typeof body.start !== "string" || body.start.length > 40 || !Number.isFinite(Date.parse(body.start))) throw new RequestPayloadError("Escolha um horário válido.");
  await consumeRateLimit({ namespace: "free-class-booking", identifier: principal.uid, limit: 20, windowMs: 600_000 });
  const timezone = liveClassTimezone(), now = new Date();
  const month = checkedMonth(monthKey(new Date(body.start), timezone), timezone, now);
  const start = body.start;
  // Do not hold Firestore locks while waiting for the calendar. A retry of an
  // existing booking must still return its receipt even during an outage.
  const availability = await availableClassSlots(month, timezone, now, start)
    .then(slots => ({ slot: slots[0], error: null }), (failure: unknown) => ({ slot: undefined, error: failure }));
  const ref = bookings().doc(principal.uid), lock = locks().doc(lockId(start));
  const result = await getAdminDb().runTransaction(async tx => {
    const [user, saved, reading, previous, held] = await Promise.all([
      tx.get(profile(principal.uid)), tx.get(learning(principal.uid)), tx.get(firstDayReadings().doc(principal.uid)), tx.get(ref), tx.get(lock),
    ]);
    active(user.exists, user.data());
    const current = previous.exists ? previous.data() as LiveClassBooking : null;
    if (current && current.status !== "cancelled") {
      if (current.start === start && ["pending", "confirmed"].includes(current.status)) return { booking: current, notificationIds: [] };
      throw new RequestPayloadError("Você já tem uma aula gratuita registrada. Confira seu agendamento.", 409);
    }
    if (saved.data()?.testMode === true) throw new RequestAuthError("O modo de teste não permite solicitar uma aula.", 403);
    if (!storedFirstDayStudy(reading.data()?.snapshot).finished && !priorLiveClassCredit(saved.data())) {
      throw new RequestAuthError("Conclua First Day para agendar sua aula gratuita.", 403);
    }
    if (availability.error) throw availability.error;
    const slot = availability.slot;
    if (!slot || Date.parse(slot.start) <= Date.now()) throw new RequestPayloadError("Esse horário não está mais disponível. Escolha outro.", 409);
    if (held.exists || !(await reserveTeacherInterval(tx, slot))) throw new RequestPayloadError("Esse horário acabou de ser reservado. Escolha outro.", 409);
    const at = now.toISOString(), data = user.data()!;
    const booking: LiveClassBooking = { id: principal.uid, userId: principal.uid, studentName: String(data.name || principal.email || "Aluno"), studentEmail: principal.email || "", start: slot.start, end: slot.end, timezone, status: "pending", revision: (current?.revision || 0) + 1, createdAt: current?.createdAt || at, requestedAt: at, updatedAt: at, reason: "", meetingUrl: "" };
    tx.set(lock, { userId: principal.uid, start: slot.start, end: slot.end, month });
    tx.set(ref, booking);
    tx.create(profile(principal.uid).collection("student_activity").doc(), { kind: "scheduling", title: studentRequestTitle, at });
    tx.create(getAdminDb().collection("management_activity").doc(), { userId: principal.uid, name: booking.studentName, actorId: principal.uid, actorName: booking.studentName, description: LIVE_CLASS_REQUEST_ACTIVITY, at });
    const notificationIds = writeOperationalNotifications(tx, [{ kind: "live_class_requested", userId: principal.uid, userName: booking.studentName, userEmail: booking.studentEmail, occurredAt: at, entityId: String(booking.revision), details: `Horário solicitado: ${booking.start} a ${booking.end} (${booking.timezone}). Aguarda sua confirmação na ADM.` }]);
    return { booking, notificationIds };
  });
  scheduleOperationalNotifications(result.notificationIds);
  return { booking: result.booking };
}
export async function listLiveClasses() {
  const snapshot = await bookings().get();
  return { bookings: snapshot.docs.map(doc => doc.data() as LiveClassBooking).sort((a, b) => a.start.localeCompare(b.start)), timezone: liveClassTimezone() };
}

export async function getAdminLiveClassRequestTime(id: string, revision: number) {
  if (!id || !/^[^/]{1,128}$/.test(id) || !Number.isSafeInteger(revision) || revision < 1)
    throw new RequestPayloadError("Agendamento inválido.");
  const stored = await bookings().doc(id).get();
  if (!stored.exists) throw new RequestPayloadError("Agendamento não encontrado.", 404);
  const booking = stored.data() as LiveClassBooking;
  if (booking.revision !== revision) throw new RequestPayloadError("O agendamento mudou. Atualize a agenda antes de continuar.", 409);
  const known = liveClassRequestTime(booking);
  if (known) return { requestedAt: known };

  const requests = await profile(booking.userId).collection("student_activity").where("title", "==", studentRequestTitle).get();
  const dates = requests.docs.map(doc => doc.data().at).filter((value): value is string => typeof value === "string");
  return { requestedAt: liveClassRequestTime(booking, dates) };
}

export async function decideLiveClass(principal: RequestPrincipal, body: Record<string, unknown>) {
  assertOnlyKeys(body, ["id", "revision", "decision", "reason", "meetingUrl"]);
  if (typeof body.id !== "string" || !/^[^/]{1,128}$/.test(body.id) || !Number.isSafeInteger(body.revision) || !["confirm", "cancel", "complete"].includes(String(body.decision))) throw new RequestPayloadError("Agendamento ou decisão inválidos.");
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  const meetingUrl = typeof body.meetingUrl === "string" ? body.meetingUrl.trim() : "";
  if (reason.length > 1000 || meetingUrl.length > 1000) throw new RequestPayloadError("O texto informado é muito longo.");
  if (body.decision === "cancel" && !reason) throw new RequestPayloadError("Informe o motivo para o aluno escolher outro horário.");
  if (meetingUrl) { try { if (new URL(meetingUrl).protocol !== "https:") throw new Error(); } catch { throw new RequestPayloadError("Informe um link de aula que comece com https://."); } }
  await consumeRateLimit({ namespace: "free-class-decisions", identifier: principal.uid, limit: 60, windowMs: 600_000 });
  const ref = bookings().doc(body.id);
  if (body.decision === "confirm" && teacherCalendarConfigured()) {
    // Recheck Google before taking Firestore locks. The transaction verifies the same revision again.
    const pending = (await ref.get()).data() as LiveClassBooking | undefined;
    if (pending?.status === "pending" && pending.revision === body.revision && Date.parse(pending.start) > Date.now()) {
      await assertTeacherCalendarAvailable(pending.start, pending.end);
    }
  }
  return getAdminDb().runTransaction(async tx => {
    const stored = await tx.get(ref);
    if (!stored.exists) throw new RequestPayloadError("Agendamento não encontrado.", 404);
    const current = stored.data() as LiveClassBooking;
    if (current.revision !== body.revision) throw new RequestPayloadError("O agendamento mudou. Atualize a agenda antes de continuar.", 409);
    const lock = locks().doc(lockId(current.start));
    const [held, user] = await Promise.all([tx.get(lock), tx.get(profile(current.userId))]);
    if (body.decision === "confirm") active(user.exists, user.data());
    if (!held.exists || held.data()?.userId !== current.userId || !["pending", "confirmed"].includes(current.status)) throw new RequestPayloadError("Esse agendamento não pode mais ser alterado. Atualize a agenda.", 409);
    if (body.decision === "complete" && (current.status !== "confirmed" || new Date(current.end) > new Date())) throw new RequestPayloadError("Marque como realizada após o horário da aula confirmada.", 409);
    if (body.decision === "confirm" && new Date(current.start) <= new Date()) throw new RequestPayloadError("Esse horário já passou. Cancele o pedido para liberar uma nova escolha.", 409);
    if (body.decision === "confirm" && current.status === "pending" &&
      !(await reserveTeacherInterval(tx, current, { type: "free", id: ref.id }))) {
      throw new RequestPayloadError("O professor já tem uma aula nesse horário. Cancele o pedido para liberar uma nova escolha.", 409);
    }
    const at = new Date().toISOString(), status = body.decision === "confirm" ? "confirmed" : body.decision === "cancel" ? "cancelled" : "completed";
    const requestedAt = liveClassRequestTime(current);
    const booking: LiveClassBooking = { ...current, ...(requestedAt && { requestedAt }), revision: current.revision + 1, status, reason: status === "cancelled" ? reason : "", meetingUrl: status === "confirmed" ? meetingUrl : current.meetingUrl, updatedAt: at };
    tx.set(ref, booking);
    if (status === "cancelled") tx.delete(lock);
    const title = status === "confirmed" ? "Sua aula gratuita foi confirmada" : status === "cancelled" ? `Agendamento cancelado: ${reason}` : "Aula gratuita realizada";
    tx.create(profile(current.userId).collection("student_activity").doc(), { kind: "scheduling", title, at });
    tx.create(getAdminDb().collection("management_activity").doc(), { userId: current.userId, name: current.studentName, actorId: principal.uid, actorName: principal.email || "Manager", description: title, at });
    return { booking };
  });
}
