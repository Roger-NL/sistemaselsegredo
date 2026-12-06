import { savedFirstDay } from "./helpers/first-day-study";
import { saveFirstDayAccountReading } from "@/server/first-day/reading";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RequestPrincipal } from "@/server/auth/principal";
import { accountLesson } from "./helpers/lesson-snapshot";
import { decodeLessonAccountSnapshot, encodeLessonAccountSnapshot } from "@/features/first-encounters/lesson-account-snapshot";

type Data = Record<string, unknown>;
const memory = vi.hoisted(() => {
  const docs = new Map<string, Data>();
  let sequence = 0, transactions = Promise.resolve();
  const snapshot = (path: string) => ({ id: path.split("/").at(-1)!, exists: docs.has(path), data: () => docs.get(path) });
  const ref = (path: string) => ({ path, id: path.split("/").at(-1)!, get: async () => snapshot(path), set: async (data: Data) => { docs.set(path, structuredClone(data)); }, collection: (name: string) => collection(`${path}/${name}`) });
  function collection(path: string, filters: [string, string, unknown][] = [], sort?: [string, string], limit?: number, after?: string) {
    const documentId = (key: string) => key.slice(path.length + 1);
    const matching = () => {
      let entries = [...docs.entries()].filter(([key, data]) => key.startsWith(`${path}/`) && !key.slice(path.length + 1).includes("/") && filters.every(([field, op, value]) => op === "in" ? (value as unknown[]).includes(data[field]) : op === "<=" ? String(data[field]) <= String(value) : data[field] === value));
      if (after) entries = entries.filter(([key]) => documentId(key) > after);
      if (sort) {
        const [field, direction] = sort;
        const value = ([key, data]: [string, Data]) => field === "__name__" ? documentId(key) : String(data[field]);
        entries.sort((a, b) => value(a).localeCompare(value(b)) * (direction === "desc" ? -1 : 1));
      }
      return limit ? entries.slice(0, limit) : entries;
    };
    return {
      doc: (id?: string) => ref(`${path}/${id || `generated-${++sequence}`}`),
      where: (field: string, op: string, value: unknown) => collection(path, [...filters, [field, op, value]], sort, limit, after),
      orderBy: (key: string | object, direction = "asc") => collection(path, filters, [typeof key === "string" ? key : "__name__", direction], limit, after),
      startAfter: (id: string) => collection(path, filters, sort, limit, id),
      limit: (n: number) => collection(path, filters, sort, n, after),
      get: async () => ({ docs: matching().map(([key]) => snapshot(key)) }),
      count: () => ({ get: async () => ({ data: () => ({ count: matching().length }) }) }),
    };
  }
  function writer() {
    let writing = false;
    const writes: (() => void)[] = [];
    return {
      get: async (reference: { path: string }) => { if (writing) throw new Error("Reads must precede writes"); return snapshot(reference.path); },
      create: (reference: { path: string }, data: Data) => { writing = true; writes.push(() => { if (docs.has(reference.path)) throw new Error("Already exists"); docs.set(reference.path, structuredClone(data)); }); },
      set: (reference: { path: string }, data: Data) => { writing = true; writes.push(() => docs.set(reference.path, structuredClone(data))); },
      update: (reference: { path: string }, data: Data) => { writing = true; writes.push(() => docs.set(reference.path, { ...docs.get(reference.path), ...structuredClone(data) })); },
      commit: async () => { writes.forEach(write => write()); },
    };
  }
  return { docs, db: { collection, batch: writer, runTransaction: async <T>(callback: (tx: ReturnType<typeof writer>) => Promise<T>) => {
    const run = transactions.then(async () => { const tx = writer(); const result = await callback(tx); await tx.commit(); return result; });
    transactions = run.then(() => undefined, () => undefined); return run;
  } } };
});
vi.mock("@/server/firebase", () => ({ getAdminDb: () => memory.db }));
vi.mock("@/server/http/rate-limit", () => ({ consumeRateLimit: vi.fn(async () => undefined) }));
vi.mock("@/server/notifications/background", () => ({ scheduleOperationalNotifications: vi.fn() }));
import { recordVerifiedLogin } from "@/server/auth/service";
import { createConversation, saveLearning } from "@/server/workspace/service";
import { operationalNotificationId } from "@/server/notifications/outbox";
import { getNotificationSettings, listNotificationsNeedingAttention, processOperationalNotifications, updateNotificationSettings } from "@/server/notifications/service";
import { GET as cron } from "@/app/api/cron/notifications/route";
import { GET as retryCron } from "@/app/api/cron/notifications/retry/route";
import vercelConfig from "../vercel.json";
import { NotificationDeliveryError, sendOperationalEmail } from "@/server/notifications/provider";

const student: RequestPrincipal = { uid: "student", email: "student@example.com", role: "student", source: "session_cookie", subscriptionStatus: "free" };
const now = new Date("2026-10-28T10:00:00Z");
const fetchMock = vi.fn();
const pending = () => [...memory.docs.entries()].filter(([key]) => key.startsWith("operational_notifications/"));
async function newSignup() { await recordVerifiedLogin({ uid: student.uid, email: student.email || undefined, name: "Student" }); return pending()[0]; }
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(now); memory.docs.clear(); vi.clearAllMocks();
  vi.stubEnv("RESEND_API_KEY", "re_private-test-key"); vi.stubEnv("NOTIFICATION_FROM_EMAIL", "avisos@notify.basedspeak.com"); vi.stubEnv("CRON_SECRET", "private-cron-test-key");
  vi.stubGlobal("fetch", fetchMock); fetchMock.mockResolvedValue({ ok: true, json: async () => ({ id: "provider-accepted-id" }) });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("durable operational events", () => {
  it("atomically queues one new signup, never backfills old profiles on login", async () => {
    await newSignup(); await recordVerifiedLogin({ uid: student.uid, email: student.email || undefined });
    expect(pending()).toHaveLength(1); expect(pending()[0][1]).toMatchObject({ kind: "new_signup", status: "pending", attempts: 0 });
    memory.docs.set("users/old-user", { accountStatus: "active" });
    await recordVerifiedLogin({ uid: "old-user" }); expect(pending()).toHaveLength(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("queues the first First Day completion only, including after reset/recompletion, and ignores forged legacy counters", async () => {
    memory.docs.set("users/student", { accountStatus: "active", name: "Student" });
    memory.docs.set("learning_states/student", { studyCompleted: 24 });
    await saveLearning(student, { revision: 0, saveVersion: 0, lessonSnapshot: accountLesson() });
    expect(pending()).toHaveLength(0);
    const full = savedFirstDay();
    await saveFirstDayAccountReading(student, {revision: 0,snapshot: full});
    expect(pending()).toHaveLength(1); expect(pending()[0][1].kind).toBe("study_completed");
    await saveFirstDayAccountReading(student, { revision: 0, snapshot: full });
    await saveFirstDayAccountReading(student, { revision: 1, snapshot: savedFirstDay(3) });
    await saveFirstDayAccountReading(student, { revision: 2, snapshot: full });
    expect(pending()).toHaveLength(1);
  });
  it("keeps the explicit First Day reset revision durable and rejects stale progress after it", async () => {
    memory.docs.set("users/student", { accountStatus: "active", name: "Student" });
    const full = savedFirstDay();
    await saveFirstDayAccountReading(student, { revision: 0, snapshot: full });
    const requested = { revision: 1, snapshot: full, resetAll: true };
    const reset = await saveFirstDayAccountReading(student, requested);
    expect(reset).toMatchObject({ revision: 2, resetRevision: 2 });
    expect(JSON.parse(reset.snapshot!)).toMatchObject({ pageId: null, counts: {}, readPages: [], tutorialSeen: false });
    expect(await saveFirstDayAccountReading(student, requested)).toEqual(reset);
    await expect(saveFirstDayAccountReading(student, { revision: 1, snapshot: full })).rejects.toMatchObject({ status: 409 });
    expect(pending()).toHaveLength(1);
  });
  it("does not invent a completion for an already complete saved study", async () => {
    memory.docs.set("users/student", { accountStatus: "active" });
    const full = accountLesson();
    memory.docs.set("learning_states/student", { lessonSnapshot: full });
    const snapshot = decodeLessonAccountSnapshot(full)!;
    await saveLearning(student, { revision: 0, saveVersion: 0, lessonSnapshot: encodeLessonAccountSnapshot(snapshot.progress, '{"version":1,"seen":["bubbles"]}') });
    expect(pending()).toHaveLength(0);
  });
  it("records a message atomically without copying message content into the outbox", async () => {
    memory.docs.set("users/student", { name: "Student", accountStatus: "pending" });
    await createConversation(student, { subject: "Private subject", body: "Private student message" });
    expect(pending()).toHaveLength(1); expect(JSON.stringify(pending()[0][1])).not.toContain("Private");
    expect([...memory.docs.keys()].some(key => key.startsWith("teacher_conversations/"))).toBe(true);
  });
});

describe("safe delivery and manager configuration", () => {
  it("persists the selected destination and exposes status without exposing API/cron credentials", async () => {
    await newSignup(); const settings = await updateNotificationSettings({ recipientEmail: "  RAUGERAC@gmail.com ", enabled: true }, "manager");
    expect(settings).toMatchObject({ recipientEmail: "raugerac@gmail.com", configured: true, senderEmail: "avisos@notify.basedspeak.com", queuedCount: 1, attentionCount: 0 });
    expect(memory.docs.get("settings/operational_notifications")).toMatchObject({ updatedBy: "manager", recipientEmail: "raugerac@gmail.com" });
    expect(JSON.stringify(settings)).not.toContain("private-test-key"); expect(JSON.stringify(settings)).not.toContain("private-cron");
    await expect(updateNotificationSettings({ recipientEmail: "recipient@example.com\r\nBcc:x@y.com", enabled: true }, "manager")).rejects.toThrow();
  });
  it("pages through older notices to review even when the regular history only shows newer sends", async () => {
    const event = { kind: "new_signup", userName: "Student", userEmail: "private@example.com", attempts: 1 };
    const older = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
    for (let i = 0; i < 22; i++) {
      const id = `review-${String(i).padStart(2, "0")}`;
      memory.docs.set(`operational_notifications/${id}`, { ...event, createdAt: older, status: i % 2 ? "failed" : "needs_review" });
    }
    for (let i = 0; i < 20; i++) memory.docs.set(`operational_notifications/sent-${i}`, { ...event, status: "sent", createdAt: now.toISOString() });

    const settings = await getNotificationSettings();
    expect(settings.attentionCount).toBe(22);
    expect(settings.recent).toHaveLength(20);
    expect(settings.recent.every(item => item.status === "sent")).toBe(true);

    const first = await listNotificationsNeedingAttention(null);
    expect(first.items).toHaveLength(20);
    expect(first.nextCursor).toBe("review-19");
    expect(new Set(first.items.map(item => item.status))).toEqual(new Set(["failed", "needs_review"]));
    expect(JSON.stringify(first)).not.toContain(event.userEmail);
    memory.docs.delete("operational_notifications/review-19");
    const second = await listNotificationsNeedingAttention(first.nextCursor);
    expect(second.items.map(item => item.id)).toEqual(["review-20", "review-21"]);
    expect(second.nextCursor).toBeNull();
    await expect(listNotificationsNeedingAttention("unrelated/path")).rejects.toMatchObject({ status: 400 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("keeps events durably pending until the provider is configured, or while the manager pauses mail", async () => {
    await newSignup(); vi.stubEnv("RESEND_API_KEY", "");
    expect(await processOperationalNotifications()).toMatchObject({ configured: false, sent: 0 });
    expect(pending()[0][1]).toMatchObject({ attempts: 0, status: "pending" });
    vi.stubEnv("RESEND_API_KEY", "re_test"); await updateNotificationSettings({ recipientEmail: "raugerac@gmail.com", enabled: false }, "manager");
    await processOperationalNotifications(); expect(fetchMock).not.toHaveBeenCalled();
  });
  it("uses a stable provider idempotency key and Firestore lease to prevent concurrent or repeated delivery", async () => {
    const [path] = await newSignup();
    await Promise.all([processOperationalNotifications(), processOperationalNotifications()]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const request = fetchMock.mock.calls[0][1];
    expect(request.headers["Idempotency-Key"]).toBe(`basedspeak-operational/${path.split("/")[1]}`);
    expect(JSON.parse(request.body)).toMatchObject({ to: ["raugerac@gmail.com"], subject: "[BasedSpeak] Novo cadastro" });
    expect(memory.docs.get(path)).toMatchObject({ status: "sent", attempts: 1, providerId: "provider-accepted-id" });
    await processOperationalNotifications(); expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("retries transient failures with the exact first envelope even if the manager changes the recipient", async () => {
    const [path] = await newSignup(); fetchMock.mockRejectedValueOnce(new Error("network timeout"));
    expect(await processOperationalNotifications()).toMatchObject({ retry: 1, sent: 0 });
    expect(memory.docs.get("users/student")).toMatchObject({ accountStatus: "pending" });
    const firstRequest = fetchMock.mock.calls[0][1]; await updateNotificationSettings({ recipientEmail: "new-manager@example.com", enabled: true }, "manager");
    vi.advanceTimersByTime(61_000); await processOperationalNotifications();
    expect(fetchMock.mock.calls[1][1].body).toBe(firstRequest.body);
    expect(fetchMock.mock.calls[1][1].headers["Idempotency-Key"]).toBe(firstRequest.headers["Idempotency-Key"]);
    expect(memory.docs.get(path)).toMatchObject({ status: "sent", attempts: 2 });
  });
  it("recovers an expired lease but refuses uncertain deliveries beyond the safe provider key window", async () => {
    const [path, event] = await newSignup();
    memory.docs.set(path, { ...event, status: "processing", attempts: 1, firstAttemptAt: now.toISOString(), nextAttemptAt: now.toISOString(), leaseUntil: new Date(now.getTime() - 1000).toISOString(), leaseToken: "dead-function" });
    await processOperationalNotifications(); expect(fetchMock).toHaveBeenCalledTimes(1);
    memory.docs.set(path, { ...event, status: "processing", attempts: 1, firstAttemptAt: new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString(), nextAttemptAt: now.toISOString() });
    expect(await processOperationalNotifications()).toMatchObject({ review: 1 });
    expect(memory.docs.get(path)).toMatchObject({ status: "needs_review", errorCode: "safe_retry_window_expired" });
    expect(fetchMock).toHaveBeenCalledTimes(1); expect((await getNotificationSettings()).attentionCount).toBe(1);
  });
  it("records terminal provider errors with safe codes, never the private response body", async () => {
    const [path] = await newSignup(); fetchMock.mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({ secret: "sensitive provider response" }) });
    await processOperationalNotifications();
    expect(memory.docs.get(path)).toMatchObject({ status: "failed", errorCode: "provider_http_403" });
    expect(JSON.stringify(memory.docs.get(path))).not.toContain("sensitive provider response");
  });
  it("rejects unauthenticated cron calls even when no secret exists", async () => {
    vi.stubEnv("CRON_SECRET", ""); expect((await cron(new Request("https://example.com/api/cron/notifications", { headers: { authorization: "Bearer undefined" } }))).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "private-cron-test-key");
    expect((await cron(new Request("https://example.com/api/cron/notifications"))).status).toBe(401);
    const response = await cron(new Request("https://example.com/api/cron/notifications", { headers: { authorization: "Bearer private-cron-test-key" } }));
    expect(response.status).toBe(200); expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
  it("retries a transient morning failure at the evening cron using the same provider key", async () => {
    expect(vercelConfig.crons).toEqual(expect.arrayContaining([
      { path: "/api/cron/notifications", schedule: "0 8 * * *" },
      { path: "/api/cron/notifications/retry", schedule: "0 20 * * *" },
    ]));
    vi.setSystemTime(new Date("2026-10-28T08:00:00Z"));
    const [path] = await newSignup();
    fetchMock.mockRejectedValueOnce(new Error("network timeout"));
    const options = { headers: { authorization: "Bearer private-cron-test-key" } };
    const first = await cron(new Request("https://example.com/api/cron/notifications", options));
    expect(await first.json()).toMatchObject({ retry: 1 });
    vi.setSystemTime(new Date("2026-10-28T20:59:00Z"));
    expect((await retryCron(new Request("https://example.com/api/cron/notifications/retry"))).status).toBe(401);
    const evening = await retryCron(new Request("https://example.com/api/cron/notifications/retry", options));
    expect(await evening.json()).toMatchObject({ sent: 1 });
    expect(memory.docs.get(path)).toMatchObject({ status: "sent", attempts: 2 });
    expect(fetchMock.mock.calls[0][1].headers["Idempotency-Key"]).toBe(fetchMock.mock.calls[1][1].headers["Idempotency-Key"]);
  });
  it("rejects invalid provider responses without mistaking HTTP acceptance for a durable send result", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({}) });
    await expect(sendOperationalEmail({ from: "x@y.com", to: ["a@b.com"], subject: "x", text: "x" }, "test")).rejects.toBeInstanceOf(NotificationDeliveryError);
  });
  it("deduplicates by kind and entity without placing personal details in document IDs", () => {
    const id = operationalNotificationId({ kind: "new_signup", userId: "student" });
    expect(id).toMatch(/^[a-f0-9]{64}$/); expect(id).toBe(operationalNotificationId({ kind: "new_signup", userId: "student" }));
    expect(id).not.toBe(operationalNotificationId({ kind: "student_message", userId: "student", entityId: "message-1" }));
  });
});
