import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

type Data = Record<string, unknown>;
type Ref = { key: string; get: () => Promise<{ exists: boolean; data: () => Data | undefined }> };
type Query = { get: () => Promise<{ docs: { data: () => Data }[] }> };
type Transaction = {
  get: <T extends Ref | Query>(target: T) => ReturnType<T["get"]>;
  set: (reference: Ref, data: Data) => void;
};
const store = vi.hoisted(() => ({
  docs: new Map<string, Data>(), writes: [] as string[], collections: [] as string[], failUserWrite: false,
  payment: vi.fn(), customer: vi.fn(), createPix: vi.fn(), qr: vi.fn(), findPayment: vi.fn(),
}));

vi.mock("@/server/firebase", () => {
  let previousTransaction: Promise<unknown> = Promise.resolve();
  return { getAdminDb: () => ({
    collection: (name: string) => {
      store.collections.push(name);
      if (!["users", "payment_attempts", "checkout_intents", "asaas_webhook_events"].includes(name)) throw new Error(`UNEXPECTED_COLLECTION:${name}`);
      return {
        doc: (id: string): Ref => {
          const key = `${name}/${id}`;
          return { key, get: async () => ({ exists: store.docs.has(key), data: () => store.docs.get(key) }) };
        },
        where: (field: string, operator: string, value: string): Query => ({
          get: async () => ({
            docs: [...store.docs].filter(([key, data]) =>
              key.startsWith(`${name}/`) && operator === "==" && data[field] === value
            ).map(([, data]) => ({ data: () => data })),
          }),
        }),
      };
    },
    runTransaction: <T>(callback: (transaction: Transaction) => Promise<T>) => {
      const completed = previousTransaction.then(async () => {
        const writes = new Map<string, Data>();
        const result = await callback({
          get: <R extends Ref | Query>(target: R) => target.get() as ReturnType<R["get"]>,
          set: ({ key }, data) => {
            if (key.startsWith("users/") && store.failUserWrite) throw new Error("TEST_WRITE_FAILED");
            writes.set(key, { ...store.docs.get(key), ...writes.get(key), ...data });
          },
        });
        writes.forEach((data, key) => {
          store.docs.set(key, data);
          store.writes.push(key);
        });
        return result;
      });
      previousTransaction = completed.catch(() => undefined);
      return completed;
    },
  }) };
});
vi.mock("@/server/integrations/asaas", () => ({
  AsaasApiError: class extends Error {}, getPayment: store.payment,
  createOrGetCustomer: store.customer, createPixPayment: store.createPix, getPixQrCode: store.qr, findPaymentByReference: store.findPayment,
  isPaymentPaid: (status: string) => ["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"].includes(status),
}));
import { createHash } from "node:crypto";
import { createCheckout, getCheckoutState, handleAsaasWebhook, verifyPaymentStatus } from "@/server/payments/service";
import type { AsaasPayment } from "@/server/integrations/asaas";
const payment = { id: "pay-test", customer: "customer-test", billingType: "PIX", status: "RECEIVED", value: 297, dueDate: "2026-01-01", externalReference: "test-user" } as AsaasPayment;
const input = { userId: "test-user", name: "Synthetic User", email: "fixture@example.invalid", cpfCnpj: "test-only" };
const pendingPix = { ...payment, id: "checkout-pix", status: "PENDING" };
const pix = { encodedImage: "fixture-image", payload: "fixture-payload", expirationDate: "2099-01-01T00:00:00.000Z" };
const intentKey = `checkout_intents/${createHash("sha256").update("test-user:lifetime").digest("hex")}`;

beforeEach(() => {
  store.payment.mockClear();
  store.docs.clear(); store.writes.length = 0; store.collections.length = 0; store.failUserWrite = false;
  store.docs.set("users/test-user", { subscriptionStatus: "free", approvedPillar: 5, progressSnapshot: { preserved: true } });
  store.docs.set("payment_attempts/pay-test", { id: "pay-test", userId: "test-user", plan: "lifetime", paymentMethod: "PIX", status: "PENDING", createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z" });
  store.payment.mockResolvedValue(payment); vi.stubEnv("BETA_FREE_MODE", "false");
  store.customer.mockReset().mockResolvedValue({ id: pendingPix.customer });
  store.createPix.mockReset().mockImplementation(async (_customer, _value, _description, externalReference) => ({ ...pendingPix, externalReference }));
  store.qr.mockReset().mockResolvedValue(pix);
  store.findPayment.mockReset().mockResolvedValue(null);
});
afterEach(() => vi.unstubAllEnvs());

describe("preserved reconciliation without course dependencies", () => {
  it("grants financial entitlement and preserves historical progress untouched", async () => {
    expect(await verifyPaymentStatus("test-user", payment.id)).toMatchObject({ isPaid: true, reconciliationStatus: "paid" });
    expect(store.docs.get("users/test-user")).toMatchObject({ subscriptionStatus: "premium", premiumPaymentId: "pay-test", approvedPillar: 5, progressSnapshot: { preserved: true } });
    expect(store.collections).not.toContain("pillar_exams");
  });
  it("deduplicates a completed webhook before granting access a second time", async () => {
    const payload = { id: "event-test", event: "PAYMENT_RECEIVED", payment };
    expect(await handleAsaasWebhook(payload)).toMatchObject({ success: true, grantedAccess: true });
    const writeCount = store.writes.length;
    expect(await handleAsaasWebhook(payload)).toMatchObject({ success: true, duplicated: true });
    expect(store.writes).toHaveLength(writeCount);
    expect(store.payment).not.toHaveBeenCalled();
  });
  it("does not confirm success when persisting entitlement fails", async () => {
    store.failUserWrite = true;
    await expect(handleAsaasWebhook({ id: "event-failing", event: "PAYMENT_RECEIVED", payment })).rejects.toThrow("TEST_WRITE_FAILED");
    const event = [...store.docs.entries()].find(([key]) => key.startsWith("asaas_webhook_events/"))?.[1];
    expect(event?.processingStatus).toBe("failed");
  });
  it("keeps a refunded payment revoked when delayed webhooks and checkout polling still report it paid", async () => {
    await handleAsaasWebhook({ id: "original-payment", event: "PAYMENT_RECEIVED", payment });
    await handleAsaasWebhook({
      id: "refund",
      event: "PAYMENT_REFUNDED",
      payment: { ...payment, status: "REFUNDED" },
    });

    expect(await handleAsaasWebhook({
      id: "late-payment",
      event: "PAYMENT_RECEIVED",
      payment,
    })).toMatchObject({ ignoredEvent: "PAYMENT_RECEIVED", reconciliationStatus: "cleared" });
    expect(await verifyPaymentStatus("test-user", payment.id)).toMatchObject({
      isPaid: false, status: "REFUNDED", reconciliationStatus: "cleared",
    });
    expect(store.docs.get("payment_attempts/pay-test")).toMatchObject({ status: "REFUNDED" });
    expect(store.docs.get("users/test-user")).toMatchObject({
      subscriptionStatus: "cancelled", premiumPaymentId: null,
    });
  });
  it("honors a final refund even if that event has an earlier timestamp than a received notice", async () => {
    await handleAsaasWebhook({
      id: "original-payment", event: "PAYMENT_RECEIVED", dateCreated: "2026-01-03T00:00:00Z", payment,
    });
    const report = await handleAsaasWebhook({
      id: "older-refund",
      event: "PAYMENT_REFUNDED",
      dateCreated: "2026-01-02T00:00:00Z",
      payment: { ...payment, status: "REFUNDED" },
    });

    expect(report).toMatchObject({ reconciliationStatus: "cleared" });
    expect(store.docs.get("users/test-user")).toMatchObject({ subscriptionStatus: "cancelled" });
  });
  it("does not restore access from a provider lookup that began before a reversal", async () => {
    await handleAsaasWebhook({ id: "original-payment", event: "PAYMENT_RECEIVED", payment });
    const providerStarted = Promise.withResolvers<void>();
    const providerResponse = Promise.withResolvers<AsaasPayment>();
    store.payment.mockImplementationOnce(() => {
      providerStarted.resolve();
      return providerResponse.promise;
    });
    const verification = verifyPaymentStatus("test-user", payment.id);
    await providerStarted.promise;
    await handleAsaasWebhook({
      id: "refund-started",
      event: "PAYMENT_REFUND_REQUESTED",
      payment: { ...payment, status: "REFUND_REQUESTED" },
    });
    providerResponse.resolve(payment);

    expect(await verification).toMatchObject({ isPaid: false, status: "REFUND_REQUESTED" });
    expect(store.docs.get("users/test-user")).toMatchObject({ subscriptionStatus: "cancelled" });
  });
  it("keeps a newer PIX and checkout intent available when the old charge finishes its refund", async () => {
    await handleAsaasWebhook({ id: "original-payment", event: "PAYMENT_RECEIVED", payment });
    await handleAsaasWebhook({
      id: "refund-started",
      event: "PAYMENT_REFUND_REQUESTED",
      payment: { ...payment, status: "REFUND_REQUESTED" },
    });
    const newerPayment = { paymentId: "pay-new", paymentMethod: "PIX", status: "PENDING", qrCodePayload: "new-code" };
    const userKey = "users/test-user";
    const intentKey = `checkout_intents/${createHash("sha256").update("test-user:lifetime").digest("hex")}`;
    store.docs.set(userKey, {
      ...store.docs.get(userKey), paymentId: "pay-new", paymentMethod: "PIX", paymentStatus: "PENDING",
      pendingCheckoutPayment: newerPayment, pendingPixPayment: newerPayment,
    });
    store.docs.set(intentKey, { paymentId: "pay-new", status: "pending" });

    await handleAsaasWebhook({
      id: "refund-finished",
      event: "PAYMENT_REFUNDED",
      payment: { ...payment, status: "REFUNDED" },
    });

    expect(store.docs.get(userKey)).toMatchObject({
      paymentId: "pay-new", paymentMethod: "PIX", paymentStatus: "PENDING", pendingCheckoutPayment: newerPayment,
      pendingPixPayment: newerPayment, lastReversedPaymentId: "pay-test",
    });
    expect(store.docs.get(intentKey)).toMatchObject({ paymentId: "pay-new", status: "pending" });
  });

});

describe("persistent checkout creation", () => {
  it("permits a new checkout after an invite expires while preserving a lifetime purchase", async () => {
    const expired = { subscriptionStatus: "premium", inviteCodeUsed: "BS-••••-1234", subscriptionExpiresAt: "2001-01-01T00:00:00.000Z" };
    store.docs.set("users/test-user", expired);
    expect(await getCheckoutState(input.userId)).toEqual({ success: true, hasPendingPayment: false });
    store.docs.set("users/test-user", { ...expired, purchasedPlan: "lifetime" });
    expect(await getCheckoutState(input.userId)).toMatchObject({ alreadyPremium: true });
  });

  it("recovers the same charge after the QR lookup times out", async () => {
    store.qr.mockRejectedValueOnce(new Error("SIMULATED_QR_TIMEOUT"));
    await expect(createCheckout(input)).rejects.toThrow("SIMULATED_QR_TIMEOUT");
    expect(store.docs.get(intentKey)).toMatchObject({ status: "pending", paymentId: pendingPix.id });
    expect(store.docs.get(`payment_attempts/${pendingPix.id}`)).toMatchObject({ userId: input.userId, status: "PENDING" });
    store.payment.mockResolvedValueOnce(pendingPix);
    expect(await createCheckout(input)).toMatchObject({ hasPendingPayment: true, paymentId: pendingPix.id, qrCodePayload: pix.payload });
    expect(store.createPix).toHaveBeenCalledTimes(1);
  });

  it("blocks another charge while an earlier submission still owns an expired lease", async () => {
    const time = vi.spyOn(Date, "now");
    const now = Date.now();
    time.mockReturnValue(now);
    const posted = Promise.withResolvers<string>();
    const provider = Promise.withResolvers<AsaasPayment>();
    store.createPix.mockImplementationOnce((_customer, _value, _description, reference) => {
      posted.resolve(reference);
      return provider.promise;
    });
    try {
      const checkout = createCheckout(input);
      const reference = await posted.promise;
      time.mockReturnValue(now + 61_000);
      await expect(createCheckout(input)).rejects.toThrow("CHECKOUT_RECONCILIATION_REQUIRED");
      expect(store.findPayment).toHaveBeenCalledWith(reference);
      expect(store.createPix).toHaveBeenCalledTimes(1);
      provider.resolve({ ...pendingPix, externalReference: reference });
      expect(await checkout).toMatchObject({ paymentId: pendingPix.id, qrCodePayload: pix.payload });
    } finally { time.mockRestore(); }
  });

  it("safely retries expired preparation before any provider submission", async () => {
    const time = vi.spyOn(Date, "now");
    const now = Date.now();
    time.mockReturnValue(now);
    const waiting = Promise.withResolvers<void>();
    const firstCustomer = Promise.withResolvers<{ id: string }>();
    store.customer.mockImplementationOnce(() => { waiting.resolve(); return firstCustomer.promise; });
    try {
      const old = createCheckout(input);
      await waiting.promise;
      time.mockReturnValue(now + 61_000);
      expect(await createCheckout(input)).toMatchObject({ paymentId: pendingPix.id });
      const lost = expect(old).rejects.toThrow("CHECKOUT_IN_PROGRESS");
      firstCustomer.resolve({ id: pendingPix.customer });
      await lost;
      expect(store.createPix).toHaveBeenCalledTimes(1);
    } finally { time.mockRestore(); }
  });

  it("recovers the one charge created before an ambiguous provider timeout", async () => {
    let remotePayment: AsaasPayment;
    store.createPix.mockImplementationOnce(async (_customer, _value, _description, externalReference) => {
      remotePayment = { ...pendingPix, externalReference };
      throw new Error("SIMULATED_PROVIDER_TIMEOUT");
    });
    store.findPayment.mockImplementationOnce(async () => remotePayment);
    await expect(createCheckout(input)).rejects.toThrow("SIMULATED_PROVIDER_TIMEOUT");
    expect(store.docs.get(intentKey)).toMatchObject({ status: "reconciliation_required" });
    expect(await getCheckoutState(input.userId)).toMatchObject({ paymentId: pendingPix.id, qrCodePayload: pix.payload });
    expect(store.createPix).toHaveBeenCalledTimes(1);
  });

  it("reconciles an early paid webhook without downgrading on the delayed creation response", async () => {
    store.createPix.mockImplementationOnce(async (_customer, _value, _description, externalReference) => {
      const submitted = { ...pendingPix, externalReference };
      expect(await handleAsaasWebhook({ id: "early-paid", event: "PAYMENT_RECEIVED", payment: { ...submitted, status: "RECEIVED" } }))
        .toMatchObject({ grantedAccess: true });
      return submitted;
    });
    expect(await createCheckout(input)).toMatchObject({ paymentId: pendingPix.id, status: "RECEIVED", alreadyPremium: true });
    expect(store.qr).not.toHaveBeenCalled();
    expect(store.docs.get(intentKey)).toMatchObject({ status: "paid", paymentId: pendingPix.id });
    expect(store.docs.get("users/test-user")).toMatchObject({ premiumPaymentId: pendingPix.id });
  });

  it("recovers a legacy intent whose provider charge ID survived the QR failure", async () => {
    store.docs.set(intentKey, { userId: input.userId, plan: "lifetime", status: "reconciliation_required", paymentId: pendingPix.id });
    store.payment.mockResolvedValueOnce(pendingPix);
    expect(await getCheckoutState(input.userId)).toMatchObject({ paymentId: pendingPix.id, qrCodePayload: pix.payload });
    expect(store.createPix).not.toHaveBeenCalled();
  });

  it("preserves a received payment when it settles during QR retrieval", async () => {
    store.qr.mockImplementationOnce(async () => {
      const externalReference = store.createPix.mock.calls[0][3];
      await handleAsaasWebhook({ id: "paid-during-qr", event: "PAYMENT_RECEIVED", payment: { ...pendingPix, externalReference, status: "RECEIVED" } });
      return pix;
    });
    expect(await createCheckout(input)).toMatchObject({ paymentId: pendingPix.id, isPaid: true, hasPendingPayment: false });
    expect(store.docs.get("users/test-user")?.pendingCheckoutPayment).toBeNull();
    expect(store.docs.get(intentKey)).toMatchObject({ status: "paid" });
  });

  it("does not create another charge when the current QR expired but the provider charge is still pending", async () => {
    store.qr.mockResolvedValue({ ...pix, expirationDate: "2000-01-01T00:00:00.000Z" });
    expect(await createCheckout(input)).toMatchObject({ paymentId: pendingPix.id, hasPendingPayment: true, expired: true, qrCode: undefined });
    store.payment.mockResolvedValueOnce(pendingPix);
    expect(await createCheckout(input)).toMatchObject({ paymentId: pendingPix.id, hasPendingPayment: true, expired: true });
    expect(store.createPix).toHaveBeenCalledTimes(1);
  });

  it("keeps an overdue PIX open for checkout and reconciles its eventual payment", async () => {
    await createCheckout(input);
    const overdue = { ...pendingPix, status: "OVERDUE" };
    expect(await handleAsaasWebhook({ id: "pix-overdue", event: "PAYMENT_OVERDUE", payment: overdue }))
      .toMatchObject({ reconciliationStatus: "pending" });

    store.payment.mockResolvedValue(overdue);
    expect(await createCheckout(input)).toMatchObject({ paymentId: pendingPix.id, hasPendingPayment: true, status: "OVERDUE" });
    expect(store.createPix).toHaveBeenCalledTimes(1);

    expect(await handleAsaasWebhook({ id: "pix-paid", event: "PAYMENT_RECEIVED", payment: { ...overdue, status: "RECEIVED" } }))
      .toMatchObject({ grantedAccess: true });
    expect(store.docs.get(intentKey)).toMatchObject({ status: "paid", paymentId: pendingPix.id });
  });

  it("recovers an overdue PIX previously cleared in local checkout state", async () => {
    await createCheckout(input);
    const userKey = `users/${input.userId}`;
    const attemptKey = `payment_attempts/${pendingPix.id}`;
    store.docs.set(userKey, { ...store.docs.get(userKey), pendingCheckoutPayment: null, pendingPixPayment: null, paymentStatus: null });
    store.docs.set(attemptKey, { ...store.docs.get(attemptKey), status: "OVERDUE" });
    store.docs.set(intentKey, { ...store.docs.get(intentKey), status: "cleared" });
    store.payment.mockResolvedValue({ ...pendingPix, status: "OVERDUE" });

    expect(await createCheckout(input)).toMatchObject({ paymentId: pendingPix.id, hasPendingPayment: true });
    expect(store.docs.get(intentKey)).toMatchObject({ status: "pending" });
    expect(store.createPix).toHaveBeenCalledTimes(1);
  });

  it("allows a replacement after confirmed deletion and ignores stale pending webhooks", async () => {
    await createCheckout(input);
    expect(await handleAsaasWebhook({ id: "pix-removed", event: "PAYMENT_DELETED", payment: { ...pendingPix, deleted: true } }))
      .toMatchObject({ reconciliationStatus: "cleared" });
    expect(await handleAsaasWebhook({ id: "pix-created-late", event: "PAYMENT_CREATED", payment: pendingPix }))
      .toMatchObject({ reconciliationStatus: "cleared" });
    store.createPix.mockImplementationOnce(async (_customer, _value, _description, externalReference) => ({
      ...pendingPix, id: "replacement-pix", externalReference,
    }));

    expect(await createCheckout(input)).toMatchObject({ paymentId: "replacement-pix", hasPendingPayment: true });
    expect(store.createPix).toHaveBeenCalledTimes(2);
    expect(store.docs.get(`payment_attempts/${pendingPix.id}`)).toMatchObject({ status: "DELETED" });
  });
});
