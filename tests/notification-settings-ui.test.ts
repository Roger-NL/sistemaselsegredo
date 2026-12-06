// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { OperationalNotificationSummary } from "@/contracts/notifications";
import { NotificationSettings } from "@/features/admin/NotificationSettings";

it("lets the manager leave the recent history to find older delivery issues and load the next page", async () => {
  const notice = (id: string, studentName: string, status: OperationalNotificationSummary["status"]): OperationalNotificationSummary => ({
    id, kind: "new_signup", studentName, status, createdAt: "2026-11-18T10:00:00Z", sentAt: null, attempts: 1, errorCode: null,
  });
  const settings = { recipientEmail: "manager@example.com", enabled: true, configured: true, cronConfigured: true, queuedCount: 0, attentionCount: 2, recent: [notice("recent", "Envio recente", "sent")] };
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(Response.json(settings))
    .mockResolvedValueOnce(Response.json({ items: [notice("a", "Falha antiga", "failed")], nextCursor: "a" }))
    .mockResolvedValueOnce(Response.json({ items: [notice("b", "Revisão antiga", "needs_review")], nextCursor: null }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", fetchMock);
  const host = document.createElement("div");
  const root = createRoot(host);
  const click = async (label: string) => {
    const button = [...host.querySelectorAll("button")].find(candidate => candidate.textContent?.trim() === label);
    expect(button).toBeDefined();
    await act(async () => button!.click());
  };

  try {
    await act(async () => root.render(createElement(NotificationSettings, { accountId: "manager" })));
    expect(host.textContent).toContain("Envio recente");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await click("Para conferir (2)");
    expect(host.textContent).toContain("Falha antiga");
    expect(host.textContent).not.toContain("Envio recente");
    await click("Carregar mais");
    expect(host.textContent).toContain("Falha antiga");
    expect(host.textContent).toContain("Revisão antiga");
    expect(host.textContent).not.toContain("Carregar mais");
    expect(fetchMock).toHaveBeenNthCalledWith(3, "/api/admin/notifications?view=attention&after=a", expect.objectContaining({ cache: "no-store" }));

    await click("Últimos 20 eventos");
    expect(host.textContent).toContain("Envio recente");
    expect(host.textContent).not.toContain("Falha antiga");
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
