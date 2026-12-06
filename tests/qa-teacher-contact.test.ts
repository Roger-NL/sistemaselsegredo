// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TeacherConversation } from "@/contracts/workspace";

const mocks = vi.hoisted(() => ({ sendMessage: vi.fn(), refreshConversations: vi.fn(async () => {}), markConversationRead: vi.fn(async () => {}) }));
vi.mock("@/features/dashboard/workspace-store", () => ({ studentWorkspace: mocks }));
import { TeacherContact } from "@/features/dashboard/StudentSections";
import { OPEN_TEACHER_CONVERSATION_EVENT } from "@/features/dashboard/next-step";
import { TeacherInbox } from "@/features/admin/TeacherInbox";

let root: Root;
let container: HTMLElement;
const observers: ReadObserver[] = [];
class ReadObserver {
  targets = new Set<Element>();
  constructor(private callback: IntersectionObserverCallback) { observers.push(this); }
  observe(target: Element) { this.targets.add(target); }
  unobserve(target: Element) { this.targets.delete(target); }
  disconnect() { this.targets.clear(); }
  report(target: Element, isIntersecting: boolean) {
    this.callback([{ target, isIntersecting, intersectionRatio: isIntersecting ? 1 : 0 } as IntersectionObserverEntry],
      this as unknown as IntersectionObserver);
  }
}
async function reportMessageVisibility(id: string, isIntersecting: boolean) {
  const message = container.querySelector(`[data-message-id="${id}"]`)!;
  const observer = observers.findLast(item => item.targets.has(message));
  if (!observer) throw new Error(`Mensagem não está sendo observada: ${id}`);
  await act(async () => observer.report(message, isIntersecting));
}
const conversation = (id: string, status: TeacherConversation["status"]): TeacherConversation => ({
  id, userId: "student", userName: "", userEmail: "", subject: `Assunto ${id}`, status,
  createdAt: "2026-11-01T12:00:00Z", updatedAt: "2026-11-01T12:00:00Z", messages: [],
});
const threads = [conversation("aberta", "answered"), conversation("encerrada", "closed")];
async function render(disabled = false) {
  await act(async () => root.render(createElement(TeacherContact, { conversations: threads, disabled })));
}
function button(text: string): HTMLButtonElement {
  const found = [...container.querySelectorAll("button")].find(item => item.textContent?.includes(text));
  if (!found) throw new Error(`Botão ausente: ${text}`);
  return found;
}
async function type(name: string, value: string) {
  const field = container.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${name}"]`)!;
  const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(field, value);
  await act(async () => field.dispatchEvent(new Event("input", { bubbles: true })));
}
async function click(text: string) { await act(async () => button(text).click()); }
async function submit() { await act(async () => container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))); }

beforeEach(() => {
  vi.clearAllMocks(); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  observers.length = 0;
  vi.stubGlobal("IntersectionObserver", ReadObserver);
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("contato com professor — interações", () => {
  it("exige assunto e mensagem não vazios, e não envia quando desabilitado", async () => {
    await render();
    expect(button("Enviar mensagem").disabled).toBe(true);
    await type("subject", "  Dúvida  "); await type("body", "   ");
    expect(button("Enviar mensagem").disabled).toBe(true);
    await submit(); expect(mocks.sendMessage).not.toHaveBeenCalled();
    await type("body", " Olá "); expect(button("Enviar mensagem").disabled).toBe(false);
    await render(true); await submit(); expect(mocks.sendMessage).not.toHaveBeenCalled();
  });
  it("preserva rascunho após falha e envia uma única vez na tentativa seguinte", async () => {
    mocks.sendMessage.mockRejectedValueOnce(new Error("Conexão indisponível"));
    await render(); await type("subject", "  Dúvida  "); await type("body", "  Preciso de ajuda  ");
    await submit();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("Conexão indisponível");
    expect(container.querySelector<HTMLInputElement>('[name="subject"]')!.value).toBe("  Dúvida  ");
    expect(container.querySelector<HTMLTextAreaElement>('[name="body"]')!.value).toBe("  Preciso de ajuda  ");
    let resolve!: (value: TeacherConversation) => void;
    mocks.sendMessage.mockReturnValueOnce(new Promise<TeacherConversation>(done => { resolve = done; }));
    await submit();
    const requestId = mocks.sendMessage.mock.calls[0][3];
    expect(requestId).toEqual(expect.any(String));
    expect(mocks.sendMessage).toHaveBeenLastCalledWith("Dúvida", "Preciso de ajuda", undefined, requestId, undefined);
    expect(button("Enviando").matches(":disabled")).toBe(true);
    await submit(); await click("Assunto aberta");
    expect(mocks.sendMessage).toHaveBeenCalledTimes(2);
    expect(container.querySelector('[name="subject"]')).not.toBeNull();
    await act(async () => resolve(threads[0]));
    expect(container.querySelector('[role="status"]')?.textContent).toContain("Mensagem enviada");
    expect(container.querySelector<HTMLTextAreaElement>('[name="body"]')!.value).toBe("");
    expect(container.querySelector('[name="subject"]')).toBeNull();
  });
  it("responde à conversa selecionada e impede resposta em conversa encerrada", async () => {
    mocks.sendMessage.mockResolvedValue(threads[0]);
    await render(); await click("Assunto aberta"); await type("body", " Obrigada "); await submit();
    expect(mocks.sendMessage).toHaveBeenCalledWith("", "Obrigada", "aberta", expect.any(String), undefined);
    await click("Assunto encerrada");
    expect(container.querySelector("form")).toBeNull();
    expect(container.textContent).toContain("Esta conversa foi encerrada");
    await click("Nova conversa");
    expect(container.querySelector<HTMLInputElement>('[name="subject"]')!.value).toBe("");
  });
  it("abre somente uma conversa existente pelo atalho do painel", async () => {
    await render(); await type("subject", "Rascunho");
    await act(async () => window.dispatchEvent(new CustomEvent(OPEN_TEACHER_CONVERSATION_EVENT, { detail: "inexistente" })));
    expect(container.querySelector<HTMLInputElement>('[name="subject"]')!.value).toBe("Rascunho");
    await act(async () => window.dispatchEvent(new CustomEvent(OPEN_TEACHER_CONVERSATION_EVENT, { detail: "aberta" })));
    expect(container.querySelector('[name="subject"]')).toBeNull();
    expect(container.textContent).toContain("Assunto aberta");
  });
  it("preserva o rascunho quando a conversa selecionada é aberta de novo", async () => {
    await render();
    await click("Assunto aberta");
    await type("body", "Minha resposta ainda não enviada.");
    await click("Assunto aberta");
    const body = container.querySelector<HTMLTextAreaElement>('[name="body"]')!;
    expect(body.value).toBe("Minha resposta ainda não enviada.");
    await act(async () => window.dispatchEvent(new CustomEvent(OPEN_TEACHER_CONVERSATION_EVENT, { detail: "aberta" })));
    expect(body.value).toBe("Minha resposta ainda não enviada.");
    expect(mocks.sendMessage).not.toHaveBeenCalled();
  });
  it("marca a resposta exibida como lida e consulta mensagens apenas na aba visível", async () => {
    vi.useFakeTimers();
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    const thread = { ...threads[0], unread: 1, messages: [{ id: "reply", role: "manager" as const, authorId: "manager", authorName: "Professor", body: "Resposta recebida", at: threads[0].updatedAt }] };
    await act(async () => root.render(createElement(TeacherContact, { conversations: [thread], accountId: "student", disabled: false })));
    expect(mocks.refreshConversations).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain("1 nova mensagem");
    await click("Assunto aberta");
    expect(container.textContent).toContain("Resposta recebida");
    await reportMessageVisibility("reply", false);
    expect(mocks.markConversationRead).not.toHaveBeenCalled();
    visibility.mockReturnValue("hidden");
    await reportMessageVisibility("reply", true);
    expect(mocks.markConversationRead).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTimeAsync(5_000));
    expect(mocks.refreshConversations).toHaveBeenCalledTimes(1);
    visibility.mockReturnValue("visible");
    await act(async () => document.dispatchEvent(new Event("visibilitychange")));
    await reportMessageVisibility("reply", true);
    expect(mocks.markConversationRead).toHaveBeenCalledWith(thread.id, "reply", "student");
    expect(mocks.refreshConversations).toHaveBeenCalledTimes(2);
  });
  it("não marca respostas anteriores que ficaram fora do trecho visível", async () => {
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    const reply = { role: "manager" as const, authorId: "manager", authorName: "Professor", body: "Resposta recebida", at: threads[0].updatedAt };
    const thread = { ...threads[0], unread: 2, messages: [{ ...reply, id: "first" }, { ...reply, id: "last" }] };
    await act(async () => root.render(createElement(TeacherContact, { conversations: [thread], accountId: "student", disabled: false })));
    await click("Assunto aberta");
    await reportMessageVisibility("last", true);
    expect(mocks.markConversationRead).not.toHaveBeenCalled();
    await reportMessageVisibility("first", true);
    expect(mocks.markConversationRead).toHaveBeenCalledExactlyOnceWith(thread.id, "last", "student");
  });
  it("recebe uma mensagem na caixa da ADM e publica a resposta sem depender da atualização geral", async () => {
    const thread = { ...conversation("aluno", "open"), unread: 1, messages: [{ id: "question", role: "student" as const, authorId: "student", authorName: "Aluno", body: "Ainda tenho dúvida", at: threads[0].updatedAt }] };
    const answered = { ...thread, unread: 0, status: "answered", messages: [...thread.messages, { ...thread.messages[0], id: "answer", role: "manager", body: "Posso ajudar" }] };
    const refresh = vi.fn(async () => { throw Error("Atualização geral indisponível"); });
    const fetcher = vi.fn(async (_url: string, request?: RequestInit) => Response.json(request?.method === "PATCH"
      ? { conversation: { ...thread, unread: 0 } } : request?.method === "POST" ? { conversation: answered }
        : { accountId: "manager", cursor: "current", conversations: [thread] }));
    vi.stubGlobal("fetch", fetcher);
    await act(async () => root.render(createElement(TeacherInbox, { conversations: [], accountId: "manager", userId: "student", onUpdated: refresh })));
    expect(fetcher).toHaveBeenCalledWith("/api/admin/conversations?userId=student", expect.anything());
    await click("Assunto aluno");
    expect(fetcher).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ method: "PATCH" }));
    await reportMessageVisibility("question", true);
    expect(fetcher).toHaveBeenCalledWith("/api/admin/conversations/aluno/messages", expect.objectContaining({ method: "PATCH", body: JSON.stringify({ through: "question" }) }));
    const textarea = container.querySelector("textarea")!;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(textarea, "Posso ajudar");
    await act(async () => textarea.dispatchEvent(new Event("input", { bubbles: true })));
    await submit();
    expect(refresh).toHaveBeenCalledOnce();
    expect(container.querySelector(".admin-message-list")?.textContent).toContain("Posso ajudar");
    expect(container.textContent).toContain("Resposta enviada ao painel do aluno.");
    expect(container.querySelector(".admin-inbox-unread")).toBeNull();
  });
});
