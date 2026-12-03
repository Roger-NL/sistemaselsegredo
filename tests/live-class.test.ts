import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RequestPrincipal } from "@/server/auth/principal";
import { savedFirstDay } from "./helpers/first-day-study";
import { accountLesson } from "./helpers/lesson-snapshot";
import { monthSlots } from "@/features/live-class/calendar";

type Data = Record<string, unknown>;
const memory = vi.hoisted(() => {
  const docs = new Map<string, Data>(); let seq = 0;
  const snapshot = (path: string) => ({ exists: docs.has(path), id: path.split("/").at(-1), data: () => docs.get(path) });
  const ref = (path: string) => ({ path, id: path.split("/").at(-1), get: async () => snapshot(path), collection: (name: string) => collection(`${path}/${name}`) });
  const collection = (path: string, filter?: { key: string; op: string; value: unknown }) => ({
    doc: (id?: string) => ref(`${path}/${id || `auto-${++seq}`}`),
    where: (key: string, op: string, value: unknown) => collection(path, { key, op, value }),
    get: async () => ({ docs: [...docs.keys()].filter(key => {
      if (!key.startsWith(`${path}/`) || key.slice(path.length + 1).includes("/")) return false;
      if (!filter) return true;
      const actual = docs.get(key)?.[filter.key];
      return filter.op === ">" ? typeof actual === "string" && typeof filter.value === "string" && actual > filter.value : actual === filter.value;
    }).map(snapshot) }),
  });
  return { docs, db: { collection, runTransaction: async <T>(fn: (tx: unknown) => Promise<T>) => {
    const writes: (() => void)[] = [];
    const tx = {
      get: (target: { get: () => Promise<unknown> }) => target.get(),
      set: (r: { path: string }, data: Data, options?: { merge?: boolean }) => writes.push(() => docs.set(r.path, { ...(options?.merge && docs.get(r.path)), ...structuredClone(data) })),
      create: (r: { path: string }, data: Data) => writes.push(() => docs.set(r.path, structuredClone(data))),
      delete: (r: { path: string }) => writes.push(() => docs.delete(r.path)),
    };
    const result = await fn(tx); writes.forEach(write => write()); return result;
  } } };
});
const googleBusy = vi.hoisted(() => vi.fn());
const premiumSlots = vi.hoisted(() => vi.fn());
const requestPrincipal = vi.hoisted(() => vi.fn());
vi.mock("@/server/integrations/google-calendar", () => ({
  getTeacherBusyTimes: googleBusy,
  getAvailableSchedulingSlots: premiumSlots,
  getSchedulingTimezone: () => "Europe/Lisbon",
  getSchedulingTutorEmail: () => "teacher@example.com",
  isGoogleCalendarConfigured: () => true,
  createCalendarEventForBooking: vi.fn(),
}));
vi.mock("@/server/firebase", () => ({ getAdminDb: () => memory.db }));
vi.mock("@/server/auth/principal", () => ({ getRequestPrincipal: requestPrincipal }));
vi.mock("@/server/http/rate-limit", () => ({ consumeRateLimit: vi.fn(async () => undefined) }));
import { bookLiveClass, decideLiveClass, getAdminLiveClassAvailability, getLiveClass, listLiveClasses } from "@/server/live-class/service";
import { getSchedulingAvailability, requestLiveSessionBooking } from "@/server/scheduling/service";
import { GET as listAdminClasses, POST as updateAdminClass } from "@/app/api/admin/live-classes/route";
const student: RequestPrincipal = { uid: "student", email: "student@example.com", role: "student", source: "session_cookie", subscriptionStatus: "free" };
const manager: RequestPrincipal = { ...student, uid: "manager", role: "admin" };
function complete(count = 36, uid = student.uid) {
  if (count === 0) memory.docs.delete(`first_day_readings/${uid}`);
  else memory.docs.set(`first_day_readings/${uid}`, { snapshot: savedFirstDay(count - 31), revision: 1 });
}
const now = new Date("2026-10-15T12:30:00Z");
const start = monthSlots("2026-10", "Europe/Lisbon", now)[0].start;
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(now); vi.stubEnv("LIVE_CLASS_TIMEZONE", "Europe/Lisbon"); requestPrincipal.mockReset().mockResolvedValue(null); memory.docs.clear(); memory.docs.set("users/student", { name: "Student", accountStatus: "active" }); });

afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe("free lesson entitlement and real booking lifecycle", () => {
  it("rechecks the teacher's external availability before confirming a pending request", async () => {
    vi.stubEnv("GOOGLE_CALENDAR_ID", "teacher-test");
    complete();
    googleBusy.mockResolvedValueOnce([]);
    const { booking } = await bookLiveClass(student, { start });
    const confirmation = { id: booking.id, revision: booking.revision, decision: "confirm" };

    googleBusy.mockResolvedValueOnce([{ from: Date.parse(booking.start) + 60_000, until: Date.parse(booking.end) }]);
    await expect(decideLiveClass(manager, confirmation)).rejects.toMatchObject({ status: 409 });
    expect(memory.docs.get("demo_live_classes/student")).toMatchObject({ status: "pending", revision: 1 });

    googleBusy.mockRejectedValueOnce(new Error("provider offline"));
    await expect(decideLiveClass(manager, confirmation)).rejects.toMatchObject({ status: 503 });
    expect(memory.docs.get("demo_live_classes/student")).toMatchObject({ status: "pending", revision: 1 });

    googleBusy.mockResolvedValueOnce([]);
    expect(await decideLiveClass(manager, confirmation)).toMatchObject({ booking: { status: "confirmed", revision: 2 } });
  });

  it("never counts the retired curriculum or stored aggregate percentages", async () => {
    memory.docs.set("learning_states/student", { demoPercent: 100, studyCompleted: 49, studyTotal: 49,
      demoSnapshot: '{"percent":100}', studySnapshot: '{"version":1,"completed":["old-step"]}' });
    expect(await getLiveClass(student, null)).toMatchObject({ eligible: false, completed: 0, total: 36, slots: [] });
    await expect(bookLiveClass(student, { start })).rejects.toMatchObject({ status: 403 });
  });

  it("preserves an earned account benefit without displaying the retired lesson as First Day", async () => {
    memory.docs.set("learning_states/student", { lessonSnapshot: accountLesson() });
    expect(await getLiveClass(student, null)).toMatchObject({ eligible: true, completed: 0, total: 36 });
    memory.docs.set("learning_states/student", { lessonSnapshot: accountLesson(), priorLiveClassCredit: false });
    expect(await getLiveClass(student, null)).toMatchObject({ eligible: false, completed: 0 });
  });

  it("does not unlock from visiting the last page or a completion flag alone", async () => {
    memory.docs.set("first_day_readings/student", { snapshot: JSON.stringify({ pageId: "see-you-tomorrow-v2-challenge", counts: {}, demoCompleted: true }) });
    expect((await getLiveClass(student, null)).eligible).toBe(false);
    await expect(bookLiveClass(student, { start })).rejects.toMatchObject({ status: 403 });
  });

  it("blocks both the agenda and direct booking at 35/36, regardless of a forged percentage", async () => {
    complete(35); memory.docs.set("learning_states/student", { ...memory.docs.get("learning_states/student"), studyCompleted: 24, demoPercent: 100 });
    expect(await getLiveClass(student, null)).toMatchObject({ eligible: false, completed: 35, total: 36, slots: [] });
    await expect(bookLiveClass(student, { start })).rejects.toMatchObject({ status: 403 });
    expect((await listLiveClasses()).bookings).toEqual([]);
  });
  it("never unlocks real booking from synthetic completion and preserves an existing booking", async () => {
    memory.docs.set("learning_states/student",{lessonSnapshot:accountLesson(),testMode:true});
    complete();
    expect((await getLiveClass(student,null)).eligible).toBe(false);
    await expect(bookLiveClass(student,{start})).rejects.toMatchObject({status:403});
    const existing={id:student.uid,userId:student.uid,status:"confirmed",start}; memory.docs.set("demo_live_classes/student",existing);
    expect(await getLiveClass(student,null)).toMatchObject({eligible:false,slots:[],booking:existing});
    expect((await bookLiveClass(student,{start})).booking).toEqual(existing);
    expect(memory.docs.get("demo_live_classes/student")).toEqual(existing);
  });
  it("unlocks for a free account only after all 36 pages and the final challenge, including supported practices", async () => {
    complete(); const result = await getLiveClass(student, null);
    expect(result.eligible).toBe(true); expect(result.slots.length).toBeGreaterThan(24);
    expect(new Set(result.slots.map(s => s.day))).toContain("2026-10-18");
  });
  it("allows a signed-in pending account with all saved practices to request its free lesson without prior approval", async () => {
    complete(); memory.docs.set("users/student", { accountStatus: "pending" });
    expect((await getLiveClass(student, null)).eligible).toBe(true);
    expect((await bookLiveClass(student, { start })).booking).toMatchObject({ userId: student.uid, status: "pending" });
    await decideLiveClass(manager, { id: student.uid, revision: 1, decision: "confirm" });
    expect((await getLiveClass(student, null)).booking?.status).toBe("confirmed");
  });
  it("keeps suspended and rejected accounts locked even with completed study", async () => {
    complete();
    for (const status of ["suspended", "rejected"]) {
      memory.docs.set("users/student", { accountStatus: status });
      expect((await getLiveClass(student, null)).eligible).toBe(false);
      await expect(bookLiveClass(student, { start })).rejects.toMatchObject({ status: 403 });
    }
  });
  it("persists one booking, makes retries idempotent, and shows the same request to ADM", async () => {
    complete(); const first = await bookLiveClass(student, { start });
    expect(await bookLiveClass(student, { start })).toEqual(first);
    expect((await getLiveClass(student, null)).booking).toEqual(first.booking);
    expect((await listLiveClasses()).bookings).toEqual([first.booking]);
    expect(memory.docs.size).toBe(8); // profile, study, booking, two locks, two activities and the durable notification
    expect([...memory.docs.entries()].filter(([path]) => path.startsWith("operational_notifications/"))).toHaveLength(1);
    await expect(bookLiveClass(student, { start: monthSlots("2026-10", "Europe/Lisbon", now)[1].start })).rejects.toMatchObject({ status: 409 });
  });
  it("prevents another student from reserving a taken slot and hides it from availability", async () => {
    complete(); await bookLiveClass(student, { start });
    memory.docs.set("users/other", { accountStatus: "active" }); complete(36, "other");
    const other = { ...student, uid: "other" };
    expect((await getLiveClass(other, null)).slots.some(slot => slot.start === start)).toBe(false);
    await expect(bookLiveClass(other, { start })).rejects.toMatchObject({ status: 409 });
  });
  it("blocks partial overlaps with an existing Premium booking and releases them on cancellation", async () => {
    complete();
    const daySlot = monthSlots("2026-10", "Europe/Lisbon", now)[0];
    const partial = { start: new Date(Date.parse(daySlot.start) - 30 * 60_000).toISOString(), end: new Date(Date.parse(daySlot.start) + 10 * 60_000).toISOString() };
    memory.docs.set("live_sessions/legacy_p2", { status: "pending_confirmation", requestedSlotStart: partial.start, requestedSlotEnd: partial.end });
    expect((await getAdminLiveClassAvailability(null)).slots).not.toContainEqual(daySlot);
    await expect(bookLiveClass(student, { start })).rejects.toMatchObject({ status: 409 });
    memory.docs.set("live_sessions/legacy_p2", { status: "cancelled", requestedSlotStart: partial.start, requestedSlotEnd: partial.end });
    expect((await bookLiveClass(student, { start })).booking.status).toBe("pending");
  });
  it("blocks Premium overlaps with a free booking and permits adjacent intervals", async () => {
    complete();
    const { booking } = await bookLiveClass(student, { start });
    const userId = "legacy";
    memory.docs.set(`users/${userId}`, { subscriptionStatus: "premium" });
    memory.docs.set(`live_sessions/${userId}_p2`, { userId, status: "ready_to_schedule", earliestScheduleAt: now.toISOString() });
    const partial = { start: new Date(Date.parse(booking.end) - 10 * 60_000).toISOString(), end: new Date(Date.parse(booking.end) + 30 * 60_000).toISOString() };
    const adjacent = { start: booking.end, end: partial.end };
    premiumSlots.mockResolvedValue([partial, adjacent]);
    expect(await getSchedulingAvailability(userId)).toEqual([adjacent]);
    await expect(requestLiveSessionBooking({ userId, slotStart: partial.start, slotEnd: partial.end })).rejects.toThrow("SLOT_NO_LONGER_AVAILABLE");
    expect(await requestLiveSessionBooking({ userId, slotStart: adjacent.start, slotEnd: adjacent.end })).toMatchObject({ status: "pending_confirmation" });
  });
  it("reflects ADM confirmation and meeting access on the student panel; rejects stale decisions", async () => {
    complete(); const { booking } = await bookLiveClass(student, { start });
    await decideLiveClass(manager, { id: booking.id, revision: 1, decision: "confirm", meetingUrl: "https://meet.google.com/abc-defg-hij" });
    expect((await getLiveClass(student, null)).booking).toMatchObject({ status: "confirmed", revision: 2, meetingUrl: "https://meet.google.com/abc-defg-hij" });
    await expect(decideLiveClass(manager, { id: booking.id, revision: 1, decision: "cancel", reason: "Changed" })).rejects.toMatchObject({ status: 409 });
  });
  it("releases a cancelled slot and allows rescheduling without a second entitlement", async () => {
    complete();
    const first = await bookLiveClass(student, { start });
    vi.setSystemTime(new Date("2026-10-15T12:31:00Z"));
    await decideLiveClass(manager, { id: student.uid, revision: 1, decision: "cancel", reason: "Escolha outro dia" });
    expect((await getLiveClass(student, null)).booking).toMatchObject({ status: "cancelled", reason: "Escolha outro dia" });
    const rematchAt = "2026-10-15T12:33:00.000Z";
    vi.setSystemTime(new Date(rematchAt));
    const secondSlot = (await getLiveClass(student, null)).slots[1].start;
    const result = await bookLiveClass(student, { start: secondSlot });
    expect(result.booking).toMatchObject({ revision: 3, start: secondSlot, createdAt: first.booking.createdAt, requestedAt: rematchAt, updatedAt: rematchAt });
    vi.setSystemTime(new Date("2026-10-15T12:34:00Z"));
    const accepted = await decideLiveClass(manager, { id: student.uid, revision: 3, decision: "confirm" });
    expect(accepted.booking).toMatchObject({ revision: 4, requestedAt: rematchAt, updatedAt: "2026-10-15T12:34:00.000Z" });
    expect((await listLiveClasses()).bookings).toHaveLength(1);
  });
  it("rechecks progress after reset and never duplicates a completed lesson", async () => {
    complete(); await bookLiveClass(student, { start });
    await decideLiveClass(manager, { id: student.uid, revision: 1, decision: "confirm" });
    vi.setSystemTime(new Date("2026-10-16T12:00:00Z"));
    await decideLiveClass(manager, { id: student.uid, revision: 2, decision: "complete" });
    complete(0); expect((await getLiveClass(student, null)).booking?.status).toBe("completed");
    complete(); await expect(bookLiveClass(student, { start: monthSlots("2026-10", "Europe/Lisbon", new Date())[0].start })).rejects.toMatchObject({ status: 409 });
  });
  it("rejects unoffered dates, unsafe meeting links, early completion and invalid months", async () => {
    complete(); await expect(bookLiveClass(student, { start: "2026-10-18T12:15:00.000Z" })).rejects.toMatchObject({ status: 409 });
    await expect(getLiveClass(student, "2027-01")).rejects.toMatchObject({ status: 400 });
    await bookLiveClass(student, { start });
    await expect(decideLiveClass(manager, { id: student.uid, revision: 1, decision: "confirm", meetingUrl: "javascript:alert(1)" })).rejects.toMatchObject({ status: 400 });
    await expect(decideLiveClass(manager, { id: student.uid, revision: 1, decision: "complete" })).rejects.toMatchObject({ status: 409 });
  });
});

it("skips the nonexistent Lisbon hour and never duplicates slots on daylight-saving changes", () => {
  const spring = monthSlots("2027-03", "Europe/Lisbon", new Date("2027-03-01T00:00:00Z"));
  expect(spring.some(slot => slot.day === "2027-03-28" && slot.time === "01:00")).toBe(false);
  expect(new Set(spring.map(slot => slot.start)).size).toBe(spring.length);
});

it("rechecks a selected hour before booking and keeps its pending receipt during a calendar outage", async () => {
  complete();
  vi.stubEnv("GOOGLE_CALENDAR_ID", "teacher-test");
  googleBusy.mockResolvedValueOnce([]);
  const offered = (await getLiveClass(student, null)).slots[0];
  googleBusy.mockResolvedValueOnce([{ from: Date.parse(offered.start), until: Date.parse(offered.end) }]);
  await expect(bookLiveClass(student, { start: offered.start })).rejects.toMatchObject({ status: 409 });
  expect((await listLiveClasses()).bookings).toEqual([]);

  googleBusy.mockResolvedValueOnce([]);
  const original = await bookLiveClass(student, { start: offered.start });
  googleBusy.mockRejectedValueOnce(new Error("provider offline"));
  expect(await bookLiveClass(student, { start: offered.start })).toEqual(original);
  expect((await listLiveClasses()).bookings).toHaveLength(1);
});

const adminUrl = "https://example.com/api/admin/live-classes";

describe("admin live-class route", () => {
  it("recovers an older rescheduled request from the student's history through a revision-bound admin lookup", async () => {
    complete();
    await bookLiveClass(student, { start });
    vi.setSystemTime(new Date("2026-10-15T12:31:00Z"));
    await decideLiveClass(manager, { id: student.uid, revision: 1, decision: "cancel", reason: "Escolha outro dia" });
    const rematchAt = "2026-10-15T12:33:00.000Z";
    vi.setSystemTime(new Date(rematchAt));
    await bookLiveClass(student, { start });
    vi.setSystemTime(new Date("2026-10-15T12:34:00Z"));
    await decideLiveClass(manager, { id: student.uid, revision: 3, decision: "confirm" });
    const record = memory.docs.get("demo_live_classes/student")!;
    delete record.requestedAt;
    const request = new Request(`${adminUrl}?bookingId=student&revision=4`);
    expect((await listAdminClasses(request)).status).toBe(401);
    requestPrincipal.mockResolvedValue(student);
    expect((await listAdminClasses(request)).status).toBe(403);
    requestPrincipal.mockResolvedValue(manager);
    const found = await listAdminClasses(request);
    expect(found.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await found.json()).toEqual({ requestedAt: rematchAt });
    expect((await listAdminClasses(new Request(`${adminUrl}?bookingId=student&revision=3`))).status).toBe(409);
  });

  it("protects availability and returns only real open slots without changing bookings", async () => {
    const request = new Request(`${adminUrl}?month=2026-10`);
    expect((await listAdminClasses(request)).status).toBe(401);
    requestPrincipal.mockResolvedValue(student);
    expect((await listAdminClasses(request)).status).toBe(403);
    requestPrincipal.mockResolvedValue(manager);
    complete();
    await bookLiveClass(student, { start });
    const busy = monthSlots("2026-10", "Europe/Lisbon", now)[1];
    vi.stubEnv("GOOGLE_CALENDAR_ID", "teacher-test");
    googleBusy.mockResolvedValueOnce([{ from: Date.parse(busy.start), until: Date.parse(busy.end) }]);
    const numberOfDocuments = memory.docs.size;
    const response = await listAdminClasses(request);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    const { slots, ...calendar } = await response.json();
    expect(calendar).toEqual({ currentMonth: "2026-10", month: "2026-10", timezone: "Europe/Lisbon" });
    expect(slots.length).toBeGreaterThan(0);
    expect(slots.some((slot: { start: string }) => slot.start === start || slot.start === busy.start)).toBe(false);
    expect(memory.docs.size).toBe(numberOfDocuments);
    expect((await listAdminClasses(new Request(`${adminUrl}?month=2027-01`))).status).toBe(400);
  });

  it("persists confirmed and cancelled decisions, rejects stale or unauthorized writes, and releases the slot", async () => {
    complete();
    const { booking } = await bookLiveClass(student, { start });
    requestPrincipal.mockResolvedValue(manager);
    const decision = (revision: number, action: string, reason = "", uid = manager.uid) => new Request(adminUrl, {
      method: "POST",
      headers: { Origin: "https://example.com", "Content-Type": "application/json", "X-Workspace-Uid": uid },
      body: JSON.stringify({ id: booking.id, revision, decision: action, reason }),
    });
    expect((await updateAdminClass(decision(1, "confirm", "", student.uid))).status).toBe(409);
    const confirmed = await updateAdminClass(decision(1, "confirm"));
    expect(await confirmed.json()).toMatchObject({ booking: { status: "confirmed", revision: 2 } });
    expect((await updateAdminClass(decision(1, "cancel", "Outro dia"))).status).toBe(409);
    const cancelled = await updateAdminClass(decision(2, "cancel", "Outro dia"));
    expect(await cancelled.json()).toMatchObject({ booking: { status: "cancelled", reason: "Outro dia", revision: 3 } });
    expect((await getLiveClass(student, null)).booking?.status).toBe("cancelled");
    expect((await getLiveClass(student, null)).slots.some(slot => slot.start === start)).toBe(true);
    const history = [...memory.docs.entries()].filter(([path]) => path.startsWith("management_activity/"));
    expect(history.map(([, value]) => value.description)).toEqual([
      "Aluno solicitou a aula gratuita", "Sua aula gratuita foi confirmada", "Agendamento cancelado: Outro dia",
    ]);
  });
});
