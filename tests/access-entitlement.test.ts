import { describe, expect, it } from "vitest";
import { buildPremiumAccessUpdate, resolvePremiumExpiresAtIso, resolveSubscriptionAccess } from "@/server/access/service";

describe("financial entitlement", () => {
  it("writes access fields without curricular grants or progress", () => {
    expect(buildPremiumAccessUpdate({ inviteCodeUsed: "BS-••••-1234", activatedAtIso: "2026-01-01T00:00:00Z", expiresAtIso: "2027-01-01T00:00:00Z" })).toEqual({
      subscriptionStatus: "premium", inviteCodeUsed: "BS-••••-1234",
      premiumActivatedAt: "2026-01-01T00:00:00Z", subscriptionExpiresAt: "2027-01-01T00:00:00Z",
    });
  });
  it("retains the invite's one-year access duration", () => {
    expect(resolvePremiumExpiresAtIso(new Date("2026-01-01T00:00:00Z"))).toBe("2027-01-01T00:00:00.000Z");
  });
  it("expires timed access at its deadline while preserving active lifetime access and older unbounded grants", () => {
    const expiresAt = "2026-03-01T10:00:00Z";
    const cutoff = Date.parse(expiresAt);
    const grant = { subscriptionStatus: "premium", subscriptionExpiresAt: expiresAt };
    expect(resolveSubscriptionAccess(grant, cutoff - 1)).toBe("premium");
    expect(resolveSubscriptionAccess(grant, cutoff)).toBe("expired");
    expect(resolveSubscriptionAccess({ ...grant, purchasedPlan: "lifetime" }, cutoff)).toBe("premium");
    expect(resolveSubscriptionAccess({ subscriptionStatus: "premium" }, cutoff)).toBe("premium");
    expect(resolveSubscriptionAccess({ purchasedPlan: "lifetime" }, cutoff)).toBe("premium");
    expect(resolveSubscriptionAccess({ ...grant, purchasedPlan: "lifetime", subscriptionStatus: "cancelled" }, cutoff)).toBe("free");
  });
});
