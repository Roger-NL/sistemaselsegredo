import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/client/auth/service", () => ({ register: vi.fn(), login: vi.fn(), loginWithGoogle: vi.fn(), resetPassword: vi.fn() }));
import { SignupForm } from "@/features/landing/SignupForm";

describe("new student account entry", () => {
  it("explains the public demo and account benefits without an approval gate or extra required profile step", () => {
    const html = renderToStaticMarkup(createElement(SignupForm, { initialMode: "signup" }));
    expect(html).toContain("sem cadastro nem aprovação");
    expect(html).toContain("recursos do seu painel");
    expect(html).toContain("Com uma conta, você pode retomar sua leitura em outro dispositivo.");
    expect(html).toContain("Continuar com Google");
    expect(html).toContain("Criar conta e continuar");
    expect(html).not.toContain('name="name"');
  });
  it("keeps login distinct from a new registration", () => {
    const html = renderToStaticMarkup(createElement(SignupForm, { initialMode: "login" }));
    expect(html).toContain("Entrar no meu painel");
    expect(html).not.toContain('class="signup-approval-note"');
  });
  it("labels the password separately from its visibility toggle and hint", () => {
    const html = renderToStaticMarkup(createElement(SignupForm, { initialMode: "signup" }));
    const label = html.match(/<label for="signup-password">(.*?)<\/label>/)?.[1];
    expect(label?.replace(/<[^>]*>/g, "")).toBe("Senha");
    expect(html).toContain('aria-label="Mostrar senha"');
    expect(html).toContain('aria-describedby="password-hint"');
  });
});
