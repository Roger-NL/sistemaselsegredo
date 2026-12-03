import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RequestPrincipal } from "@/server/auth/principal";
import { savedFirstDay } from "./helpers/first-day-study";
import { getFirstDayAccountReading, saveFirstDayAccountReading } from "@/server/first-day/reading";
import { accountLesson } from "./helpers/lesson-snapshot";

type Data = Record<string, unknown>;
const memory = vi.hoisted(() => {
  const docs = new Map<string, Data>();
  const users = new Map<string, Data>();
  const queryReads = vi.fn<(path: string) => void>();
  let sequence = 0, failCommit = false;
  function snapshot(path: string) { return { id: path.split("/").at(-1)!, exists: docs.has(path), data: () => docs.get(path) }; }
  function ref(path: string) {
    return { path, id: path.split("/").at(-1)!, get: async () => snapshot(path), delete: async () => { docs.delete(path); }, collection: (name: string) => query(`${path}/${name}`) };
  }
  function query(path: string, filters: [string, unknown][] = [], order?: string, limit?: number) {
    return { doc: (id?: string) => ref(`${path}/${id || `id-${++sequence}`}`), where: (key: string, _op: string, value: unknown) => query(path, [...filters, [key, value]], order, limit), orderBy: (key: string) => query(path, filters, key, limit), limit: (n: number) => query(path, filters, order, n), get: async () => {
      queryReads(path);
      let entries = [...docs.entries()].filter(([key, value]) => key.startsWith(`${path}/`) && key.slice(path.length + 1).indexOf("/") === -1 && filters.every(([k, v]) => value[k] === v));
      if (order) entries = entries.sort((a, b) => String(b[1][order]).localeCompare(String(a[1][order])));
      if (limit) entries = entries.slice(0, limit);
      return { docs: entries.map(([key]) => snapshot(key)), size: entries.length };
    } };
  }
  function writes() {
    const pending: (() => void)[] = [];
    return {
      get: async (reference: ReturnType<typeof ref>) => snapshot(reference.path),
      set: (reference: ReturnType<typeof ref>, value: Data, opts?: { merge?: boolean }) => { pending.push(() => docs.set(reference.path, { ...(opts?.merge ? docs.get(reference.path) : {}), ...structuredClone(value) })); },
      create: (reference: ReturnType<typeof ref>, value: Data) => { pending.push(() => docs.set(reference.path, structuredClone(value))); },
      update: (reference: ReturnType<typeof ref>, value: Data) => { pending.push(() => docs.set(reference.path, { ...docs.get(reference.path), ...structuredClone(value) })); },
      commit: async () => { if (failCommit) { failCommit = false; throw new Error("DB unavailable"); } pending.forEach(write => write()); },
    };
  }
  const auth = {
    getUser: vi.fn(async (uid: string) => { const user = users.get(uid); if (!user) throw Object.assign(new Error("missing"), { code: "auth/user-not-found" }); return structuredClone(user); }),
    listUsers: vi.fn(async () => ({ users: [...users.values()].map(value => structuredClone(value)) })),
    createUser: vi.fn(async (data: Data) => { const user = { uid: `created-${++sequence}`, ...data, metadata: {}, customClaims: {} }; users.set(user.uid, user); return structuredClone(user); }),
    updateUser: vi.fn(async (uid: string, patch: Data) => { users.set(uid, { ...users.get(uid), ...patch }); }),
    setCustomUserClaims: vi.fn(async (uid: string, customClaims: Data) => { users.set(uid, { ...users.get(uid), customClaims }); }),
    revokeRefreshTokens: vi.fn(async () => undefined),
    generatePasswordResetLink: vi.fn(async () => "https://example.firebaseapp.com/__/auth/action?mode=resetPassword&oobCode=private"),
    deleteUser: vi.fn(async (uid: string) => { users.delete(uid); }),
  };
  return { docs, users, auth, queryReads, failNextCommit: () => { failCommit = true; }, db: { collection: query, batch: writes, runTransaction: async <T>(callback: (tx: ReturnType<typeof writes>) => Promise<T>) => { const tx = writes(); const result = await callback(tx); await tx.commit(); return result; } } };
});
vi.mock("@/server/firebase", () => ({ getAdminDb: () => memory.db, getAdminAuth: () => memory.auth }));
vi.mock("@/server/http/rate-limit", () => ({ consumeRateLimit: vi.fn(async () => undefined) }));
vi.mock("@/server/notifications/background", () => ({ scheduleOperationalNotifications: vi.fn() }));
import { getManagementSnapshot, mutateManagement } from "@/server/management/service";
import { appendConversationMessage, createConversation, getStudentWorkspace, importGuestLearning, saveLearning } from "@/server/workspace/service";
import { markConversationRead, pollConversations } from "@/server/workspace/conversations";
const manager: RequestPrincipal = { uid: "manager", email: "manager@example.com", role: "admin", source: "session_cookie", subscriptionStatus: "free" };
const student: RequestPrincipal = { ...manager, uid: "student", email: "student@example.com", role: "student" };
const study = accountLesson(1);
beforeEach(() => {
  vi.clearAllMocks(); memory.docs.clear(); memory.users.clear();
  for (const principal of [manager, student]) {
    memory.users.set(principal.uid, { uid: principal.uid, displayName: principal.uid, email: principal.email, disabled: false, emailVerified: true, metadata: { creationTime: "2026-10-01T00:00:00Z" }, customClaims: { admin: principal.role === "admin" } });
    memory.docs.set(`users/${principal.uid}`, { id: principal.uid, name: principal.uid, accountStatus: "active" });
  }
});

describe("connected student and manager services", () => {
  it("uses the same CAS token for lesson snapshots, accepts lost-response retries, and preserves legacy records without counting them", async () => {
    const legacy = { demoSnapshot: "historical-story", studySnapshot: "historical-study" };
    memory.docs.set("learning_states/student", legacy);
    const first = { revision: 0, saveVersion: 0, lessonSnapshot: accountLesson(1) };
    expect((await saveLearning(student, first)).learning).toMatchObject({ saveVersion: 1, studyCompleted: 1, ...legacy });
    expect((await saveLearning(student, first)).learning.saveVersion).toBe(1);
    await expect(saveLearning(student, { ...first, lessonSnapshot: accountLesson(2) })).rejects.toMatchObject({ status: 409, code: "LEARNING_SAVE_CONFLICT" });
    expect((await saveLearning(student, { revision: 0, saveVersion: 1, lessonSnapshot: accountLesson(2) })).learning).toMatchObject({ saveVersion: 2, studyCompleted: 2, ...legacy });
    expect(memory.docs.get("learning_states/student")).toMatchObject(legacy);
  });

  it("gives the student only their own live class and counts valid saved practices", async () => {
    const booking = { id: student.uid, userId: student.uid, status: "confirmed", start: "2026-11-01T13:00:00Z", timezone: "Europe/Lisbon" };
    memory.docs.set("demo_live_classes/manager", { ...booking, id: "manager", userId: "manager" });
    memory.docs.set("learning_states/student", { studyCompleted: 24 });
    expect(await getStudentWorkspace(student)).toMatchObject({ liveClass: null, learning: { studyCompleted: 0 } });
    memory.docs.set("demo_live_classes/student", booking);
    await saveLearning(student, { revision: 0, saveVersion: 0, lessonSnapshot: study });
    expect(await getStudentWorkspace(student)).toMatchObject({ liveClass: booking, learning: { studyCompleted: 1 } });
    memory.docs.set("demo_live_classes/student", { ...booking, userId: "manager" });
    expect((await getStudentWorkspace(student)).liveClass).toBeNull();
  });
  it("counts actual Auth accounts, excluding orphan profiles and ignoring fictional legacy progress", async () => {
    memory.docs.set("users/orphan", { name: "orphan", progress: 100 });
    const data = await getManagementSnapshot(manager);
    expect(data.users).toHaveLength(2); expect(data.users.every(user => user.progress === 0)).toBe(true);
    expect(data.conversations).toEqual([]);
  });
  it("joins the same saved practices and live booking into follow-up, ignoring orphan booking records", async () => {
    await saveLearning(student, { revision: 0, saveVersion: 0, lessonSnapshot: accountLesson() });
    await saveFirstDayAccountReading(student, { revision: 0, snapshot: savedFirstDay() });
    let snapshot = await getManagementSnapshot(manager);
    expect(snapshot.users.find(user => user.id === student.uid)).toMatchObject({ canBookLiveClass: true, studyCompleted: 36, liveClass: null });
    const booking = { id: student.uid, userId: student.uid, status: "confirmed", start: "2026-11-01T13:00:00Z", timezone: "Europe/Lisbon" };
    memory.docs.set(`demo_live_classes/${student.uid}`, booking);
    memory.docs.set("demo_live_classes/orphan", { ...booking, id: "orphan", userId: "orphan" });
    snapshot = await getManagementSnapshot(manager);
    expect(snapshot.users).toHaveLength(2);
    expect(snapshot.users.find(user => user.id === student.uid)).toMatchObject({ canBookLiveClass: false, studyCompleted: 36, liveClass: booking });
  });
  it("creates a real Auth login pending approval, with an actionable password link", async () => {
    const result = await mutateManagement(manager, { type: "create", draft: { name: "New", email: "new@example.com", role: "student", notes: "" } });
    expect(result.resetLink).toContain("resetPassword");
    const snapshot = await getManagementSnapshot(manager);
    const created = snapshot.users.find(user => user.email === "new@example.com")!;
    expect(created.status).toBe("pending");
    await mutateManagement(manager, { type: "approve", userId: created.id });
    expect(memory.docs.get(`users/${created.id}`)?.accountStatus).toBe("active");
  });
  it("rolls back a new Auth account when profile persistence fails", async () => {
    memory.failNextCommit();
    await expect(mutateManagement(manager, { type: "create", draft: { name: "New", email: "new@example.com", role: "student", notes: "" } })).rejects.toThrow();
    expect(memory.auth.deleteUser).toHaveBeenCalled();
    expect(memory.users.size).toBe(2);
  });
  it("suspends login, revokes sessions, and allows a subsequent reactivation", async () => {
    await mutateManagement(manager, { type: "suspend", userId: "student" });
    expect(memory.users.get("student")?.disabled).toBe(true);
    expect(memory.auth.revokeRefreshTokens).toHaveBeenCalledWith("student");
    await mutateManagement(manager, { type: "activate", userId: "student" });
    expect(memory.users.get("student")?.disabled).toBe(false);
  });
  it("protects the manager from self-lockout and does not mutate unrelated entitlements", async () => {
    memory.docs.set("users/student", { accountStatus: "active", subscriptionStatus: "premium", paymentId: "preserve" });
    await expect(mutateManagement(manager, { type: "suspend", userId: "manager" })).rejects.toMatchObject({ status: 409 });
    await mutateManagement(manager, { type: "edit", userId: "student", draft: { name: "Edited", email: student.email!, role: "student", notes: "note" } });
    expect(memory.docs.get("users/student")).toMatchObject({ subscriptionStatus: "premium", paymentId: "preserve", name: "Edited" });
  });
  it("rejects stale drafts after another manager changes the role, including drafts from old clients", async () => {
    memory.users.set(student.uid, { ...memory.users.get(student.uid), customClaims: { admin: true, extraClaim: true } });
    const snapshot = await getManagementSnapshot(manager);
    const before = snapshot.users.find(user => user.id === student.uid)!;
    expect(before.editVersion).toMatch(/^[a-f0-9]{64}$/);
    const edit = { type: "edit" as const, userId: student.uid, expectedVersion: before.editVersion };
    const draft = { name: before.name, email: before.email, notes: before.notes, role: before.role };
    await mutateManagement(manager, { ...edit, draft: { ...draft, role: "student", notes: "Acesso revogado" } });

    const staleDraft = { ...draft, name: "Nome antigo editado" };
    for (const expectedVersion of [before.editVersion, undefined]) {
      await expect(mutateManagement(manager, { ...edit, expectedVersion, draft: staleDraft })).rejects.toMatchObject({ status: 409 });
    }
    expect(memory.users.get(student.uid)?.customClaims).toEqual({ admin: false, extraClaim: true });
    expect(memory.docs.get(`users/${student.uid}`)).toMatchObject({ name: before.name, managementNotes: "Acesso revogado" });
    expect(memory.auth.setCustomUserClaims).toHaveBeenCalledTimes(1);

    const after = (await getManagementSnapshot(manager)).users.find(user => user.id === student.uid)!;
    await mutateManagement(manager, { ...edit, expectedVersion: after.editVersion, draft: { ...draft, name: "Nome atual", role: "student", notes: after.notes } });
    expect(memory.auth.setCustomUserClaims).toHaveBeenCalledTimes(1);
    await expect(mutateManagement(manager, { ...edit, expectedVersion: after.editVersion, draft: { ...draft, role: "student" } })).rejects.toMatchObject({ status: 409 });
  });
  it("saves progress to the account, exposes it to management, and rejects writes predating a manager reset", async () => {
    const saved = await saveLearning(student, { revision: 0, saveVersion: 0, lessonSnapshot: study });
    expect(saved.learning.studyCompleted).toBe(1);
    const reading = await saveFirstDayAccountReading(student, { revision: 0, snapshot: savedFirstDay(4) });
    expect((await getManagementSnapshot(manager)).users.find(user => user.id === "student")?.studyCompleted).toBe(35);
    await mutateManagement(manager, { type: "reset-progress", userId: "student" });
    await expect(saveLearning(student, { revision: 0, saveVersion: 0, lessonSnapshot: study })).rejects.toMatchObject({ status: 409 });
    expect((await getFirstDayAccountReading(student.uid)).snapshot).toBeNull();
    await expect(saveFirstDayAccountReading(student,{ revision: reading.revision, snapshot: reading.snapshot })).rejects.toMatchObject({ status: 409 });
    const workspace = await getStudentWorkspace(student);
    expect(workspace.learning).toMatchObject({ revision: 1, saveVersion: 2, studyCompleted: 0, studySnapshot: null });
    expect(workspace.activities.some(item => item.kind === "reset")).toBe(true);
  });
  it("lets a pending student practice, synchronize progress and contact the professor without approval", async () => {
    memory.docs.set("users/student", { name: "Student", accountStatus: "pending" });
    expect((await saveLearning(student, { revision: 0, saveVersion: 0, lessonSnapshot: study })).learning.studyCompleted).toBe(1);
    const result = await createConversation(student, { subject: "Dúvida", body: "Como continuar?" });
    expect(result.conversation.status).toBe("open");
  });
  it("imports a public journey into an empty pending account once and exposes it to the real management workspace", async () => {
    memory.docs.set("users/student", { name: "Student", accountStatus: "pending" });
    const full = accountLesson();
    expect((await importGuestLearning(student, { revision: 0, saveVersion: 0, demoSnapshot: null, lessonSnapshot: full })).learning.studyCompleted).toBe(49);
    expect((await getManagementSnapshot(manager)).users.find(user => user.id === student.uid)).toMatchObject({ status: "pending", studyCompleted: 0, canBookLiveClass: false });
    await expect(importGuestLearning(student, { revision: 0, saveVersion: 0, lessonSnapshot: study })).rejects.toMatchObject({ status: 409 });
    expect((await getStudentWorkspace(student)).learning.studyCompleted).toBe(49);
  });
  it("never imports over saved story/study, a reset epoch, or an existing booking; rejects suspended accounts and invalid progress", async () => {
    for (const existing of [{ lessonSnapshot: study }, { demoSnapshot: "saved-story" }, { revision: 1 }]) {
      memory.docs.set("learning_states/student", existing);
      await expect(importGuestLearning(student, { revision: 0, saveVersion: 0, lessonSnapshot: study })).rejects.toMatchObject({ status: 409 });
      expect(memory.docs.get("learning_states/student")).toEqual(existing);
    }
    memory.docs.delete("learning_states/student"); memory.docs.set("demo_live_classes/student", { userId: student.uid, status: "confirmed" });
    await expect(importGuestLearning(student, { revision: 0, saveVersion: 0, lessonSnapshot: study })).rejects.toMatchObject({ status: 409 });
    memory.docs.delete("demo_live_classes/student"); memory.docs.set("users/student", { accountStatus: "suspended" });
    await expect(importGuestLearning(student, { revision: 0, saveVersion: 0, lessonSnapshot: study })).rejects.toMatchObject({ status: 403 });
    await expect(importGuestLearning(student, { revision: 0, saveVersion: 0, studySnapshot: "forged" })).rejects.toThrow();
    expect(memory.docs.has("learning_states/student")).toBe(false);
  });
  it("connects a real student message and manager reply with both panels and activity history", async () => {
    const { conversation } = await createConversation(student, { subject: "Minha dúvida", body: "Uma pergunta" });
    expect((await getManagementSnapshot(manager)).conversations[0].id).toBe(conversation.id);
    await appendConversationMessage(manager, conversation.id, { body: "Uma resposta", status: "answered" }, true);
    const workspace = await getStudentWorkspace(student);
    expect(workspace.conversations[0].messages.map(message => message.body)).toEqual(["Uma pergunta", "Uma resposta"]);
    expect(workspace.conversations[0].status).toBe("answered");
    expect(workspace.activities.some(item => item.title.includes("Professor respondeu"))).toBe(true);
    expect((await getManagementSnapshot(manager)).activity[0].description).toContain("Resposta ao aluno");
  });
  it("deduplicates uncertain message retries and keeps read markers scoped to the reader", async () => {
    const draft = { subject: "Dúvida", body: "Uma pergunta", requestId: "student-request-001" };
    const { conversation } = await createConversation(student, draft);
    expect((await createConversation(student, draft)).conversation.id).toBe(conversation.id);
    await expect(createConversation(student, { ...draft, body: "Outra mensagem" })).rejects.toMatchObject({ status: 409 });
    const inbox = await pollConversations(manager, null, true, student.uid);
    expect(inbox.conversations?.[0]).toMatchObject({ status: "open", unread: 1 });
    expect((await pollConversations(manager, inbox.cursor, true, student.uid)).conversations).toBeUndefined();
    expect((await markConversationRead(manager, conversation.id, { through: conversation.messages[0].id }, true)).conversation.unread).toBe(0);
    expect((await pollConversations(manager, inbox.cursor, true, student.uid)).conversations?.[0]).toMatchObject({ status: "open", unread: 0, updatedAt: conversation.updatedAt });

    const reply = { body: "Uma resposta", status: "answered", requestId: "teacher-request-001" };
    const first = await appendConversationMessage(manager, conversation.id, reply, true);
    const replay = await appendConversationMessage(manager, conversation.id, reply, true);
    expect(replay.conversation.messages).toEqual(first.conversation.messages);
    const last = await appendConversationMessage(manager, conversation.id, { body: "Outra resposta" }, true);
    const replies = await pollConversations(student, null);
    expect(replies.conversations?.[0]).toMatchObject({ status: "answered", unread: 2 });
    await expect(markConversationRead({ ...student, uid: "other" }, conversation.id, { through: last.conversation.messages.at(-1)!.id })).rejects.toMatchObject({ status: 404 });
    expect((await markConversationRead(student, conversation.id, { through: first.conversation.messages.at(-1)!.id })).conversation.unread).toBe(1);
    expect((await markConversationRead(student, conversation.id, { through: last.conversation.messages.at(-1)!.id })).conversation.unread).toBe(0);
    expect((await markConversationRead(student, conversation.id, { through: first.conversation.messages.at(-1)!.id })).conversation.unread).toBe(0);
    expect((await getStudentWorkspace(student)).activities).toHaveLength(3);
    expect((await getManagementSnapshot(manager)).activity).toHaveLength(2);
  });
  it("loads legacy threads once and checks only the feed version until a new message commits", async () => {
    memory.docs.set("teacher_conversations/legacy", { userId: student.uid, subject: "Conversa antiga", status: "open", messages: [] });
    const first = await pollConversations(manager, null, true);
    expect(first.conversations?.map(conversation => conversation.id)).toEqual(["legacy"]);
    expect(memory.queryReads).toHaveBeenCalledOnce();
    expect(await pollConversations(manager, first.cursor, true)).toEqual({ accountId: manager.uid, cursor: first.cursor });
    expect(memory.queryReads).toHaveBeenCalledOnce();

    const draft = { subject: "Nova conversa", body: "Olá", requestId: "student-request-version" };
    memory.failNextCommit();
    await expect(createConversation(student, draft)).rejects.toThrow("DB unavailable");
    expect(await pollConversations(manager, first.cursor, true)).not.toHaveProperty("conversations");
    const { conversation } = await createConversation(student, draft);
    const updated = await pollConversations(manager, first.cursor, true);
    expect(updated.conversations?.[0]?.id).toBe(conversation.id);
    expect(memory.queryReads).toHaveBeenCalledTimes(2);
    await createConversation(student, draft);
    expect(await pollConversations(manager, updated.cursor, true)).not.toHaveProperty("conversations");
    expect(memory.queryReads).toHaveBeenCalledTimes(2);
  });
  it("enforces conversation ownership and closure, and rejects oversized messages", async () => {
    const { conversation } = await createConversation(student, { subject: "Dúvida", body: "Pergunta" });
    await expect(appendConversationMessage({ ...student, uid: "other" }, conversation.id, { body: "intrusion" })).rejects.toMatchObject({ status: 404 });
    await expect(appendConversationMessage(student, conversation.id, { body: "x".repeat(4001) })).rejects.toThrow();
    await appendConversationMessage(manager, conversation.id, { body: "Resolvido", status: "closed" }, true);
    await expect(appendConversationMessage(student, conversation.id, { body: "reopen" })).rejects.toMatchObject({ status: 409 });
  });
  it("generates a private reset link, revokes sessions, and never stores the credential link in audit", async () => {
    const result = await mutateManagement(manager, { type: "reset-login", userId: "student" });
    expect(result.resetLink).toContain("oobCode=private");
    expect(memory.auth.revokeRefreshTokens).toHaveBeenCalledWith("student");
    const audit = (await getManagementSnapshot(manager)).activity;
    expect(JSON.stringify(audit)).not.toContain("oobCode");
  });
  it("reports a partially persisted reset precisely rather than claiming a confirmed audit", async () => {
    memory.auth.revokeRefreshTokens.mockImplementationOnce(async () => { memory.failNextCommit(); });
    await expect(mutateManagement(manager, { type: "reset-login", userId: "student" })).rejects.toMatchObject({ status: 503, message: expect.stringContaining("Sessões encerradas") });
    expect(memory.auth.revokeRefreshTokens).toHaveBeenCalledWith("student");
    expect((await getManagementSnapshot(manager)).activity).toEqual([]);
  });
});
