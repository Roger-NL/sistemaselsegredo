// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StudentWorkspace } from "@/contracts/workspace";
import type { LiveClassAvailability, LiveClassBooking } from "@/contracts/live-class";
const mocks = vi.hoisted(() => ({ flush: vi.fn(), refresh: vi.fn(), getSnapshot: vi.fn() }));
const reading = vi.hoisted(() => ({ flush: vi.fn(), hasPending: vi.fn() }));
vi.mock("@/features/dashboard/workspace-store", () => ({ studentWorkspace: mocks }));
vi.mock("@/features/first-day/first-day-account-store", () => ({
  flushFirstDayReading: reading.flush,
  hasPendingFirstDayReading: reading.hasPending,
}));
import { StudentLiveClass } from "@/features/live-class/StudentLiveClass";
const workspace = { account: { id: "qa-student", status: "active" }, learning: { studyCompleted: 0, studyTotal: 49, lessonSnapshot: null } } as StudentWorkspace;
const availability: LiveClassAvailability = { userId: "qa-student", eligible: true, completed: 36, total: 36, month: "2026-11", timezone: "Europe/Lisbon", booking: null, slots: [
  { start: "2026-11-12T10:00:00Z", end: "2026-11-12T11:00:00Z", day: "2026-11-12", time: "10:00" },
  { start: "2026-11-13T11:00:00Z", end: "2026-11-13T12:00:00Z", day: "2026-11-13", time: "11:00" },
] };
const booking = { id: "booking", userId: "qa-student", status: "pending", start: "2026-11-13T11:00:00Z", timezone: "Europe/Lisbon", reason: "", meetingUrl: "" } as LiveClassBooking;
let root: Root, container: HTMLElement, fetchMock: ReturnType<typeof vi.fn>;
const response = (value: unknown, ok = true) => ({ ok, json: async () => value });
const find = (text: string) => [...container.querySelectorAll("button")].find(item => item.textContent?.includes(text))!;
async function click(button: HTMLButtonElement) { await act(async () => button.click()); }
beforeEach(() => {
  vi.clearAllMocks(); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  fetchMock = vi.fn().mockResolvedValue(response(availability)); vi.stubGlobal("fetch", fetchMock);
  reading.flush.mockReset().mockResolvedValue(undefined);
  reading.hasPending.mockReset().mockReturnValue(false);
  mocks.flush.mockResolvedValue(undefined); mocks.refresh.mockResolvedValue(undefined); mocks.getSnapshot.mockReturnValue({ workspace });
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals(); });
async function mount() { await act(async () => root.render(createElement(StudentLiveClass, { workspace, disabled: false }))); }
describe("agenda — controles do aluno", () => {
  it("abre a agenda no painel e mostra o pedido pendente após solicitar um horário", async () => {
    const onCloseDashboard = vi.fn();
    await act(async () => root.render(createElement(StudentLiveClass, { workspace, disabled: false, onCloseDashboard })));
    const dialog = container.querySelector("dialog")!;
    expect(dialog.open).toBe(true);
    expect(dialog.textContent).toContain("Vamos marcar?");
    await click(container.querySelector<HTMLButtonElement>('[aria-label="Dia 13"]')!);
    await click(find("11:00"));
    fetchMock.mockResolvedValueOnce(response({ booking }));
    await click(find("Solicitar este horário"));
    expect(dialog.open).toBe(true);
    expect(dialog.textContent).toContain("Aguardando confirmação");
    expect(dialog.textContent).not.toContain("Solicitar este horário");
    expect(dialog.querySelector('a[target="_blank"]')).toBeNull();
    expect(onCloseDashboard).not.toHaveBeenCalled();
  });
  it("limpa a escolha ao trocar de dia e envia o horário escolhido apenas após flush", async () => {
    await mount(); await click(find("Agendar minha aula"));
    expect(find("Solicitar este horário").disabled).toBe(true);
    await click(find("10:00")); expect(find("Solicitar este horário").disabled).toBe(false);
    await click(container.querySelector<HTMLButtonElement>('[aria-label="Dia 13"]')!);
    expect(find("Solicitar este horário").disabled).toBe(true);
    await click(find("11:00"));
    fetchMock.mockResolvedValueOnce(response({ booking }));
    await click(find("Solicitar este horário"));
    expect(mocks.flush).toHaveBeenCalledOnce();
    const post = fetchMock.mock.calls.find(([, options]) => options?.method === "POST")!;
    expect(post[0]).toBe("/api/student/live-class");
    expect(post[1].headers["X-Workspace-Uid"]).toBe("qa-student");
    expect(JSON.parse(post[1].body)).toEqual({ start: "2026-11-13T11:00:00Z" });
    expect(mocks.flush.mock.invocationCallOrder[0]).toBeLessThan(fetchMock.mock.invocationCallOrder.at(-1)!);
    expect(container.querySelector('[role="status"]')?.textContent).toContain("Pedido enviado");
    expect(container.querySelector("dialog")!.open).toBe(false);
    expect(find("Pedido enviado").disabled).toBe(true);
  });
  it("mantém a escolha e oferece nova tentativa se a reserva falhar", async () => {
    await mount(); await click(find("Agendar minha aula")); await click(find("10:00"));
    fetchMock.mockResolvedValueOnce(response({ error: "Horário indisponível" }, false));
    await click(find("Solicitar este horário"));
    expect(container.querySelector("dialog")!.open).toBe(true);
    expect(container.querySelector("dialog")!.textContent).toContain("Horário indisponível");
    expect(find("Solicitar este horário").disabled).toBe(false);
    expect(container.querySelector('[role="status"]')).toBeNull();
  });
  it("recusa disponibilidade de outra conta e não habilita a agenda", async () => {
    fetchMock.mockResolvedValue(response({ ...availability, userId: "outra-conta" }));
    await mount();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("conta conectada mudou");
    expect(find("Agendar minha aula").disabled).toBe(true);
  });
  it("consulta e solicita pelo servidor quando o progresso local está em conflito", async () => {
    reading.hasPending.mockReturnValue(true);
    reading.flush.mockRejectedValue(new Error("Abra o First Day para escolher qual percurso deseja usar."));
    await mount();
    await click(find("Agendar minha aula"));
    await click(find("10:00"));
    fetchMock.mockResolvedValueOnce(response({ booking }));
    await click(find("Solicitar este horário"));
    expect(fetchMock).toHaveBeenCalledWith("/api/student/live-class", expect.objectContaining({ method: "POST" }));
    expect(reading.flush).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Aguardando confirmação");
  });
  it("sincroniza uma conclusão local pendente e consulta a elegibilidade novamente", async () => {
    reading.hasPending.mockReturnValue(true);
    fetchMock.mockResolvedValueOnce(response({ ...availability, eligible: false, completed: 35, slots: [] }));
    await mount();
    expect(reading.flush).toHaveBeenCalledWith(workspace.account.id);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(find("Agendar minha aula").disabled).toBe(false);
  });
  it("mantém o bloqueio do servidor quando a conclusão ainda está em conflito", async () => {
    reading.hasPending.mockReturnValue(true);
    reading.flush.mockRejectedValue(new Error("Abra o First Day para escolher qual percurso deseja usar."));
    fetchMock.mockResolvedValue(response({ ...availability, eligible: false, completed: 35, slots: [] }));
    await mount();
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(reading.flush).toHaveBeenCalledWith(workspace.account.id);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("Abra o First Day");
    expect(find("Agendar minha aula").disabled).toBe(true);
  });
  it.each([false, true])("volta ao mês atual quando o mês selecionado vence (precisa repetir: %s)", async failFirstRefresh => {
    vi.useFakeTimers();
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    try {
      vi.setSystemTime(new Date("2026-11-30T12:00:00Z"));
      const rollover = new Date("2026-12-01T00:00:00Z");
      let failedRefresh = false;
      fetchMock.mockImplementation(async (path: string) => {
        const current = new Date() < rollover ? "2026-11" : "2026-12";
        const requested = new URL(path, "https://example.test").searchParams.get("month");
        if (requested && requested < current) return Response.json({ error: "Escolha um mês entre o atual e os próximos dois meses." }, { status: 400 });
        if (failFirstRefresh && !failedRefresh && !requested && current === "2026-12") {
          failedRefresh = true;
          return Response.json({ error: "Agenda temporariamente indisponível." }, { status: 503 });
        }
        return Response.json({ ...availability, month: requested ?? current, slots: [] });
      });
      await act(async () => root.render(createElement(StudentLiveClass, { workspace, disabled: false, onCloseDashboard: vi.fn() })));
      await click(container.querySelector<HTMLButtonElement>('[aria-label="Próximo mês"]')!);
      await click(container.querySelector<HTMLButtonElement>('[aria-label="Mês anterior"]')!);
      expect(fetchMock.mock.lastCall?.[0]).toBe("/api/student/live-class?month=2026-11");

      vi.setSystemTime(new Date("2026-12-01T00:01:00Z"));
      await act(async () => window.dispatchEvent(new Event("focus")));
      expect(fetchMock.mock.calls.slice(-2).map(([path]) => path)).toEqual([
        "/api/student/live-class?month=2026-11", "/api/student/live-class",
      ]);
      if (failFirstRefresh) {
        expect(container.querySelector('dialog [role="alert"]')?.textContent).toContain("Agenda temporariamente indisponível");
        await click(find("Tentar novamente"));
        expect(fetchMock.mock.lastCall?.[0]).toBe("/api/student/live-class");
      }
      const dialog = container.querySelector("dialog")!;
      expect(dialog.open).toBe(true);
      expect(dialog.querySelector(".live-class-month strong")?.textContent).toContain("dezembro de 2026");
      expect(dialog.querySelector<HTMLButtonElement>('[aria-label="Próximo mês"]')?.disabled).toBe(false);
      expect(dialog.querySelector('[role="alert"]')).toBeNull();
    } finally {
      visibility.mockRestore();
      vi.useRealTimers();
    }
  });
});
