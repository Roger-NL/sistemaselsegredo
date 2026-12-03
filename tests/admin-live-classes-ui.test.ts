// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { LiveClassBooking } from "@/contracts/live-class";
import { LIVE_CLASS_REQUEST_ACTIVITY } from "@/contracts/live-class";
import type { Activity, AdminState, AdminUser } from "@/contracts/management";
import { AdminLiveClasses } from "@/features/live-class/AdminLiveClasses";
import { AdminOperationsOverview } from "@/features/admin/AdminOperationsOverview";

const at = "2026-10-15T12:30:00Z";
const booking = (id: string, status: LiveClassBooking["status"]): LiveClassBooking => ({
  id, userId: id, status, createdAt: at, updatedAt: at, timezone: "Europe/Lisbon",
  start: "2026-10-18T13:00:00Z", end: "2026-10-18T14:00:00Z", revision: 1, meetingUrl: "",
  reason: status === "cancelled" ? "Outro dia" : "", studentName: id, studentEmail: "",
});
const user = (id: string, liveClass: LiveClassBooking | null, canBookLiveClass: boolean): AdminUser => ({
  id, name: id, email: "", role: "student", status: "active", createdAt: at, lastLoginAt: null, progress: 0,
  demoPercent: 0, studyCompleted: 0, studyTotal: 36, loginResetAt: null, notes: "", conversation: null,
  lastLearningAt: null, canBookLiveClass, liveClass,
});

it("keeps the ready queue and agenda aligned for both first-time and returning eligible students", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const users = [
    user("Ana", null, true), user("Rafael", null, false),
    user("Léo", booking("Léo", "cancelled"), true), user("Joana", booking("Joana", "pending"), false),
    user("Inês", booking("Inês", "cancelled"), false),
    user("Maria", booking("Maria", "confirmed"), true), user("José", booking("José", "completed"), true),
  ];
  const activity: Activity[] = [{
    id: "cancellation", userId: "Léo", name: "Léo", description: "Agendamento cancelado: Outro dia", actorName: "Professor", at,
  }];
  const onUpdated = vi.fn(async () => {});
  const onUnbooked = vi.fn();
  const state: AdminState = { users, activity, conversations: [], updatedAt: at,
    currentAccount: { id: "manager", name: "Professor", email: "" } };
  const students = () => [...host.querySelectorAll("article h3")].map(title => title.textContent);
  async function pick(filter: string) {
    const button = [...host.querySelectorAll<HTMLButtonElement>("[aria-label='Estados da aula'] button")]
      .find(element => element.textContent?.startsWith(filter))!;
    await act(async () => button.click());
  }
  try {
    await act(async () => root.render(createElement(AdminOperationsOverview, {
      state, onUnbooked, onConversations: vi.fn(), onRequests: vi.fn(), onApprovals: vi.fn(), onUsers: vi.fn(), onSchedule: vi.fn(),
    })));
    const shortcut = [...host.querySelectorAll<HTMLButtonElement>("button")].find(button => button.textContent?.startsWith("Podem agendar"))!;
    expect(shortcut.textContent).toBe("Podem agendar2");
    await act(async () => shortcut.click());
    expect(onUnbooked).toHaveBeenCalledOnce();
    await act(async () => root.render(createElement(AdminLiveClasses, { uid: "manager", users, activity, initialFilter: "ready", onUpdated })));
    expect(students()).toEqual(["Léo", "Ana"]);
    await pick("Sem agendamento");
    expect(students()).toEqual(["Ana", "Rafael"]);
    await pick("Canceladas");
    expect(students()).toEqual(["Léo", "Inês"]);
    const leo = [...host.querySelectorAll("article")].find(article => article.querySelector("h3")?.textContent === "Léo");
    expect(leo?.querySelector("time")?.textContent).toMatch(/14:00.*15:00/);
    expect(leo?.querySelector("details")?.textContent).toContain("Agendamento cancelado: Outro dia");
    await pick("Solicitadas");
    expect(students()).toEqual(["Joana"]);
    expect(onUpdated).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});

it("shows the most recent request date for legacy rows and looks up dates missing from recent activity only when expanded", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const rematchAt = "2026-10-15T12:33:00.000Z";
  const decisionAt = "2026-10-15T12:34:00.000Z";
  const request = vi.fn(async () => Response.json({ requestedAt: rematchAt }));
  vi.stubGlobal("fetch", request);
  const record = (id: string) => user(id, { ...booking(id, "confirmed"), revision: 4, updatedAt: decisionAt }, false);
  const activity: Activity[] = [
    { id: "first", userId: "Ana", name: "Ana", description: LIVE_CLASS_REQUEST_ACTIVITY, actorName: "Ana", at },
    { id: "second", userId: "Ana", name: "Ana", description: LIVE_CLASS_REQUEST_ACTIVITY, actorName: "Ana", at: rematchAt },
  ];
  const requestedDate = (details: Element) => details.querySelector("p:first-of-type time")?.getAttribute("datetime");
  try {
    await act(async () => root.render(createElement(AdminLiveClasses, {
      uid: "manager", users: [record("Ana"), record("Rafael")], activity, onUpdated: async () => {},
    })));
    const [ana, rafael] = host.querySelectorAll<HTMLDetailsElement>("article details");
    expect(requestedDate(ana)).toBe(rematchAt);
    expect(requestedDate(rafael)).toBeUndefined();
    expect(request).not.toHaveBeenCalled();
    await act(async () => {
      rafael.open = true;
      rafael.dispatchEvent(new Event("toggle"));
    });
    expect(request).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledWith("/api/admin/live-classes?bookingId=Rafael&revision=4", { cache: "no-store" });
    expect(requestedDate(rafael)).toBe(rematchAt);
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});

it("paginates the full agenda and returns to page one when the search or filter changes", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const users = Array.from({ length: 47 }, (_, index) => {
    const id = `Aluno ${String(index + 1).padStart(2, "0")} ${index < 27 ? "Norte" : "Sul"}`;
    return user(id, null, true);
  });
  const props = { uid: "manager", users, activity: [], onUpdated: async () => {} };
  const list = () => [...host.querySelectorAll("article h3")].map(title => title.textContent);
  const pagination = () => host.querySelector("nav[aria-label='Páginas da agenda']");
  const button = (label: string) => [...host.querySelectorAll<HTMLButtonElement>("button")].find(item => item.textContent?.startsWith(label))!;
  const click = async (label: string) => { await act(async () => button(label).click()); };
  try {
    await act(async () => root.render(createElement(AdminLiveClasses, props)));
    expect(list()).toHaveLength(20);
    expect(pagination()?.textContent).toContain("1–20 de 47");
    expect(button("Todos").textContent).toContain("47");
    await click("Próxima");
    expect(pagination()?.textContent).toContain("21–40 de 47");
    expect(list()[0]).toBe("Aluno 21 Norte");
    await click("Sem agendamento");
    expect(pagination()?.textContent).toContain("1–20 de 47");
    await click("Próxima");
    const search = host.querySelector<HTMLInputElement>("input[type=search]")!;
    await act(async () => {
      const value = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!;
      value.set!.call(search, "Norte");
      search.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(pagination()?.textContent).toContain("1–20 de 27");
    expect(button("Sem agendamento").textContent).toContain("27");
    await click("Próxima");
    expect(list()).toHaveLength(7);
    expect(pagination()?.textContent).toContain("21–27 de 27");
    expect(button("Próxima").disabled).toBe(true);
    await act(async () => root.render(createElement(AdminLiveClasses, { ...props, userId: users[46].id, key: "scoped" })));
    expect(list()).toEqual(["Aluno 47 Sul"]);
    expect(pagination()).toBeNull();
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
