import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ cookie: undefined as string | undefined, verify: vi.fn(), db: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => mocks.cookie ? { value: mocks.cookie } : undefined }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), redirect: (target: string) => { throw new Error(`REDIRECT:${target}`); } }));
vi.mock("@/server/firebase", () => ({ getAdminAuth: () => ({ verifySessionCookie: mocks.verify }), getAdminDb: mocks.db }));
vi.mock("@/features/landing/SignupForm", () => ({ SignupForm: ({ initialMode, destination }: { initialMode: string; destination: string }) => createElement("div", { "data-mode": initialMode, "data-destination": destination }) }));

import StartPage from "@/app/comecar/page";
import HomePage from "@/app/page";
import { generateMetadata } from "@/app/dashboard/page";
import sitemap from "@/app/sitemap";

beforeEach(() => { mocks.cookie = undefined; vi.clearAllMocks(); });

describe("the dashboard entry from the home URL", () => {
  it.each([undefined, "existing-session"])("redirects to the dashboard without authenticating at the root, with session %s", cookie => {
    mocks.cookie = cookie;
    expect(HomePage).toThrow("REDIRECT:/dashboard");
    expect(mocks.verify).not.toHaveBeenCalled();
    expect(mocks.db).not.toHaveBeenCalled();
  });
  it("lists the public gallery as canonical and excludes the signed-in dashboard from indexing", async () => {
    expect(await generateMetadata()).toMatchObject({ alternates: { canonical: "/dashboard" }, robots: { index: true, follow: true } });
    expect(sitemap().map(entry => entry.url)).toContain("https://basedspeak.com/dashboard");
    expect(sitemap().map(entry => entry.url)).not.toContain("https://basedspeak.com");

    mocks.cookie = "verified-session";
    mocks.verify.mockResolvedValueOnce({ uid: "student" });
    expect(await generateMetadata()).toMatchObject({ robots: { index: false, follow: false } });
    expect(mocks.verify).toHaveBeenCalledWith("verified-session", true);
  });
});

describe("direct account entry", () => {
  it("offers registration without contacting Firebase when no session is present", async () => {
    const html = renderToStaticMarkup(await StartPage({ searchParams: Promise.resolve({}) }));
    expect(html).toContain('data-mode="signup"');
    expect(mocks.verify).not.toHaveBeenCalled();
  });

  it("offers sign-in for the explicit Entrar link", async () => {
    const html = renderToStaticMarkup(await StartPage({ searchParams: Promise.resolve({ modo: "entrar" }) }));
    expect(html).toContain('data-mode="login"');
  });

  it.each([
    ["aula-ao-vivo", "/dashboard#aula-ao-vivo"],
    ["/dashboard#contato", "/dashboard#contato"],
    ["https://example.com", "/dashboard"],
  ])("preserves only dashboard destinations across sign-in: %s", async (retorno, destination) => {
    const searchParams = Promise.resolve({ modo: "entrar", retorno });
    expect(renderToStaticMarkup(await StartPage({ searchParams }))).toContain(`data-destination="${destination}"`);
    mocks.cookie = "verified-session";
    mocks.verify.mockResolvedValueOnce({ uid: "student" });
    await expect(StartPage({ searchParams })).rejects.toThrow(`REDIRECT:${destination}`);
  });

  it("skips registration only after verifying the existing session, including revocation", async () => {
    mocks.cookie = "existing-session";
    mocks.verify.mockResolvedValueOnce({ uid: "existing-user" });
    await expect(StartPage({ searchParams: Promise.resolve({}) })).rejects.toThrow("REDIRECT:/dashboard");
    expect(mocks.verify).toHaveBeenCalledWith("existing-session", true);
  });

  it("lets an expired or forged session sign in again", async () => {
    mocks.cookie = "expired-or-forged";
    mocks.verify.mockRejectedValueOnce(Object.assign(new Error("Invalid session"), { code: "auth/session-cookie-expired" }));
    const html = renderToStaticMarkup(await StartPage({ searchParams: Promise.resolve({ modo: "entrar" }) }));
    expect(html).toContain('data-mode="login"');
    expect(mocks.verify).toHaveBeenCalledWith("expired-or-forged", true);
  });
  it("offers a retry instead of making a connected user sign in again during an outage", async () => {
    mocks.cookie = "existing-session";
    mocks.verify.mockRejectedValueOnce(Object.assign(new Error("Temporarily unavailable"), { code: "auth/internal-error" }));
    const html = renderToStaticMarkup(await StartPage({ searchParams: Promise.resolve({ modo: "entrar" }) }));
    expect(html).toContain("Tentar novamente");
    expect(html).not.toContain('data-mode="login"');
  });
});
