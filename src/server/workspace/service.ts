import "server-only";
import { LearningConflictError } from "./conflict";
import { isTestOwner, isTestOwnerUid, requireTestOwner } from "@/server/superuser/policy";
import { getAdminAuth, getAdminDb } from "@/server/firebase";
import type { RequestPrincipal } from "@/server/auth/principal";
import type { LiveClassBooking } from "@/contracts/live-class";
import type { LearningProgress, StudentWorkspace, TeacherConversation, TeacherMessage } from "@/contracts/workspace";
import { RequestAuthError } from "@/server/auth/request-auth";
import { RequestPayloadError, assertOnlyKeys } from "@/server/http/request";
import { consumeRateLimit } from "@/server/http/rate-limit";
import { accountStatus, conversationFromData, learningFromData, parseDemoSnapshot, parseStudySnapshot, parseLessonSnapshot, priorLiveClassCredit, savedStudyCompleted, textField } from "./validation";
import { writeOperationalNotifications } from "@/server/notifications/outbox";
import { completedLesson } from "@/server/notifications/events";
import { scheduleOperationalNotifications } from "@/server/notifications/background";
import { conversationForViewer, conversationsRef, listConversations, messageRequestId, updateConversationFeed } from "./conversations";

export const userRef = (uid: string) => getAdminDb().collection("users").doc(uid);
export const studentActivityRef = (uid: string) => userRef(uid).collection("student_activity");
export const learningRef = (uid: string) => getAdminDb().collection("learning_states").doc(uid);

export async function getStudentWorkspace(principal: RequestPrincipal): Promise<StudentWorkspace> {
  const [identity, profile, learning, activity, conversations, liveClass] = await Promise.all([
    getAdminAuth().getUser(principal.uid), userRef(principal.uid).get(), learningRef(principal.uid).get(),
    studentActivityRef(principal.uid).orderBy("at", "desc").limit(100).get(),
    listConversations(principal),
    getAdminDb().collection("demo_live_classes").doc(principal.uid).get(),
  ]);
  const data = profile.data() || {};
  return {
    account: { id: principal.uid, name: typeof data.name === "string" ? data.name : identity.displayName || "", email: identity.email || "", status: profile.exists ? accountStatus(data.accountStatus) : "pending", role: identity.customClaims?.admin === true ? "manager" : "student", ...(isTestOwner(identity) ? { canTest: true } : {}) },
    learning: { ...learningFromData(learning.data()), studyCompleted: savedStudyCompleted(learning.data()) },
    liveClass: liveClass.data()?.userId === principal.uid ? liveClass.data() as LiveClassBooking : null,
    activities: activity.docs.map(doc => ({ id: doc.id, ...doc.data() })) as StudentWorkspace["activities"],
    conversations: conversations.conversations,
  };
}

export async function saveLearning(principal: RequestPrincipal, body: Record<string, unknown>, options: { requireEmpty?: boolean } = {}): Promise<{ learning: LearningProgress }> {
  assertOnlyKeys(body, ["revision", "saveVersion", "demoSnapshot", "studySnapshot", "lessonSnapshot"]);
  if (!Number.isSafeInteger(body.saveVersion) || Number(body.saveVersion) < 0 || !Number.isSafeInteger(body.revision) || Number(body.revision) < 0 || !("demoSnapshot" in body || "studySnapshot" in body || "lessonSnapshot" in body)) throw new RequestPayloadError("Informe uma revisão e um progresso válidos.");
  await consumeRateLimit({ namespace: "learning-save", identifier: principal.uid, limit: 120, windowMs: 60_000 });
  const patch: Partial<LearningProgress> = {
    ...("demoSnapshot" in body ? { demoSnapshot: parseDemoSnapshot(body.demoSnapshot).demoSnapshot } : {}),
    ...("studySnapshot" in body ? { studySnapshot: parseStudySnapshot(body.studySnapshot).studySnapshot } : {}),
    ...("lessonSnapshot" in body ? parseLessonSnapshot(body.lessonSnapshot) : {}),
  };
  const samePatch = (previous: LearningProgress) => (["demoSnapshot", "studySnapshot", "lessonSnapshot"] as const).every(key => !(key in patch) || patch[key] === previous[key]);
  return getAdminDb().runTransaction(async tx => {
    const [stored, profile, booking] = await Promise.all([tx.get(learningRef(principal.uid)), tx.get(userRef(principal.uid)), options.requireEmpty ? tx.get(getAdminDb().collection("demo_live_classes").doc(principal.uid)) : Promise.resolve(null)]);
    if (!profile.exists || !["active", "pending"].includes(accountStatus(profile.data()?.accountStatus))) throw new RequestAuthError("Seu acesso à prática está indisponível. Fale com o professor.", 403);
    const previous = learningFromData(stored.data());
    if (options.requireEmpty && (previous.revision !== 0 || previous.lessonSnapshot != null || previous.demoSnapshot !== null || previous.studySnapshot !== null || booking?.exists)) throw new RequestAuthError("Esta conta já tem um percurso. Seu progresso atual foi preservado; o percurso deste navegador não foi importado.", 409);
    if (previous.revision !== body.revision) throw new RequestAuthError("Seu progresso foi reiniciado. Atualize o painel antes de continuar.", 409);
    if (previous.saveVersion !== body.saveVersion) {
      // A retry after a lost response is harmless only for the immediately preceding identical write.
      if (previous.saveVersion === Number(body.saveVersion) + 1 && samePatch(previous)) return { learning: previous };
      throw new LearningConflictError();
    }
    if (samePatch(previous)) return { learning: previous };
    const at = new Date().toISOString();
    const next = learningFromData({ ...previous, ...patch, saveVersion: previous.saveVersion + 1, updatedAt: at });
    const lessonCompleted = "lessonSnapshot" in patch && completedLesson(next.lessonSnapshot ?? null) && !completedLesson(previous.lessonSnapshot ?? null);
    tx.set(learningRef(principal.uid), { ...next, priorLiveClassCredit: priorLiveClassCredit(stored.data()) });
    const events: string[] = [];
    if (next.lessonSnapshot && !previous.lessonSnapshot) events.push("Aula 1 iniciada: Eu, você, nós, eles");
    if (next.studyCompleted > previous.studyCompleted) events.push(`Aula 1: ${next.studyCompleted} de ${next.studyTotal} etapas concluídas`);
    if (lessonCompleted) events.push("Aula 1 concluída: Eu, você, nós, eles");
    for (const title of previous.testMode ? [] : events) tx.create(studentActivityRef(principal.uid).doc(), { kind: "learning", title, at });
    return { learning: next };
  });
}

/** Explicit guest continuation, guarded atomically against overwriting any saved account journey. */
export async function importGuestLearning(principal: RequestPrincipal, body: Record<string, unknown>) {
  if (body.revision !== 0 || (!body.demoSnapshot && !body.studySnapshot && !body.lessonSnapshot)) throw new RequestPayloadError("Escolha um percurso válido deste navegador para salvar na sua conta.");
  await consumeRateLimit({ namespace: "guest-learning-import", identifier: principal.uid, limit: 5, windowMs: 3_600_000 });
  return saveLearning(principal, body, { requireEmpty: true });
}

export async function createConversation(principal: RequestPrincipal, body: Record<string, unknown>) {
  assertOnlyKeys(body, ["subject", "body", "learningRevision", "requestId"]);
  const subject = textField(body.subject, "Assunto", 160);
  const message = textField(body.body, "Mensagem", 4000);
  const requestId = messageRequestId(principal, body.requestId);
  const evaluation = subject === "Avaliação da Aula 1" || subject === "Avaliação da conversa da cafeteria";
  const testOwner = isTestOwnerUid(principal.uid);
  if (testOwner) await requireTestOwner(principal);
  if ((evaluation || testOwner) && (!Number.isSafeInteger(body.learningRevision) || Number(body.learningRevision)<0)) throw new RequestPayloadError("Atualize a conversa antes de enviar.");
  await consumeRateLimit({ namespace: "teacher-contact", identifier: principal.uid, limit: 20, windowMs: 60 * 60 * 1000 });
  const profile = (await userRef(principal.uid).get()).data() || {};
  const at = new Date().toISOString(), collection = conversationsRef();
  const ref = requestId ? collection.doc(requestId) : collection.doc();
  const name = typeof profile.name === "string" ? profile.name : principal.email || "Aluno";
  const conversation: Omit<TeacherConversation, "id"> = { userId: principal.uid, userName: name, userEmail: principal.email || "", subject, status: "open", createdAt: at, updatedAt: at, messages: [{ id: ref.id, authorId: principal.uid, authorName: name, role: "student", body: message, at }] };
  const write = (batch: FirebaseFirestore.WriteBatch | FirebaseFirestore.Transaction) => {
    batch.create(ref, conversation);
    updateConversationFeed(batch);
    batch.create(studentActivityRef(principal.uid).doc(), { kind: "contact", title: `Mensagem enviada ao professor: ${subject}`, at });
    return writeOperationalNotifications(batch, [{ kind: "student_message", userId: principal.uid, userName: name, userEmail: principal.email || "", occurredAt: at, entityId: ref.id }]);
  };
  // The owner's ordinary messages must serialize against Apagar tudo too. A
  // message started on an old device must never recreate the cleared journey.
  const created = { id: ref.id, ...conversation, unread: 0 };
  if (!evaluation && !testOwner && !requestId) {
    const batch = getAdminDb().batch();
    const ids = write(batch);
    await batch.commit();
    scheduleOperationalNotifications(ids);
    return { conversation: created };
  }
  const result = await getAdminDb().runTransaction(async tx => {
    const [saved, duplicate] = await Promise.all([
      evaluation || testOwner ? tx.get(learningRef(principal.uid)) : null,
      requestId ? tx.get(ref) : null,
    ]);
    if (saved) {
      const learning = learningFromData(saved.data());
      if (learning.revision !== body.learningRevision || (evaluation && learning.testMode)) throw new RequestAuthError("Percurso alterado ou avaliação de teste: mensagem não enviada. Atualize antes de continuar.", 409);
    }
    const data = duplicate?.data();
    if (data) {
      const previous = conversationFromData(ref.id, data);
      if (previous.userId !== principal.uid || previous.subject !== subject || previous.messages[0]?.body !== message) throw new RequestAuthError("Este identificador já foi usado em outro envio.", 409);
      return { conversation: conversationForViewer(previous, data, principal.uid, false), ids: [] };
    }
    return { conversation: created, ids: write(tx) };
  });
  scheduleOperationalNotifications(result.ids);
  return { conversation: result.conversation };
}

export async function appendConversationMessage(principal: RequestPrincipal, id: string, body: Record<string, unknown>, manager = false) {
  if (!/^[\w-]{1,128}$/.test(id)) throw new RequestPayloadError("Conversa inválida.");
  assertOnlyKeys(body, manager ? ["body", "status", "requestId"] : ["body", "requestId"]);
  const text = textField(body.body, "Mensagem", 4000);
  const requestId = messageRequestId(principal, body.requestId);
  if (manager && body.status !== undefined && body.status !== "answered" && body.status !== "closed") throw new RequestPayloadError("Status da conversa inválido.");
  await consumeRateLimit({ namespace: "teacher-messages", identifier: principal.uid, limit: 60, windowMs: 60 * 60 * 1000 });
  const profile = (await userRef(principal.uid).get()).data() || {};
  const name = typeof profile.name === "string" ? profile.name : principal.email || (manager ? "Professor" : "Aluno");
  const result = await getAdminDb().runTransaction(async tx => {
    const ref = conversationsRef().doc(id), stored = await tx.get(ref);
    if (!stored.exists) throw new RequestAuthError("Conversa não encontrada.", 404);
    const data = stored.data()!;
    const previous = conversationFromData(stored.id, data);
    if (!manager && previous.userId !== principal.uid) throw new RequestAuthError("Conversa não encontrada.", 404);
    const duplicate = requestId && previous.messages.find(message => message.id === requestId);
    if (duplicate) {
      if (duplicate.authorId !== principal.uid || duplicate.body !== text || duplicate.role !== (manager ? "manager" : "student")) throw new RequestAuthError("Este identificador já foi usado em outro envio.", 409);
      return { conversation: conversationForViewer(previous, data, principal.uid, manager), notificationIds: [] };
    }
    if (!manager && previous.status === "closed") throw new RequestAuthError("Esta conversa foi encerrada. Inicie uma nova mensagem.", 409);
    if (previous.messages.length >= 100) throw new RequestAuthError("Esta conversa atingiu o limite de mensagens. Inicie uma nova conversa.", 409);
    const at = new Date().toISOString();
    const message: TeacherMessage = { id: requestId ?? studentActivityRef(previous.userId).doc().id, authorId: principal.uid, authorName: name, role: manager ? "manager" : "student", body: text, at };
    const next = { ...previous, messages: [...previous.messages, message], status: manager ? body.status === "closed" ? "closed" as const : "answered" as const : "open" as const, updatedAt: at };
    if (Buffer.byteLength(JSON.stringify(next), "utf8") > 750_000) throw new RequestAuthError("Esta conversa atingiu o limite de tamanho. Inicie uma nova conversa.", 409);
    tx.update(ref, { messages: next.messages, status: next.status, updatedAt: at });
    updateConversationFeed(tx);
    tx.create(studentActivityRef(previous.userId).doc(), { kind: "contact", title: manager ? `Professor respondeu: ${previous.subject}` : `Mensagem enviada: ${previous.subject}`, at });
    if (manager) tx.create(getAdminDb().collection("management_activity").doc(), { userId: previous.userId, name: previous.userName, actorId: principal.uid, actorName: name, description: `Resposta ao aluno: ${previous.subject}`, at });
    const notificationIds = manager ? [] : writeOperationalNotifications(tx, [{ kind: "student_message", userId: principal.uid, userName: name, userEmail: principal.email || "", occurredAt: at, entityId: `${id}:${message.id}` }]);
    return { conversation: conversationForViewer(next, data, principal.uid, manager), notificationIds };
  });
  scheduleOperationalNotifications(result.notificationIds);
  return { conversation: result.conversation };
}
