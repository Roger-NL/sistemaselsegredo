import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { RequestPrincipal } from "@/server/auth/principal";
import { accountLesson } from "./helpers/lesson-snapshot";
import { monthSlots } from "@/features/live-class/calendar";

// Isolated optimistic-concurrency double: every read captures a version, commit
// checks all read versions atomically, and a conflict reexecutes the callback.
// This tests the real service's retry semantics, not Firestore infrastructure.
const memory = vi.hoisted(() => {
  type Data = Record<string, unknown>;
  const docs = new Map<string, Data>(), versions = new Map<string, number>();
  let sequence = 0, retries = 0;
  const snapshot = (path: string) => { const value = structuredClone(docs.get(path)); return { id: path.split("/").at(-1), exists: value !== undefined, data: () => value }; };
  const ref = (path: string) => ({ path, get: async () => snapshot(path), collection: (name: string) => collection(`${path}/${name}`) });
  const collection = (path: string) => ({
    doc: (id = `event-${++sequence}`) => ref(`${path}/${id}`),
    where: (key: string, op: string, value: string) => ({
      entries: () => [...docs.entries()].filter(([id, doc]) => id.slice(0, id.lastIndexOf("/")) === path &&
        (op === ">" ? typeof doc[key] === "string" && doc[key] > value : doc[key] === value)).map(([id]) => id),
      get: async () => {
        const query = collection(path).where(key, op, value);
        return { docs: query.entries().map(snapshot) };
      },
    }),
  });
  return { docs, reset: () => { docs.clear(); versions.clear(); retries = 0; }, retries: () => retries, db: { collection, runTransaction: async <T>(callback: (tx: unknown) => Promise<T>): Promise<T> => {
    for (let attempt = 0; attempt < 8; attempt++) {
      const reads = new Map<string, number>();
      const writes: { path: string; value?: Data; create?: boolean }[] = [];
      const tx = {
        get: async (target: { path: string } | { entries: () => string[] }) => {
          const read = (path: string) => { reads.set(path, versions.get(path) ?? 0); return snapshot(path); };
          return "path" in target ? read(target.path) : { docs: target.entries().map(read) };
        },
        set: ({ path }: { path: string }, value: Data) => writes.push({ path, value: structuredClone(value) }),
        create: ({ path }: { path: string }, value: Data) => writes.push({ path, value: structuredClone(value), create: true }),
        delete: ({ path }: { path: string }) => writes.push({ path }),
      };
      const result = await callback(tx);
      if ([...reads].some(([path, version]) => (versions.get(path) ?? 0) !== version)) { retries++; continue; }
      if (writes.some(write => write.create && docs.has(write.path))) throw new Error("CREATE_PRECONDITION_FAILED");
      for (const { path, value } of writes) { if (value) docs.set(path, value); else docs.delete(path); versions.set(path, (versions.get(path) ?? 0) + 1); }
      return result;
    }
    throw new Error("TRANSACTION_RETRIES_EXHAUSTED");
  } } };
});
vi.mock("@/server/firebase", () => ({ getAdminDb: () => memory.db }));
vi.mock("@/server/http/rate-limit", () => ({ consumeRateLimit: async () => undefined }));
vi.mock("@/server/notifications/background", () => ({ scheduleOperationalNotifications: () => undefined }));
const premiumSlots = vi.hoisted(() => vi.fn());
vi.mock("@/server/integrations/google-calendar", () => ({
  getAvailableSchedulingSlots: premiumSlots,
  getSchedulingTimezone: () => "Europe/Lisbon",
  getSchedulingTutorEmail: () => "teacher@example.invalid",
  isGoogleCalendarConfigured: () => true,
}));
import { bookLiveClass } from "@/server/live-class/service";
import { requestLiveSessionBooking } from "@/server/scheduling/service";
const now = new Date("2026-11-03T12:00:00Z");
const principal = (uid: string): RequestPrincipal => ({ uid, email: `${uid}@example.invalid`, role: "student", source: "session_cookie", subscriptionStatus: "free" });
const paths = (prefix: string) => [...memory.docs.keys()].filter(path => path.startsWith(prefix + "/"));
beforeEach(() => {
  memory.reset(); vi.useFakeTimers(); vi.setSystemTime(now); vi.stubEnv("LIVE_CLASS_TIMEZONE", "Europe/Lisbon");
  for (const uid of ["launch-qa-a", "launch-qa-b"]) {
    memory.docs.set(`users/${uid}`, { accountStatus: "active", name: "Synthetic QA" });
    memory.docs.set(`learning_states/${uid}`, { lessonSnapshot: accountLesson() });
  }
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

it("retries a genuine overlapping slot conflict and commits exactly one student's booking", async () => {
  const start = monthSlots("2026-11", "Europe/Lisbon", now)[0].start;
  const results = await Promise.allSettled([bookLiveClass(principal("launch-qa-a"), { start }), bookLiveClass(principal("launch-qa-b"), { start })]);
  expect(results.filter(item => item.status === "fulfilled")).toHaveLength(1);
  expect(results.find(item => item.status === "rejected")).toMatchObject({ reason: { status: 409 } });
  expect(memory.retries()).toBeGreaterThan(0);
  expect(paths("demo_live_classes")).toHaveLength(1); expect(paths("demo_live_class_slots")).toHaveLength(1);
  expect(paths("operational_notifications")).toHaveLength(1);
  const booking = memory.docs.get(paths("demo_live_classes")[0])!;
  expect(memory.docs.get(paths("demo_live_class_slots")[0])?.userId).toBe(booking.userId);
});

it("resolves simultaneous identical requests idempotently without duplicate activity or notifications", async () => {
  const start = monthSlots("2026-11", "Europe/Lisbon", now)[0].start;
  const results = await Promise.all([bookLiveClass(principal("launch-qa-a"), { start }), bookLiveClass(principal("launch-qa-a"), { start })]);
  expect(results[0]).toEqual(results[1]); expect(memory.retries()).toBeGreaterThan(0);
  expect(paths("demo_live_classes")).toHaveLength(1); expect(paths("demo_live_class_slots")).toHaveLength(1);
  expect(paths("operational_notifications")).toHaveLength(1);
  expect(paths("users/launch-qa-a/student_activity")).toHaveLength(1);
  expect(paths("management_activity")).toHaveLength(1);
});

it("does not allocate two slots when one account concurrently requests different times", async () => {
  const slots = monthSlots("2026-11", "Europe/Lisbon", now);
  const results = await Promise.allSettled([bookLiveClass(principal("launch-qa-a"), { start: slots[0].start }), bookLiveClass(principal("launch-qa-a"), { start: slots[1].start })]);
  expect(results.filter(item => item.status === "fulfilled")).toHaveLength(1);
  expect(results.find(item => item.status === "rejected")).toMatchObject({ reason: { status: 409 } });
  expect(memory.retries()).toBeGreaterThan(0);
  expect(paths("demo_live_class_slots")).toHaveLength(1); expect(paths("demo_live_classes")).toHaveLength(1);
});

it("serializes partially overlapping requests sent to the free and Premium calendars", async () => {
  const slot = monthSlots("2026-11", "Europe/Lisbon", now)[0];
  const premiumSlot = { start: new Date(Date.parse(slot.start) + 10 * 60_000).toISOString(), end: slot.end };
  const userId = "launch-premium";
  memory.docs.set(`users/${userId}`, { subscriptionStatus: "premium" });
  memory.docs.set(`live_sessions/${userId}_p2`, { userId, status: "ready_to_schedule", earliestScheduleAt: now.toISOString() });
  premiumSlots.mockResolvedValue([premiumSlot]);
  const results = await Promise.allSettled([
    bookLiveClass(principal("launch-qa-a"), { start: slot.start }),
    requestLiveSessionBooking({ userId, slotStart: premiumSlot.start, slotEnd: premiumSlot.end }),
  ]);
  expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
  const failure = results.find(result => result.status === "rejected");
  expect(failure?.reason).toMatchObject(results[0].status === "rejected" ? { status: 409 } : { message: "SLOT_NO_LONGER_AVAILABLE" });
});
