import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ cookie: undefined as string | undefined, verify: vi.fn(), getUser: vi.fn(), get: vi.fn(), doc: vi.fn(), reading: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => mocks.cookie ? { value: mocks.cookie } : undefined }) }));
vi.mock("@/server/firebase", () => ({
  getAdminAuth: () => ({ verifySessionCookie: mocks.verify, getUser: mocks.getUser }),
  getAdminDb: () => ({ collection: () => ({ doc: mocks.doc }) }),
}));
vi.mock("@/server/first-day/reading", () => ({ getFirstDayAccountReading: mocks.reading }));
vi.mock("@/features/dashboard/Dashboard", () => ({ Dashboard: () => null }));
vi.mock("@/features/dashboard/GuestLibrary", () => ({ GuestLibrary: () => null }));

import { getDashboardAccount } from "@/server/dashboard/account";
import DashboardPage, { generateMetadata } from "@/app/dashboard/page";
import FirstDayPage from "@/app/first-day/page";
import { Dashboard } from "@/features/dashboard/Dashboard";
import { GuestLibrary } from "@/features/dashboard/GuestLibrary";
import { StudentAccountUnavailable } from "@/features/dashboard/StudentAccountUnavailable";

beforeEach(() => {
  vi.clearAllMocks(); mocks.cookie = undefined;
  mocks.doc.mockReturnValue({ get: mocks.get });
});

describe("First Day developer mode", () => {
  const owner = { uid: "FvhS6SDcIJfGiDteKjAlGzBJAQq1", email: "raugerac@gmail.com", emailVerified: true, disabled: false };

  it("does not offer the mode to guests or other accounts with the same email claim", async () => {
    expect((await FirstDayPage()).props.children.at(-1).props.canUseDevMode).toBe(false);
    mocks.cookie = "verified-session";
    mocks.verify.mockResolvedValueOnce({ uid: "other-user", email: owner.email, email_verified: true, admin: true });
    mocks.reading.mockResolvedValueOnce({ uid: "other-user", revision: 3, snapshot: "saved" });
    expect((await FirstDayPage()).props.children.at(-1).props.canUseDevMode).toBe(false);
    expect(mocks.getUser).not.toHaveBeenCalled();
  });

  it.each([
    [owner, true],
    [{ ...owner, emailVerified: false }, false],
    [{ ...owner, email: "changed@example.com" }, false],
    [{ ...owner, disabled: true }, false],
    [null, false],
  ] as const)("checks the current owner identity before granting access", async (currentIdentity, allowed) => {
    mocks.cookie = "verified-owner-session";
    mocks.verify.mockResolvedValueOnce({ uid: owner.uid });
    mocks.reading.mockResolvedValueOnce({ uid: owner.uid, revision: 3, snapshot: "saved" });
    if (currentIdentity) mocks.getUser.mockResolvedValueOnce(currentIdentity);
    else mocks.getUser.mockRejectedValueOnce(new Error("Auth unavailable"));

    expect((await FirstDayPage()).props.children.at(-1).props.canUseDevMode).toBe(allowed);
    expect(mocks.getUser).toHaveBeenCalledExactlyOnceWith(owner.uid);
  });
});

describe("dashboard server access", () => {
  it("renders the anonymous catalogue without accessing Firebase", async () => {
    const page = await DashboardPage();
    expect(page.type).toBe(GuestLibrary);
    expect(page.props).toEqual({});
    expect(mocks.verify).not.toHaveBeenCalled();
    expect(mocks.doc).not.toHaveBeenCalled();
    expect(mocks.reading).not.toHaveBeenCalled();
  });
  it.each([
    ["auth/session-cookie-expired", "expired"],
    ["auth/argument-error", "Decoding Firebase session cookie failed."],
    ["auth/session-cookie-revoked", "revoked"],
  ])("renders only the catalogue for a rejected cookie (%s)", async (code, message) => {
    mocks.cookie = "invalid-session";
    mocks.verify.mockRejectedValueOnce(Object.assign(new Error(message), { code }));
    const page = await DashboardPage();
    expect(page.type).toBe(GuestLibrary);
    expect(page.props).toEqual({});
    expect(mocks.verify).toHaveBeenCalledWith("invalid-session", true);
    expect(mocks.doc).not.toHaveBeenCalled();
    expect(mocks.reading).not.toHaveBeenCalled();
  });
  it("keeps both student pages in retry mode during a temporary authentication failure", async () => {
    mocks.cookie = "verified-session";
    const unavailable = Object.assign(new Error("Public keys temporarily unavailable"), { code: "auth/internal-error" });
    mocks.verify.mockRejectedValueOnce(unavailable).mockRejectedValueOnce(unavailable).mockRejectedValueOnce(unavailable);
    expect(await generateMetadata()).toMatchObject({ robots: { index: false, follow: false } });
    expect((await DashboardPage()).type).toBe(StudentAccountUnavailable);
    expect((await FirstDayPage()).type).toBe(StudentAccountUnavailable);
    expect(mocks.reading).not.toHaveBeenCalled();
    expect(mocks.verify).toHaveBeenLastCalledWith("verified-session", true);

    mocks.verify.mockResolvedValueOnce({ uid: "verified-user" });
    mocks.get.mockResolvedValueOnce({ data: () => ({}) });
    mocks.reading.mockResolvedValueOnce({ uid: "verified-user", revision: 3, snapshot: "saved" });
    expect((await DashboardPage()).type).toBe(Dashboard);
  });
  it("does not start a guest lesson when reading the verified student's progress fails", async () => {
    mocks.cookie = "verified-session";
    mocks.verify.mockResolvedValueOnce({ uid: "verified-user" });
    mocks.reading.mockRejectedValueOnce(new Error("Reading temporarily unavailable"));
    expect((await FirstDayPage()).type).toBe(StudentAccountUnavailable);
  });
  it("loads the reading belonging to the verified account and omits private profile fields", async () => {
    mocks.cookie = "verified-session";
    mocks.verify.mockResolvedValue({ uid: "verified-user", email: "test@example.com", name: "Google name" });
    const accountReading = { uid: "verified-user", revision: 3, snapshot: '{"pageId":"meet-ana"}' };
    mocks.reading.mockResolvedValue(accountReading);
    mocks.get.mockResolvedValue({ data: () => ({ name: "Saved name", subscriptionStatus: "premium", paymentId: "private-id" }) });
    const page = await DashboardPage();
    expect(page.type).toBe(Dashboard);
    expect(page.props).toEqual({ account: { name: "Saved name", email: "test@example.com" }, accountReading });
    expect(mocks.reading).toHaveBeenCalledWith("verified-user");
    expect(mocks.doc).toHaveBeenCalledWith("verified-user");
    expect(mocks.verify).toHaveBeenCalledWith("verified-session", true);
  });
  it("uses the verified provider name when the profile service is unavailable", async () => {
    mocks.cookie = "verified-session";
    mocks.verify.mockResolvedValue({ uid: "verified-user", name: "Google name" });
    mocks.get.mockRejectedValueOnce(new Error("database unavailable"));
    await expect(getDashboardAccount()).resolves.toEqual({ uid: "verified-user", name: "Google name", email: "" });
  });
  it("does not present the registration placeholder as a person's name", async () => {
    mocks.cookie = "verified-session";
    mocks.verify.mockResolvedValue({ uid: "verified-user", name: "Usuário" });
    mocks.get.mockResolvedValue({ data: () => ({ name: "Usuário" }) });
    await expect(getDashboardAccount()).resolves.toEqual({ uid: "verified-user", name: "", email: "" });
  });
});
