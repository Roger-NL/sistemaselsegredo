// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FirstDayAccountReading } from "@/features/first-day/first-day-account";
import type { ChallengeAttempt } from "@/features/first-day/first-day-progress";
import type { StudentWorkspace } from "@/contracts/workspace";
import type { WorkspaceState } from "@/features/dashboard/workspace-store";

const mocks = vi.hoisted(() => ({ state: null as WorkspaceState | null,
  refresh: vi.fn(async () => {}), refreshConversations: vi.fn(async () => {}), markConversationRead: vi.fn(async () => {}),
  flush: vi.fn(async () => {}), clear: vi.fn(), replace: vi.fn(), routerRefresh: vi.fn(), logout: vi.fn(async () => {}) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: mocks.replace, refresh: mocks.routerRefresh }) }));
vi.mock("@/client/auth/service", () => ({ logout: mocks.logout }));
vi.mock("@/features/dashboard/use-student-workspace", () => ({ useStudentWorkspace: () => ({ ...mocks.state, refresh: mocks.refresh }) }));
vi.mock("@/features/dashboard/workspace-store", () => ({ studentWorkspace: { getSnapshot: () => mocks.state, flush: mocks.flush, reset: mocks.clear,
  refreshConversations: mocks.refreshConversations, markConversationRead: mocks.markConversationRead } }));
vi.mock("@/features/first-encounters/useLessonSounds", () => ({ useLessonSounds: () => ({ play: vi.fn(), muted: false, toggleMuted: vi.fn() }) }));
vi.mock("@/features/dashboard/LearningConflict", () => ({ LearningConflict: () => null }));
import { Dashboard } from "@/features/dashboard/Dashboard";
import { GuestLibrary } from "@/features/dashboard/GuestLibrary";
import { TeacherContact, TeacherThread } from "@/features/dashboard/TeacherContact";
import { pages } from "@/features/first-day/content";
import { getSequelSteps } from "@/features/first-day/sequel-content";

let root: Root, host: HTMLDivElement, accountReading: FirstDayAccountReading;
let revision = 0;
beforeEach(() => {
  accountReading = { uid: "student", revision: revision += 10, snapshot: null };
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); window.localStorage.clear();
  mocks.state = { status: "ready", generation: 1, saving: false, error: "", notice: "", workspace: { account: { id: "student", name: "Julia", email: "julia@example.com", status: "active", role: "student" }, learning: { revision: 0, saveVersion: 0, demoSnapshot: null, studySnapshot: null, lessonSnapshot: null, demoPercent: 0, studyCompleted: 0, studyTotal: 49, updatedAt: null }, activities: [], conversations: [], liveClass: null } };
  for (const fn of [mocks.refresh, mocks.flush, mocks.clear, mocks.replace, mocks.routerRefresh, mocks.logout]) fn.mockClear();
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value: function(this: HTMLDialogElement) { this.open = true; } });
  Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value: function(this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event("close")); } });
  window.history.replaceState(null, "", "/dashboard"); host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const mount = async () => { await act(async () => root.render(createElement(Dashboard, { account: { name: "Julia", email: "julia@example.com" }, accountReading }))); };
const button = (text: string) => [...host.querySelectorAll<HTMLButtonElement>("button")].find(button => button.textContent?.trim() === text)!;
const click = async (node: HTMLElement) => { expect(node).toBeTruthy(); await act(async () => node.click()); };
const tab = (hash: string) => host.querySelector<HTMLAnchorElement>(`nav[aria-label="Menu do BasedSpeak"] a[href='#${hash}']`)!;
const link = (text: string, scope: ParentNode = host) => [...scope.querySelectorAll<HTMLAnchorElement>("a")].find(anchor => anchor.textContent?.trim() === text);
const namedButton = (label: string) => host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
const selectedStory = () => host.querySelector('[aria-live="polite"] :is(h2,h3)')?.textContent;
const studyLink = (section: string) => host.querySelector<HTMLAnchorElement>(`main a[href='#${section}']`)!;
function mockAvailability() {
  const fetcher = vi.fn(async () => Response.json({
    userId: "student", timezone: "UTC", month: "2026-12", slots: [], eligible: false, booking: mocks.state?.workspace?.liveClass ?? null,
  }));
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

async function settlePanel() {
  await act(async () => { await vi.dynamicImportSettled(); });
}
async function typeName(text: string) { const input = host.querySelector<HTMLInputElement>('input[name="name"]')!; await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text); input.dispatchEvent(new InputEvent("input", { bubbles: true, data: text })); }); }

describe("the main account dashboard", () => {
  it("offers the four covers to a guest and preserves return destinations for private study tools", () => {
    const catalog = new DOMParser().parseFromString(renderToStaticMarkup(createElement(GuestLibrary)), "text/html");
    expect(link("Começar a ler", catalog)?.getAttribute("href")).toBe("/first-day");
    const carousel = catalog.querySelector('[aria-roledescription="carrossel"]')!;
    expect([...carousel.querySelectorAll("button")].map(item => item.getAttribute("aria-label"))).toEqual([
      "Reproduzir prévia de First Day", "Selecionar Um café, por favor", "Selecionar Do outro lado da rua", "Selecionar Um dia de chuva",
    ]);
    expect(carousel.querySelector("video")).toBeNull();
    for (const [label, hash] of [["Aula ao vivo", "aula-ao-vivo"], ["Conversas", "contato"]]) {
      const shortcut = [...catalog.querySelectorAll<HTMLAnchorElement>("main a")].find(anchor => anchor.querySelector("h3")?.textContent === label)!;
      const url = new URL(shortcut.getAttribute("href")!, "https://basedspeak.com");
      expect(url.pathname).toBe("/comecar");
      expect(url.searchParams.get("modo")).toBe("entrar");
      expect(url.searchParams.get("retorno")).toBe(hash);
    }
  });
  it("opens First Day at the saved point and has working account tabs", async () => {
    accountReading.snapshot = JSON.stringify({ pageId: "ana-introduces-herself", sound: true });
    localStorage.setItem("basedspeak:first-day:v1", JSON.stringify({ pageId: "close-the-door" }));
    mocks.state!.workspace!.activities = [{ id: "recent", kind: "practice", title: "Atividade registrada", at: "2026-11-23T12:00:00Z" }];
    mocks.state!.workspace!.learning.studyCompleted = 18;
    const availability = mockAvailability();
    await mount();
    const menu = host.querySelector("details")!;
    const trigger = menu.querySelector("summary")!;
    expect(menu.open).toBe(false);
    expect(link("Continuar leitura")?.getAttribute("href")).toBe("/first-day");
    await click(trigger);
    expect(menu.open).toBe(true);
    await click(tab("avanco")); expect(host.textContent).toContain("Página 4 de 36");
    expect(menu.open).toBe(false);
    expect(host.textContent).not.toContain("49 etapas");
    await click(tab("atividades")); expect(host.textContent).toContain("Atividade registrada");
    await click(tab("contato")); await settlePanel(); expect(button("Enviar mensagem")).toBeTruthy();
    await click(tab("aula-ao-vivo")); await settlePanel(); expect(host.querySelector("dialog[open]")?.textContent).toContain("Minha aula ao vivo");
    expect(availability).toHaveBeenCalledWith("/api/student/live-class", { cache: "no-store" });
  });
  it("cycles the carousel by arrow, keyboard and cover tap, with only available stories opening a lesson", async () => {
    await mount();
    const next = namedButton("Próxima história");
    const previous = namedButton("História anterior");
    expect(selectedStory()).toBe("First Day");
    await click(previous);
    expect(selectedStory()).toBe("Um dia de chuva");
    await click(next);
    expect(selectedStory()).toBe("First Day");

    const stage = host.querySelector('[aria-roledescription="carrossel"]')!;
    await act(async () => { stage.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })); });
    expect(selectedStory()).toBe("Um café, por favor");
    expect(link("Começar a ler")).toBeUndefined();
    await click(namedButton("Selecionar Do outro lado da rua"));
    expect(selectedStory()).toBe("Do outro lado da rua");
    await click(button("Em breve 3"));
    expect(selectedStory()).toBe("Do outro lado da rua");
    await click(next);
    await click(next);
    expect(selectedStory()).toBe("Um café, por favor");
    await click(button("Disponível 1"));
    expect(selectedStory()).toBe("First Day");
    expect(next.disabled).toBe(true);
    expect(previous.disabled).toBe(true);
    expect(link("Começar a ler")?.getAttribute("href")).toBe("/first-day");
  });

  it("turns one cover on a horizontal swipe and leaves vertical and cancelled gestures alone", async () => {
    await mount();
    const stage = host.querySelector<HTMLElement>('[aria-roledescription="carrossel"]')!;
    Object.defineProperty(stage, "setPointerCapture", { configurable: true, value: () => {} });
    const touch = (type: string, x: number, y: number) => stage.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, pointerType: "touch", clientX: x, clientY: y,
    }));
    await act(async () => { touch("pointerdown", 180, 100); touch("pointermove", 135, 164); touch("pointerup", 130, 175); });
    expect(selectedStory()).toBe("First Day");
    await act(async () => { touch("pointerdown", 180, 100); touch("pointermove", 120, 100); touch("pointercancel", 110, 100); });
    expect(selectedStory()).toBe("First Day");
    await act(async () => { touch("pointerdown", 180, 100); touch("pointermove", 120, 100); touch("pointerup", 100, 102); });
    expect(selectedStory()).toBe("Um café, por favor");
  });
  it("shows completed First Day in the public and account catalogs", async () => {
    const finalPage = pages.at(-1)!;
    if (!("edition" in finalPage)) throw new Error("Missing final challenge");
    const counts: Record<string, number> = {};
    const attempts: Record<string, ChallengeAttempt> = {};
    for (const page of pages) {
      if (page.kind === "Ação") counts[page.id] = page.words.length;
      else if ("edition" in page) counts[page.id] = getSequelSteps(page).length;
      else if (page.kind === "Desafio") {
        if (page.part === 1) attempts[page.id] = { placed: page.words.map((_, index) => index), result: "correct" };
        else {
          const round = page.rounds.length === 2 ? 1 : 0;
          attempts[page.id] = { round, placed: page.rounds[round]!.solution, result: "correct" };
        }
      }
    }
    const save = {
      pageId: finalPage.id, sequelActivityVersion: 2, partFiveChallengeVersion: 2, partTwoRequestVersion: 4,
      partFiveStoryVersion: 1, partFourRequestVersion: 1, counts, attempts,
    };
    localStorage.setItem("basedspeak:first-day:v1", JSON.stringify(save));
    await act(async () => root.render(createElement(GuestLibrary)));
    expect(link("Rever a aula")).toBeUndefined();

    localStorage.setItem("basedspeak:first-day:v1", JSON.stringify({ ...save, lessonFinished: true }));
    await act(async () => window.dispatchEvent(new Event("pageshow")));
    expect(host.textContent).toContain("Demo completa");
    expect(link("Rever a aula")?.getAttribute("href")).toBe("/first-day?rever=1");
    await mount();
    expect(link("Começar a ler")).toBeTruthy();
    accountReading = { ...accountReading, revision: accountReading.revision + 1, snapshot: JSON.stringify({ ...save, lessonFinished: true }) };
    await mount();
    expect(host.textContent).toContain("Demo completa");
    await click(tab("avanco"));
    expect(host.querySelector(".student-progress-card")?.textContent).toContain("Demo completa");
  });
  it("keeps the reading action while showing an actual booking and opening the teacher reply", async () => {
    mocks.state!.workspace!.liveClass = { id: "booking", userId: "student", studentName: "Julia", studentEmail: "julia@example.com", start: "2026-12-01T14:00:00Z", end: "2026-12-01T15:00:00Z", timezone: "UTC", status: "confirmed", revision: 1, createdAt: "2026-11-17", updatedAt: "2026-11-17", reason: "", meetingUrl: "" };
    mocks.state!.workspace!.conversations = [{ id: "reply", userId: "student", userName: "Julia", userEmail: "", subject: "Dúvida sobre can I", status: "answered", createdAt: "2026-11-17", updatedAt: "2026-11-17", messages: [{ id: "message", authorId: "teacher", authorName: "Professor", role: "manager", body: "Resposta real", at: "2026-11-17" }] }];
    mockAvailability();
    await mount();
    expect(link("Começar a ler")?.getAttribute("href")).toBe("/first-day");
    expect(studyLink("aula-ao-vivo").textContent).toContain("Aula confirmada");
    expect(studyLink("contato").textContent).toContain("Professor respondeu");
    await click(studyLink("aula-ao-vivo"));
    await settlePanel();
    expect(host.querySelector("dialog[open] time")?.getAttribute("datetime")).toBe("2026-12-01T14:00:00Z");
    const returned = new Promise<void>(resolve => window.addEventListener("hashchange", () => resolve(), { once: true }));
    await click(namedButton("Fechar agenda"));
    await act(async () => { await returned; });
    await click(studyLink("contato"));
    await settlePanel();
    expect(window.location.hash).toBe("#contato");
    expect(host.querySelector('[aria-label="Mensagens: Dúvida sobre can I"]')?.textContent).toContain("Resposta real");
    await click(link("Voltar à biblioteca")!);
    expect(selectedStory()).toBe("First Day");
  });
  it("does not show a booking for another account", async () => {
    mocks.state!.workspace!.liveClass = { userId: "other-student", status: "confirmed" } as StudentWorkspace["liveClass"];
    await mount();
    expect(studyLink("aula-ao-vivo").textContent).not.toContain("Aula confirmada");
  });
  it("shows a sent conversation waiting for a response in the library", async () => {
    const at = "2026-11-17T12:00:00Z";
    mocks.state!.workspace!.conversations = [{
      id: "sent", userId: "student", userName: "Julia", userEmail: "", subject: "Minha dúvida",
      status: "open", createdAt: at, updatedAt: at,
      messages: [{ id: "question", authorId: "student", authorName: "Julia", role: "student", body: "Uma pergunta", at }],
    }];
    await mount();
    expect(studyLink("contato").textContent).toContain("Aguardando resposta");
    await click(studyLink("contato"));
    await settlePanel();
    expect(host.querySelector(".student-messages")?.textContent).toContain("Uma pergunta");
  });
  it("opens a real account modal and saves a name with the current principal guard", async () => {
    const fetcher = vi.fn(async () => Response.json({ name: "Joana" })); vi.stubGlobal("fetch", fetcher); await mount();
    await click(button("Minha conta")); expect(host.querySelector<HTMLDialogElement>('[aria-labelledby="lesson-account-title"]')?.open).toBe(true);
    await typeName("Joana"); const form = host.querySelector<HTMLFormElement>('[aria-labelledby="lesson-account-title"] form')!;
    await act(async () => { form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    expect(fetcher).toHaveBeenCalledWith("/api/account/profile", expect.objectContaining({ method: "PATCH", headers: expect.objectContaining({ "X-Workspace-Uid": "student" }), body: JSON.stringify({ name: "Joana" }) }));
    expect(host.textContent).toContain("Nome atualizado."); expect(mocks.refresh).toHaveBeenCalled();
    expect(host.querySelector('a[href="/dashboard?painel=conta"]')).toBeNull();
  });
  it("invalidates the open profile draft when the signed-in account changes", async () => {
    const fetcher = vi.fn(async () => Response.json({ name: "Nome antigo" }));
    vi.stubGlobal("fetch", fetcher);
    await mount();
    await click(button("Minha conta"));
    await typeName("Nome antigo");
    const dialog = host.querySelector<HTMLDialogElement>('[aria-labelledby="lesson-account-title"]')!;
    const form = dialog.querySelector("form")!;
    mocks.state!.workspace!.account = { id: "another-student", name: "Novo aluno", email: "outro@example.com", status: "active", role: "student" };
    await mount();
    expect(dialog.open).toBe(false);
    expect(form.querySelector('input[name="name"]')).toHaveProperty("value", "");
    expect(form.querySelector('input[type="email"]')).toHaveProperty("value", "julia@example.com");
    await act(async () => { form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    expect(fetcher).not.toHaveBeenCalled();
    expect(mocks.routerRefresh).toHaveBeenCalled();
  });
  it("binds an in-flight deep-linked profile save to the original account and ignores its result after switching", async () => {
    let respond!: (response: Response) => void;
    const response = new Promise<Response>(resolve => { respond = resolve; });
    const fetcher = vi.fn(() => response);
    vi.stubGlobal("fetch", fetcher);
    window.history.replaceState(null, "", "/dashboard?painel=conta");
    await mount();
    const dialog = host.querySelector<HTMLDialogElement>('[aria-labelledby="lesson-account-title"]')!;
    expect(dialog.open).toBe(true);
    await typeName("Nome da outra sessão");
    const form = dialog.querySelector("form")!;
    await act(async () => { form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    expect(fetcher).toHaveBeenCalledWith("/api/account/profile", expect.objectContaining({ headers: expect.objectContaining({ "X-Workspace-Uid": "student" }) }));
    mocks.state!.workspace!.account = { id: "another-student", name: "Novo aluno", email: "outro@example.com", status: "active", role: "student" };
    await mount();
    await act(async () => respond(Response.json({ name: "Nome da outra sessão" })));
    expect(dialog.open).toBe(false);
    expect(host.textContent).not.toContain("Nome atualizado.");
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
  it("keeps the public reading available and account support reachable when the workspace has an error", async () => {
    mocks.state!.workspace!.account.status = "pending"; await mount(); expect(link("Começar a ler")?.getAttribute("href")).toBe("/first-day");
    mocks.state!.workspace!.account.status = "suspended"; mocks.state!.error = "Seu acesso à aula está indisponível.";
    await act(async () => root.render(createElement(Dashboard, { account: { name: "Julia", email: "julia@example.com" }, accountReading })));
    expect(link("Começar a ler")?.getAttribute("href")).toBe("/first-day"); expect(host.textContent).toContain(mocks.state!.error);
    await click(tab("contato")); await settlePanel(); expect(button("Enviar mensagem")).toBeTruthy();
  });
  it("reports account errors and restarts only the First Day reading on request", async () => {
    accountReading.snapshot = JSON.stringify({ pageId: "close-the-door", attempts: { "close-the-door": { placed: [0, 1, 2, 3, 4], result: "correct" } }, sound: true });
    localStorage.setItem("basedspeak:first-day:v1", JSON.stringify({ pageId: "meet-ana" }));
    const savedSnapshots: string[] = [];
    vi.stubGlobal("fetch", async (_url: string, req: RequestInit) => {
      const sent = JSON.parse(String(req.body));
      savedSnapshots.push(sent.snapshot);
      return Response.json({ uid: "student", revision: accountReading.revision + 1, snapshot: sent.snapshot });
    });
    mocks.state!.saving = true;
    await mount(); expect(host.textContent).toContain("Salvando seu avanço");
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    await click(button("Configurações")); await click(button("Recomeçar leitura"));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(savedSnapshots).toEqual([]);
    await click(button("Recomeçar leitura"));
    expect(JSON.parse(savedSnapshots[0])).toMatchObject({ pageId: null, attempts: {}, sound: true });
    expect(JSON.parse(localStorage.getItem("basedspeak:first-day:v1")!).pageId).toBe("meet-ana");
    expect(host.textContent).toContain("Leitura reiniciada na sua conta.");
    mocks.state!.saving = false; mocks.state!.error = "Não foi possível salvar";
    await mount(); expect(host.textContent).toContain(mocks.state!.error); expect(button("Tentar novamente")).toBeTruthy();
  });
  it("shows the exact final exercise folio and keeps account and anonymous reading separate", async () => {
    const last = pages.at(-1)!;
    accountReading.snapshot = JSON.stringify({ pageId: last.id, partFiveChallengeVersion: 2, sequelActivityVersion: 2, counts: { [last.id]: 3 } });
    await mount();
    expect(host.textContent).toContain("Página 35 de 36");
    await click(tab("avanco"));
    expect(host.querySelector(".student-progress-card")?.textContent).toContain("Página 35 de 36");
    expect(host.querySelector("progress")?.value).toBeLessThan(35);
    accountReading = { uid: "second-account", revision: 0, snapshot: null };
    await mount();
    expect(host.querySelector(".student-progress-card")?.textContent).toContain("Você ainda não começou");
  });
  it("imports guest reading into an empty account only after explicit confirmation", async () => {
    accountReading = { uid: "first-day-import-account", revision: 0, snapshot: null };
    mocks.state!.workspace!.account.id = accountReading.uid;
    localStorage.setItem("basedspeak:first-day:v1", JSON.stringify({ pageId: "ana-makes-room" }));
    const fetcher = vi.fn(async (_url: string, req: RequestInit) => {
      const { snapshot } = JSON.parse(String(req.body));
      return Response.json({ uid: accountReading.uid, revision: 1, snapshot });
    });
    vi.stubGlobal("fetch", fetcher);
    await mount();
    expect(link("Começar a ler")).toBeTruthy();
    await click(button("Minha conta")); await click(button("Salvar leitura na conta"));
    expect(host.textContent).toContain("julia@example.com?");
    expect(fetcher).not.toHaveBeenCalled();
    await click(button("Confirmar e salvar"));
    expect(fetcher).toHaveBeenCalledWith("/api/student/first-day", expect.objectContaining({
      method: "PUT", headers: expect.objectContaining({ "X-Workspace-Uid": accountReading.uid }),
    }));
    expect(link("Continuar leitura")).toBeTruthy();
    expect(localStorage.getItem("basedspeak:first-day:v1")).toBeNull();
  });
  it("signs out through the existing session endpoint without deleting the account", async () => {
    const fetcher = vi.fn(async () => new Response(null, { status: 204 })); vi.stubGlobal("fetch", fetcher); await mount(); await click(button("Minha conta")); await click(button("Sair da conta"));
    expect(mocks.flush).toHaveBeenCalledOnce(); expect(fetcher).toHaveBeenCalledWith("/api/auth/session", { method: "DELETE", credentials: "same-origin" });
    expect(mocks.clear).toHaveBeenCalledOnce(); expect(mocks.replace).toHaveBeenCalledWith("/dashboard"); expect(mocks.logout).toHaveBeenCalledOnce();
  });
  it("signs out with an unresolved First Day conflict and preserves its local draft", async () => {
    const snapshot = JSON.stringify({ pageId: "ana-introduces-herself", sound: true });
    const local = JSON.stringify({ pageId: "ana-makes-room", sound: true });
    accountReading = { uid: "qa-conflict-on-signout", revision: 3, snapshot };
    mocks.state!.workspace!.account.id = accountReading.uid;
    const key = `basedspeak:first-day:account:${accountReading.uid}`;
    sessionStorage.setItem(key, JSON.stringify({ revision: 2, snapshot: local }));
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method === "DELETE" ? new Response(null, { status: 204 }) : Response.json(accountReading));
    vi.stubGlobal("fetch", fetcher);
    await mount();
    await click(button("Minha conta"));
    expect(host.querySelector("dialog[open]")?.textContent).toContain("rascunho do First Day");
    await click(button("Sair da conta"));
    expect(fetcher).toHaveBeenCalledWith("/api/auth/session", { method: "DELETE", credentials: "same-origin" });
    expect(mocks.logout).toHaveBeenCalledOnce();
    expect(host.querySelector(".dashboard-form-error")).toBeNull();
    expect(JSON.parse(sessionStorage.getItem(key)!)).toMatchObject({ revision: 3, snapshot: local, conflict: true });
    sessionStorage.removeItem(key);
  });
  it("preserves teacher conversations and escapes message content", () => {
    const conversation = { id: "thread", userId: "student", userName: "Julia", userEmail: "", subject: "Dúvida real", status: "answered" as const, createdAt: "2026-11-01", updatedAt: "2026-11-02", messages: [{ id: "reply", authorId: "manager", authorName: "Professor", role: "manager" as const, body: "Resposta <script>alert(1)</script>", at: "2026-11-02" }] };
    const contact = renderToStaticMarkup(createElement(TeacherContact, { conversations: [conversation], disabled: false }));
    expect(contact).toContain("Dúvida real"); expect(contact).toContain("Enviar mensagem"); expect(contact).not.toContain("Mensagem enviada ao professor.");
    const thread = renderToStaticMarkup(createElement(TeacherThread, { conversation })); expect(thread).toContain("&lt;script&gt;"); expect(thread).not.toContain("<script>");
  });
});
