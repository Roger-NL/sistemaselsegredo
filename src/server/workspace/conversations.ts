import "server-only";
import { createHash, randomUUID } from "node:crypto";
import type { TeacherConversation, TeacherConversationFeed, TeacherConversationPoll } from "@/contracts/workspace";
import type { RequestPrincipal } from "@/server/auth/principal";
import { RequestAuthError } from "@/server/auth/request-auth";
import { getAdminDb } from "@/server/firebase";
import { RequestPayloadError, assertOnlyKeys } from "@/server/http/request";
import { conversationFromData } from "./validation";

export const conversationsRef = () => getAdminDb().collection("teacher_conversations");
const feedRef = () => getAdminDb().collection("settings").doc("teacher_conversations_feed");
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const readerKey = (uid: string, manager: boolean) => hash(JSON.stringify([uid, manager]));
const conversationKey = /^[\w-]{1,128}$/;

/** Change the cursor in the same commit that changes the inbox. */
export function updateConversationFeed(write: { set(ref: ReturnType<typeof feedRef>, data: { version: string }): unknown }) {
  write.set(feedRef(), { version: randomUUID() });
}

function validateOwnerFilter(userId?: string) {
  if (userId !== undefined && (userId.length < 1 || userId.length > 128)) throw new RequestPayloadError("Aluno inválido.");
}

export function messageRequestId(principal: RequestPrincipal, value: unknown) {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !/^[\w-]{16,96}$/.test(value)) throw new RequestPayloadError("Identificador de envio inválido.");
  return `msg-${hash(JSON.stringify([principal.uid, value]))}`;
}

function readers(data: Record<string, unknown>): Record<string, string> {
  const value = data.readBy;
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, string> : {};
}

function readPosition(conversation: TeacherConversation, marker: string | undefined, uid: string, manager: boolean) {
  const role = manager ? "manager" : "student";
  return Math.max(conversation.messages.findIndex(message => message.id === marker), conversation.messages.findLastIndex(message => message.role === role && message.authorId === uid));
}

export function conversationForViewer(conversation: TeacherConversation, data: Record<string, unknown>, uid: string, manager: boolean): TeacherConversation {
  const marker = readers(data)[readerKey(uid, manager)];
  const position = readPosition(conversation, marker, uid, manager);
  const role = manager ? "student" : "manager";
  return { ...conversation, unread: conversation.messages.slice(position + 1).filter(message => message.role === role).length };
}

export async function listConversations(principal: RequestPrincipal, manager = false, userId?: string): Promise<TeacherConversationFeed> {
  validateOwnerFilter(userId);
  const owner = manager ? userId : principal.uid;
  const base = conversationsRef();
  const snapshot = await (owner ? base.where("userId", "==", owner) : base).get();
  const conversations = snapshot.docs.map(doc => conversationForViewer(conversationFromData(doc.id, doc.data()), doc.data(), principal.uid, manager));
  return { accountId: principal.uid, conversations: conversations.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) };
}

export async function pollConversations(principal: RequestPrincipal, cursor: string | null, manager = false, userId?: string): Promise<TeacherConversationPoll> {
  validateOwnerFilter(userId);
  // Keep the student's poll scoped to their own conversations so work by other
  // students does not trigger a response or reveal any change to that view.
  if (!manager) {
    const { accountId, conversations } = await listConversations(principal);
    const current = hash(JSON.stringify([accountId, conversations.map(item =>
      [item.id, item.updatedAt, item.messages.at(-1)?.id, item.status, item.unread])]));
    return { accountId, cursor: current, ...(current !== cursor && { conversations }) };
  }
  // Read the version first. A write racing the list lookup invalidates this
  // cursor on the next poll even if the lookup has already seen that write.
  const version = (await feedRef().get()).data()?.version ?? null;
  const current = hash(JSON.stringify(["admin-inbox", principal.uid, userId, version]));
  if (current === cursor) return { accountId: principal.uid, cursor: current };
  return { ...await listConversations(principal, true, userId), cursor: current };
}

export async function markConversationRead(principal: RequestPrincipal, id: string, body: Record<string, unknown>, manager = false) {
  assertOnlyKeys(body, ["through"]);
  if (!conversationKey.test(id) || typeof body.through !== "string" || !conversationKey.test(body.through)) throw new RequestPayloadError("Conversa ou mensagem inválida.");
  const through = body.through;
  const ref = conversationsRef().doc(id);
  const viewer = readerKey(principal.uid, manager);
  return getAdminDb().runTransaction(async tx => {
    const stored = await tx.get(ref);
    const data = stored.data();
    if (!data || (!manager && data.userId !== principal.uid)) throw new RequestAuthError("Conversa não encontrada.", 404);
    const conversation = conversationFromData(stored.id, data);
    const position = conversation.messages.findIndex(message => message.id === through && message.role === (manager ? "student" : "manager"));
    if (position < 0) throw new RequestAuthError("Mensagem não encontrada.", 404);
    const readBy = readers(data);
    if (position <= readPosition(conversation, readBy[viewer], principal.uid, manager)) return { conversation: conversationForViewer(conversation, data, principal.uid, manager) };
    const next = { ...readBy, [viewer]: through };
    tx.update(ref, { readBy: next });
    if (manager) updateConversationFeed(tx);
    return { conversation: conversationForViewer(conversation, { readBy: next }, principal.uid, manager) };
  });
}
