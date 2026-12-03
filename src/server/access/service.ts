import "server-only";

export type SubscriptionAccess = "free" | "premium" | "expired";

export function premiumPeriodActive(expiresAt: unknown, now = Date.now()) {
  return expiresAt == null || (typeof expiresAt === "string" && Date.parse(expiresAt) > now);
}

export function resolveSubscriptionAccess(profile?: {
  subscriptionStatus?: unknown;
  subscriptionExpiresAt?: unknown;
  purchasedPlan?: unknown;
} | null, now = Date.now()): SubscriptionAccess {
  const status = profile?.subscriptionStatus;
  if (status === "expired") return "expired";

  // Older lifetime purchases may have a plan but no explicit status.
  if (profile?.purchasedPlan === "lifetime" && (status == null || status === "premium")) return "premium";
  if (status !== "premium") return "free";

  return premiumPeriodActive(profile?.subscriptionExpiresAt, now) ? "premium" : "expired";
}

/** Financial entitlement only. Does not read or write course progress. */
export function resolvePremiumExpiresAtIso(now = new Date()): string {
  const expiresAt = new Date(now);
  expiresAt.setFullYear(expiresAt.getFullYear() + 1);
  return expiresAt.toISOString();
}

export function buildPremiumAccessUpdate(input: {
  inviteCodeUsed?: string;
  paymentId?: string;
  purchasedPlan?: "lifetime";
  activatedAtIso?: string;
  expiresAtIso?: string;
}) {
  return {
    subscriptionStatus: "premium" as const,
    subscriptionExpiresAt: input.expiresAtIso ?? resolvePremiumExpiresAtIso(),
    premiumActivatedAt: input.activatedAtIso ?? new Date().toISOString(),
    ...(input.inviteCodeUsed ? { inviteCodeUsed: input.inviteCodeUsed } : {}),
    ...(input.paymentId ? { paymentId: input.paymentId } : {}),
    ...(input.purchasedPlan ? { purchasedPlan: input.purchasedPlan } : {}),
  };
}
