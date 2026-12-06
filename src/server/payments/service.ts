import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { getAdminDb } from "@/server/firebase";
import {
  createCreditCardPayment,
  createOrGetCustomer,
  createPixPayment,
  findPaymentByReference,
  getPayment,
  getPixQrCode,
  isPaymentPaid,
  AsaasApiError,
  type AsaasPayment,
} from "@/server/integrations/asaas";
import type {
  CheckoutPlan,
  CheckoutPaymentMethod,
  CheckoutRequestInput,
  CheckoutStateResponse,
  CreditCardCheckoutMode,
  PaymentAttemptRecord,
  PaymentReconciliationReason,
  PaymentVerificationResponse,
  PendingCheckoutPayment,
} from "@/server/payments/types";
import { calculateCheckoutInstallmentTotals, MAX_CHECKOUT_INSTALLMENTS } from "@/server/payments/installments";
import { assertPaymentsEnabled } from "@/server/payments/config";
import { premiumPeriodActive, resolveSubscriptionAccess } from "@/server/access/service";

const PAYMENT_VALUE = 297.0;
const PAYMENT_DESCRIPTION = "BasedSpeak PRO - Acesso Premium";
const SPECIALTY_TEST_PAYMENT_VALUE = 50.0;
const SPECIALTY_TEST_PAYMENT_DESCRIPTION = "Teste DevTools - Compra de Especialidade";
const CARD_DUE_DAYS = 5;

const USER_COLLECTION = "users";
const PAYMENT_ATTEMPTS_COLLECTION = "payment_attempts";
const CHECKOUT_INTENTS_COLLECTION = "checkout_intents";
const WEBHOOK_EVENTS_COLLECTION = "asaas_webhook_events";
const CHECKOUT_CREATION_LEASE_MS = 60 * 1000;
const WEBHOOK_PROCESSING_LEASE_MS = 5 * 60 * 1000;

type UserPaymentSnapshot = {
  subscriptionStatus?: string;
  purchasedPlan?: string;
  paymentId?: string;
  paymentMethod?: CheckoutPaymentMethod;
  paymentStatus?: string;
  pendingPixPayment?: {
    paymentId?: string;
    qrCode?: string;
    qrCodePayload?: string;
    createdAt?: string;
    expiresAt?: string;
    status?: string;
    plan?: CheckoutPlan;
  } | null;
  pendingCheckoutPayment?: PendingCheckoutPayment | null;
  inviteCodeUsed?: string;
  subscriptionExpiresAt?: string;
  premiumPaymentId?: string;
  premiumActivatedAt?: string;
  lastSpecialtyPurchasePaymentId?: string;
  lastSpecialtyPurchaseAt?: string;
};

type CheckoutIntentStatus =
  | "preparing"
  | "creating"
  | "pending"
  | "paid"
  | "cleared"
  | "failed"
  | "reconciliation_required";

type CheckoutIntentClaim = {
  id: string;
  token: string;
  userId: string;
  plan: CheckoutPlan;
};

type CheckoutSubmission = {
  externalReference: string;
  customerId: string;
  paymentMethod: CheckoutPaymentMethod;
  installmentCount: number;
  value: number;
  localCustomerId?: string;
};

type CheckoutIntent = {
  userId: string;
  plan: CheckoutPlan;
  status: CheckoutIntentStatus;
  claimToken?: string;
  paymentId?: string | null;
  leaseExpiresAt?: string;
  attempts?: number;
  submission?: CheckoutSubmission | null;
};

type TrackedPaymentResolution =
  | {
      kind: "tracked";
      attempt: PaymentAttemptRecord;
      reason: Extract<PaymentReconciliationReason, "tracked_attempt" | "tracked_pending_snapshot" | "tracked_checkout_intent">;
      checkout?: CheckoutIntent;
    }
  | {
      kind: "unresolved";
      reason: Extract<
        PaymentReconciliationReason,
        "provider_reference_match_without_plan" | "missing_attempt" | "missing_plan" | "user_mismatch"
      >;
    };

function nowIso() {
  return new Date().toISOString();
}

function normalizeProviderDate(value: string | undefined, field: string) {
  const timestamp = value ? Date.parse(value) : Number.NaN;
  if (!Number.isFinite(timestamp)) {
    throw new Error(`ASAAS_${field}_INVALID`);
  }

  return new Date(timestamp).toISOString();
}

function formatDateDaysFromNow(daysFromNow: number) {
  const date = new Date();
  date.setDate(date.getDate() + daysFromNow);
  return date.toISOString().split("T")[0];
}

function getPlanPricing(plan: CheckoutPlan) {
  if (plan === "specialty") {
    return {
      value: SPECIALTY_TEST_PAYMENT_VALUE,
      description: SPECIALTY_TEST_PAYMENT_DESCRIPTION,
    };
  }

  return {
    value: PAYMENT_VALUE,
    description: PAYMENT_DESCRIPTION,
  };
}

function assertCheckoutPlanEnabled(plan: CheckoutPlan) {
  if (plan !== "lifetime" && plan !== "specialty") {
    throw new Error("INVALID_CHECKOUT_PLAN");
  }

  if (plan === "specialty" && process.env.ASAAS_ENABLE_SPECIALTY_CHECKOUT !== "true") {
    throw new Error("SPECIALTY_CHECKOUT_DISABLED");
  }
}

function stripUndefined<T extends object>(value: T): T {
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).filter(([, entryValue]) => entryValue !== undefined)
  ) as T;
}

function getCheckoutIntentId(userId: string, plan: CheckoutPlan) {
  return createHash("sha256").update(`${userId}:${plan}`).digest("hex");
}

function checkoutReference(claim: CheckoutIntentClaim) {
  return `bs_${claim.id}_${claim.token.replaceAll("-", "")}`;
}

function checkoutReferenceIntentId(reference: string | undefined) {
  return /^bs_([0-9a-f]{64})_[0-9a-f]{32}$/.exec(reference || "")?.[1];
}

async function claimCheckoutIntent(userId: string, plan: CheckoutPlan): Promise<CheckoutIntentClaim> {
  const id = getCheckoutIntentId(userId, plan);
  const intentRef = getAdminDb().collection(CHECKOUT_INTENTS_COLLECTION).doc(id);
  const token = randomUUID();
  const startedAt = nowIso();

  await getAdminDb().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(intentRef);
    const existing = snapshot.data() as CheckoutIntent | undefined;
    const leaseExpiresAt = Date.parse(existing?.leaseExpiresAt || "");
    const activeLease = Number.isFinite(leaseExpiresAt) && leaseExpiresAt > Date.now();

    if ((existing?.status === "preparing" || existing?.status === "creating") && activeLease) {
      throw new Error("CHECKOUT_IN_PROGRESS");
    }

    if (existing?.status === "pending" || existing?.status === "paid") {
      throw new Error("CHECKOUT_ALREADY_TRACKED");
    }

    // Both current submissions and older "creating" intents may already have reached Asaas.
    if (existing?.status === "creating" || existing?.status === "reconciliation_required") {
      throw new Error("CHECKOUT_RECONCILIATION_REQUIRED");
    }

    transaction.set(intentRef, {
      userId,
      plan,
      status: "preparing",
      claimToken: token,
      startedAt,
      leaseExpiresAt: new Date(Date.now() + CHECKOUT_CREATION_LEASE_MS).toISOString(),
      attempts: (existing?.attempts ?? 0) + 1,
      paymentId: null,
      submission: null,
      lastError: null,
      updatedAt: startedAt,
      ...(!snapshot.exists ? { createdAt: startedAt } : {}),
    }, { merge: true });
  });

  return { id, token, userId, plan };
}

async function beginCheckoutSubmission(claim: CheckoutIntentClaim, submission: CheckoutSubmission) {
  const intentRef = getAdminDb().collection(CHECKOUT_INTENTS_COLLECTION).doc(claim.id);
  await getAdminDb().runTransaction(async transaction => {
    const intent = (await transaction.get(intentRef)).data() as CheckoutIntent | undefined;
    if (intent?.claimToken !== claim.token || intent.status !== "preparing") {
      throw new Error("CHECKOUT_IN_PROGRESS");
    }
    transaction.set(intentRef, {
      status: "creating",
      submission: stripUndefined(submission),
      updatedAt: nowIso(),
    }, { merge: true });
  });
}

async function finalizeCheckoutIntent(
  claim: CheckoutIntentClaim,
  status: Extract<CheckoutIntentStatus, "failed" | "reconciliation_required">,
  error: unknown,
  paymentId?: string
) {
  const intentRef = getAdminDb().collection(CHECKOUT_INTENTS_COLLECTION).doc(claim.id);

  await getAdminDb().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(intentRef);
    const current = snapshot.data() as CheckoutIntent | undefined;
    if (current?.claimToken !== claim.token || !["preparing", "creating"].includes(current.status)) {
      return;
    }

    transaction.set(intentRef, {
      status,
      ...(paymentId ? { paymentId } : {}),
      leaseExpiresAt: null,
      lastError: error instanceof Error ? error.message.slice(0, 500) : "Unexpected checkout error",
      updatedAt: nowIso(),
    }, { merge: true });
  });
}

function buildUserPendingPaymentUpdate(attempt: PaymentAttemptRecord) {
  return stripUndefined({
    paymentId: attempt.id,
    paymentMethod: attempt.paymentMethod,
    paymentStatus: attempt.status,
    pendingCheckoutPayment: buildPendingCheckoutPayment(attempt),
    pendingPixPayment:
      attempt.paymentMethod === "PIX"
        ? stripUndefined({
            paymentId: attempt.id,
            qrCode: attempt.qrCode,
            qrCodePayload: attempt.qrCodePayload,
            createdAt: attempt.createdAt,
            expiresAt: attempt.expiresAt,
            status: attempt.status,
            plan: attempt.plan,
          })
        : null,
    updatedAt: nowIso(),
  });
}

function buildPendingCheckoutPayment(attempt: PaymentAttemptRecord): PendingCheckoutPayment {
  return stripUndefined({
    paymentId: attempt.id,
    paymentMethod: attempt.paymentMethod,
    status: attempt.status,
    creditCardMode: attempt.creditCardMode,
    installmentCount: attempt.installmentCount,
    invoiceUrl: attempt.invoiceUrl,
    qrCode: attempt.qrCode,
    qrCodePayload: attempt.qrCodePayload,
    createdAt: attempt.createdAt,
    expiresAt: attempt.expiresAt,
    dueDate: attempt.dueDate,
    plan: attempt.plan,
  });
}

function getAttemptResponse(
  attempt: PaymentAttemptRecord,
  options?: { reusedExisting?: boolean; expired?: boolean; chargeStillOpen?: boolean }
): CheckoutStateResponse {
  const paid = isPaymentPaid(attempt.status);
  return {
    success: true,
    isPaid: paid,
    alreadyPremium: paid && attempt.plan === "lifetime",
    hasPendingPayment: !paid && (!options?.expired || options.chargeStillOpen === true),
    reusedExisting: options?.reusedExisting,
    expired: options?.expired,
    paymentId: attempt.id,
    paymentMethod: attempt.paymentMethod,
    creditCardMode: attempt.creditCardMode,
    installmentCount: attempt.installmentCount,
    status: attempt.status,
    invoiceUrl: attempt.invoiceUrl,
    requiresRedirect: attempt.paymentMethod === "CREDIT_CARD" && Boolean(attempt.invoiceUrl),
    qrCode: options?.expired ? undefined : attempt.qrCode,
    qrCodePayload: options?.expired ? undefined : attempt.qrCodePayload,
    expiresAt: attempt.expiresAt,
    dueDate: attempt.dueDate,
    plan: attempt.plan,
    reconciliationStatus: options?.expired ? "expired" : paid ? "paid" : "pending",
    reconciliationReason: options?.expired ? "expired" : "tracked_attempt",
  };
}

function shouldClearPendingPayment(status: string) {
  return [
    "DELETED",
    "REFUNDED",
    "REFUND_REQUESTED",
    "CHARGEBACK_REQUESTED",
    "CHARGEBACK_DISPUTE",
    "AWAITING_CHARGEBACK_REVERSAL",
    "DUNNING_REQUESTED",
    "DUNNING_RECEIVED",
  ].includes(status);
}

function shouldRevokePaymentEntitlement(status: string) {
  return [
    "REFUNDED",
    "REFUND_REQUESTED",
    "CHARGEBACK_REQUESTED",
    "CHARGEBACK_DISPUTE",
    "AWAITING_CHARGEBACK_REVERSAL",
  ].includes(status);
}

function sanitizeWebhookEventId(rawEventId: string) {
  return rawEventId.trim().replaceAll("/", "_").slice(0, 500);
}

type WebhookClaim =
  | { kind: "claimed"; token: string }
  | { kind: "completed" }
  | { kind: "processing" };

async function claimWebhookEvent(params: {
  eventId: string;
  providerEventId: string;
  event: string;
  payment: AsaasPayment;
  dateCreated?: string;
}): Promise<WebhookClaim> {
  const webhookRef = getAdminDb().collection(WEBHOOK_EVENTS_COLLECTION).doc(params.eventId);
  const claimToken = randomUUID();
  const claimedAt = nowIso();
  let claim: WebhookClaim = { kind: "claimed", token: claimToken };

  await getAdminDb().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(webhookRef);
    const existing = snapshot.data() as {
      processingStatus?: string;
      processingStartedAt?: string;
      attempts?: number;
    } | undefined;

    if (existing?.processingStatus === "completed") {
      claim = { kind: "completed" };
      return;
    }

    if (existing?.processingStatus === "processing") {
      const startedAt = Date.parse(existing.processingStartedAt || "");
      const leaseIsActive = Number.isFinite(startedAt) && Date.now() - startedAt < WEBHOOK_PROCESSING_LEASE_MS;
      if (leaseIsActive) {
        claim = { kind: "processing" };
        return;
      }
    }

    const minimalPaymentPayload = stripUndefined({
      id: params.payment.id,
      customer: params.payment.customer,
      billingType: params.payment.billingType,
      status: params.payment.status,
      value: params.payment.value,
      netValue: params.payment.netValue,
      dueDate: params.payment.dueDate,
      externalReference: params.payment.externalReference,
      invoiceNumber: params.payment.invoiceNumber,
    });

    transaction.set(webhookRef, {
      event: params.event,
      paymentId: params.payment.id,
      paymentStatus: params.payment.status,
      payload: stripUndefined({
        id: params.providerEventId,
        event: params.event,
        dateCreated: params.dateCreated,
        payment: minimalPaymentPayload,
      }),
      processingStatus: "processing",
      processingToken: claimToken,
      processingStartedAt: claimedAt,
      ...(!existing ? { receivedAt: claimedAt } : {}),
      updatedAt: claimedAt,
      attempts: (existing?.attempts ?? 0) + 1,
      lastError: null,
    }, { merge: true });
  });

  return claim;
}

async function finalizeWebhookEvent(params: {
  eventId: string;
  claimToken: string;
  outcome: "completed" | "failed";
  details?: Record<string, unknown>;
}) {
  const webhookRef = getAdminDb().collection(WEBHOOK_EVENTS_COLLECTION).doc(params.eventId);

  await getAdminDb().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(webhookRef);
    const currentToken = snapshot.data()?.processingToken;

    if (currentToken !== params.claimToken) {
      if (params.outcome === "completed") {
        throw new Error("WEBHOOK_EVENT_CLAIM_LOST");
      }
      return;
    }

    const finishedAt = nowIso();
    transaction.set(webhookRef, {
      ...(params.details ?? {}),
      processingStatus: params.outcome,
      updatedAt: finishedAt,
      ...(params.outcome === "completed"
        ? { completedAt: finishedAt, lastError: null }
        : { failedAt: finishedAt }),
    }, { merge: true });
  });
}

function buildUnresolvedVerificationResponse(params: {
  paymentId: string;
  status: string;
  reason: Extract<
    PaymentReconciliationReason,
    "provider_reference_match_without_plan" | "missing_attempt" | "missing_plan" | "user_mismatch"
  >;
}): PaymentVerificationResponse {
  return {
    isPaid: false,
    status: params.status,
    paymentId: params.paymentId,
    reconciliationStatus: "unresolved",
    reconciliationReason: params.reason,
    needsManualReconciliation: true,
  };
}

async function getUserDoc(userId: string) {
  return getAdminDb().collection(USER_COLLECTION).doc(userId).get();
}

async function getPaymentAttempt(paymentId: string) {
  return getAdminDb().collection(PAYMENT_ATTEMPTS_COLLECTION).doc(paymentId).get();
}

async function assertPaymentBelongsToUser(paymentId: string, userId: string) {
  const attemptDoc = await getPaymentAttempt(paymentId);
  if (attemptDoc.exists) {
    const attempt = attemptDoc.data() as PaymentAttemptRecord;
    if (attempt.userId !== userId) {
      throw new Error("FORBIDDEN_PAYMENT_ACCESS");
    }
    return { attempt };
  }

  const payment = await getPayment(paymentId);
  const checkout = await resolveCheckoutIntentForPayment(payment);
  if ((checkout?.userId ?? payment.externalReference) !== userId) {
    throw new Error("FORBIDDEN_PAYMENT_ACCESS");
  }

  return { attempt: null, payment, checkout };
}

function hasActiveInviteEntitlement(userData: UserPaymentSnapshot) {
  return Boolean(userData.inviteCodeUsed) && premiumPeriodActive(userData.subscriptionExpiresAt);
}

function normalizeAttemptFromLegacyUser(userId: string, userData: UserPaymentSnapshot): PaymentAttemptRecord | null {
  const legacyPix = userData.pendingPixPayment;
  if (!legacyPix?.paymentId || !legacyPix.plan) {
    return null;
  }

  return {
    id: legacyPix.paymentId,
    userId,
    asaasCustomerId: "",
    paymentMethod: "PIX",
    plan: legacyPix.plan,
    value: PAYMENT_VALUE,
    description: PAYMENT_DESCRIPTION,
    status: legacyPix.status || "PENDING",
    dueDate: formatDateDaysFromNow(1),
    qrCode: legacyPix.qrCode,
    qrCodePayload: legacyPix.qrCodePayload,
    expiresAt: legacyPix.expiresAt,
    externalReference: userId,
    billingType: "PIX",
    createdAt: legacyPix.createdAt || nowIso(),
    updatedAt: nowIso(),
  };
}

function buildAttemptFromTrackedPendingSnapshot(
  userId: string,
  payment: AsaasPayment,
  userData: UserPaymentSnapshot
): PaymentAttemptRecord | null {
  const pending = userData.pendingCheckoutPayment;
  if (pending?.paymentId === payment.id && pending.plan) {
    return stripUndefined({
      id: payment.id,
      userId,
      asaasCustomerId: payment.customer,
      paymentMethod: pending.paymentMethod,
      creditCardMode: pending.creditCardMode,
      installmentCount: pending.installmentCount,
      plan: pending.plan,
      value: payment.value,
      description: getPlanPricing(pending.plan).description,
      status: pending.status || "PENDING",
      dueDate: payment.dueDate,
      invoiceUrl: payment.invoiceUrl,
      qrCode: pending.qrCode,
      qrCodePayload: pending.qrCodePayload,
      expiresAt: pending.expiresAt,
      externalReference: payment.externalReference || userId,
      billingType: pending.paymentMethod,
      createdAt: pending.createdAt,
      updatedAt: nowIso(),
    });
  }

  const legacyPix = userData.pendingPixPayment;
  if (legacyPix?.paymentId === payment.id && legacyPix.plan) {
    return stripUndefined({
      id: payment.id,
      userId,
      asaasCustomerId: payment.customer,
      paymentMethod: "PIX" as const,
      plan: legacyPix.plan,
      value: payment.value,
      description: getPlanPricing(legacyPix.plan).description,
      status: legacyPix.status || "PENDING",
      dueDate: payment.dueDate,
      qrCode: legacyPix.qrCode,
      qrCodePayload: legacyPix.qrCodePayload,
      expiresAt: legacyPix.expiresAt,
      externalReference: payment.externalReference || userId,
      billingType: "PIX" as const,
      createdAt: legacyPix.createdAt || nowIso(),
      updatedAt: nowIso(),
    });
  }

  return null;
}

function buildPaymentAttemptFromAsaas(params: {
  payment: AsaasPayment;
  userId: string;
  asaasCustomerId: string;
  paymentMethod: CheckoutPaymentMethod;
  creditCardMode?: CreditCardCheckoutMode;
  value: number;
  description: string;
  plan: CheckoutPlan;
  installmentCount?: number;
  localCustomerId?: string;
  externalReference?: string;
  lastWebhookEvent?: string;
}): PaymentAttemptRecord {
  return {
    id: params.payment.id,
    userId: params.userId,
    localCustomerId: params.localCustomerId,
    asaasCustomerId: params.asaasCustomerId,
    paymentMethod: params.paymentMethod,
    creditCardMode: params.creditCardMode,
    installmentCount: params.installmentCount,
    plan: params.plan,
    value: params.value,
    description: params.description,
    status: params.payment.status,
    dueDate: params.payment.dueDate,
    invoiceUrl: params.payment.invoiceUrl,
    externalReference: params.externalReference || params.payment.externalReference || params.userId,
    billingType: params.paymentMethod,
    lastWebhookEvent: params.lastWebhookEvent,
    paidAt: isPaymentPaid(params.payment.status) ? nowIso() : undefined,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
}

function recoverableCheckout(intent: CheckoutIntent | undefined): intent is CheckoutIntent {
  return Boolean(intent && (intent.status === "creating" || intent.status === "reconciliation_required" ||
    intent.status === "pending" || intent.status === "paid"));
}

function attemptFromCheckoutIntent(intent: CheckoutIntent, payment: AsaasPayment): PaymentAttemptRecord | null {
  const { submission, userId, plan } = intent;
  const knownPayment = intent.paymentId === payment.id;
  const matchesSubmission = submission && payment.externalReference === submission.externalReference &&
    payment.customer === submission.customerId && payment.billingType === submission.paymentMethod &&
    (knownPayment || (submission.installmentCount === 1 && payment.value === submission.value));
  if (intent.paymentId && !knownPayment) return null;
  if (!matchesSubmission && !(knownPayment && !submission && payment.externalReference === userId)) return null;
  if (payment.billingType !== "PIX" && payment.billingType !== "CREDIT_CARD") return null;

  return buildPaymentAttemptFromAsaas({
    payment, userId, plan,
    asaasCustomerId: payment.customer,
    paymentMethod: payment.billingType,
    value: payment.value,
    description: getPlanPricing(plan).description,
    creditCardMode: payment.billingType === "CREDIT_CARD" ? "INVOICE_URL" : undefined,
    installmentCount: submission?.installmentCount,
    localCustomerId: submission?.localCustomerId,
  });
}

async function resolveCheckoutIntentForPayment(payment: AsaasPayment) {
  const intents = getAdminDb().collection(CHECKOUT_INTENTS_COLLECTION);
  const referenceId = checkoutReferenceIntentId(payment.externalReference);
  if (referenceId) {
    const intent = (await intents.doc(referenceId).get()).data() as CheckoutIntent | undefined;
    return recoverableCheckout(intent) && attemptFromCheckoutIntent(intent, payment) ? intent : undefined;
  }
  if (!payment.externalReference) return undefined;
  for (const plan of ["lifetime", "specialty"] as const) {
    const intent = (await intents.doc(getCheckoutIntentId(payment.externalReference, plan)).get()).data() as CheckoutIntent | undefined;
    if (recoverableCheckout(intent) && intent.paymentId === payment.id && attemptFromCheckoutIntent(intent, payment)) return intent;
  }
}

async function resolveTrackedPaymentAttempt(
  userId: string,
  payment: AsaasPayment,
  options?: { existingAttempt?: PaymentAttemptRecord | null; userData?: UserPaymentSnapshot; checkout?: CheckoutIntent }
): Promise<TrackedPaymentResolution> {
  const existingAttempt = options?.existingAttempt;
  if (existingAttempt) {
    if (existingAttempt.userId !== userId) {
      return { kind: "unresolved", reason: "user_mismatch" };
    }

    return {
      kind: "tracked",
      attempt: existingAttempt,
      reason: "tracked_attempt",
    };
  }

  if (options?.checkout) {
    const attempt = attemptFromCheckoutIntent(options.checkout, payment);
    if (attempt) return { kind: "tracked", attempt, reason: "tracked_checkout_intent", checkout: options.checkout };
  }

  const userDoc = options?.userData ? null : await getUserDoc(userId);
  const userData = options?.userData ?? ((userDoc?.data() as UserPaymentSnapshot | undefined) ?? undefined);
  if (userData) {
    const attemptFromPending = buildAttemptFromTrackedPendingSnapshot(userId, payment, userData);
    if (attemptFromPending) {
      return {
        kind: "tracked",
        attempt: attemptFromPending,
        reason: "tracked_pending_snapshot",
      };
    }
  }

  if ((payment.externalReference || "") === userId) {
    return { kind: "unresolved", reason: "provider_reference_match_without_plan" };
  }

  return { kind: "unresolved", reason: "missing_attempt" };
}

function paymentStatusCanAdvance(
  current: PaymentAttemptRecord,
  status: string,
  isWebhook: boolean,
  eventAt?: number
) {
  // A refunded charge cannot grant access again. A new charge has its own ID.
  if (status === "REFUNDED") {
    return true;
  }
  if (current.status === "REFUNDED") {
    return false;
  }

  const previousEventAt = current.lastWebhookAt;
  if (eventAt !== undefined && previousEventAt !== undefined && eventAt < previousEventAt) {
    return false;
  }

  if (shouldRevokePaymentEntitlement(current.status) && !shouldRevokePaymentEntitlement(status)) {
    // An undated or equally dated webhook cannot prove that a reversal was lifted.
    return isPaymentPaid(status) &&
      (!isWebhook || (eventAt !== undefined && previousEventAt !== undefined && eventAt > previousEventAt));
  }

  return !isPaymentPaid(current.status) || isPaymentPaid(status) || shouldRevokePaymentEntitlement(status);
}

function buildPendingClearUpdate(userData: UserPaymentSnapshot, paymentId: string) {
  const checkoutId = userData.pendingCheckoutPayment?.paymentId;
  const pixId = userData.pendingPixPayment?.paymentId;
  return {
    hasOtherPending: Boolean((checkoutId && checkoutId !== paymentId) || (pixId && pixId !== paymentId)),
    matchesPending: checkoutId === paymentId || pixId === paymentId,
    patch: {
      ...(checkoutId === paymentId ? { pendingCheckoutPayment: null } : {}),
      ...(pixId === paymentId ? { pendingPixPayment: null } : {}),
    },
  };
}

async function reconcilePayment(
  observed: PaymentAttemptRecord,
  payment: AsaasPayment,
  options: { webhook?: { event: string; dateCreated?: string }; checkout?: Pick<CheckoutIntent, "claimToken" | "paymentId"> } = {}
) {
  const db = getAdminDb();
  const attempts = db.collection(PAYMENT_ATTEMPTS_COLLECTION);
  const attemptRef = attempts.doc(observed.id);
  const userRef = db.collection(USER_COLLECTION).doc(observed.userId);
  const intentRef = db.collection(CHECKOUT_INTENTS_COLLECTION).doc(getCheckoutIntentId(observed.userId, observed.plan));
  const parsedEventAt = Date.parse(options.webhook?.dateCreated || "");
  const eventAt = Number.isFinite(parsedEventAt) ? parsedEventAt : undefined;
  const status = payment.deleted === true || options.webhook?.event === "PAYMENT_DELETED" ? "DELETED" : payment.status;

  return db.runTransaction(async (transaction) => {
    const [attemptSnapshot, userSnapshot, intentSnapshot] = await Promise.all([
      transaction.get(attemptRef), transaction.get(userRef), transaction.get(intentRef),
    ]);
    const current = (attemptSnapshot.data() as PaymentAttemptRecord | undefined) ?? observed;
    if (current.userId !== observed.userId || current.plan !== observed.plan || payment.id !== current.id) {
      throw new Error("INVALID_PAYMENT_RECONCILIATION_TARGET");
    }

    const intent = intentSnapshot.data() as CheckoutIntent | undefined;
    const checkout = options.checkout;
    if (checkout && (!recoverableCheckout(intent) || intent.userId !== current.userId || intent.plan !== current.plan ||
        (intent.paymentId && intent.paymentId !== payment.id) ||
        !(checkout.claimToken ? checkout.claimToken === intent.claimToken : checkout.paymentId === payment.id && intent.paymentId === payment.id))) {
      throw new Error("CHECKOUT_IN_PROGRESS");
    }

    const paid = isPaymentPaid(status);
    const clearing = shouldClearPendingPayment(status);
    const lookupStartedBeforeStatusChanged = !options.webhook && status !== "REFUNDED" &&
      (current.status !== observed.status || current.lastWebhookAt !== observed.lastWebhookAt);
    const confirmedRestored = options.webhook
      ? options.webhook.event === "PAYMENT_RESTORED" || (paid && eventAt !== undefined &&
        current.lastWebhookAt !== undefined && eventAt > current.lastWebhookAt)
      : payment.deleted === false || paid;
    const staleDeletedCharge = current.status === "DELETED" && status !== "DELETED" && status !== "REFUNDED" && !confirmedRestored;
    if (lookupStartedBeforeStatusChanged || staleDeletedCharge ||
        !paymentStatusCanAdvance(current, status, Boolean(options.webhook), eventAt)) {
      return { attempt: current, ignored: true };
    }

    const updatedAt = nowIso();
    const attempt: PaymentAttemptRecord = {
      ...current,
      status,
      dueDate: payment.dueDate,
      invoiceUrl: payment.invoiceUrl || current.invoiceUrl,
      paidAt: paid ? current.paidAt || updatedAt : current.paidAt,
      updatedAt,
      ...(options.webhook ? { lastWebhookEvent: options.webhook.event, lastWebhookAt: eventAt ?? current.lastWebhookAt } : {}),
    };
    const userData = (userSnapshot.data() as UserPaymentSnapshot | undefined) ?? {};
    const pending = buildPendingClearUpdate(userData, payment.id);
    const matchesDisplay = pending.matchesPending || userData.paymentId === payment.id;
    const entitlementId = userData.premiumPaymentId ||
      (userData.purchasedPlan === "lifetime" ? userData.paymentId : undefined);
    const reopeningIntent = !clearing && intent?.status === "cleared" && intent.paymentId === payment.id &&
      intent.userId === current.userId && intent.plan === current.plan &&
      (current.status === "OVERDUE" || current.status === "DELETED");
    const patch: Record<string, unknown> = {};

    if (paid || clearing) {
      Object.assign(patch, pending.patch);
    }
    if (paid) {
      if (!pending.hasOtherPending) {
        Object.assign(patch, { paymentId: payment.id, paymentMethod: attempt.paymentMethod, paymentStatus: status });
      }
      if (attempt.plan === "lifetime") {
        Object.assign(patch, {
          subscriptionStatus: "premium",
          purchasedPlan: "lifetime",
          premiumPaymentId: payment.id,
          premiumActivatedAt: userData.premiumPaymentId === payment.id && userData.premiumActivatedAt
            ? userData.premiumActivatedAt : updatedAt,
        });
      } else {
        Object.assign(patch, {
          lastSpecialtyPurchasePaymentId: payment.id,
          lastSpecialtyPurchaseAt: userData.lastSpecialtyPurchasePaymentId === payment.id && userData.lastSpecialtyPurchaseAt
            ? userData.lastSpecialtyPurchaseAt : updatedAt,
        });
      }
    } else if (clearing) {
      if (matchesDisplay && !pending.hasOtherPending) {
        Object.assign(patch, { paymentStatus: null, paymentMethod: null });
      }
      if (attempt.plan === "lifetime" && shouldRevokePaymentEntitlement(status) && userSnapshot.exists) {
        Object.assign(patch, { lastReversedPaymentId: payment.id, lastReversedPaymentStatus: status });
        if (!entitlementId || entitlementId === payment.id) {
          const alternatives = await transaction.get(attempts.where("userId", "==", observed.userId));
          const alternative = alternatives.docs
            .map((document) => document.data() as PaymentAttemptRecord)
            .filter((record) => record.id !== payment.id && record.plan === "lifetime" && isPaymentPaid(record.status))
            .sort((left, right) => Date.parse(right.paidAt || right.updatedAt) - Date.parse(left.paidAt || left.updatedAt))[0];
          const preserveOtherOrigin = resolveSubscriptionAccess(userData) === "premium" &&
            userData.purchasedPlan !== "lifetime" && !entitlementId;
          Object.assign(patch, {
            subscriptionStatus: alternative || hasActiveInviteEntitlement(userData) || preserveOtherOrigin ? "premium" : "cancelled",
            purchasedPlan: alternative ? "lifetime" : null,
            premiumPaymentId: alternative?.id ?? null,
          });
          if (matchesDisplay && !pending.hasOtherPending) {
            Object.assign(patch, {
              paymentId: alternative?.id ?? null,
              paymentMethod: alternative?.paymentMethod ?? null,
              paymentStatus: alternative?.status ?? null,
            });
          }
        }
      }
    } else if (!pending.hasOtherPending && (checkout || reopeningIntent || matchesDisplay || (!userData.paymentId && !intent?.paymentId))) {
      Object.assign(patch, buildUserPendingPaymentUpdate(attempt));
    }

    transaction.set(attemptRef, stripUndefined(attempt), { merge: true });
    if (Object.keys(patch).length) {
      transaction.set(userRef, { ...patch, updatedAt }, { merge: true });
    }
    if (checkout || reopeningIntent || ((paid || clearing) && intent?.status !== "preparing" && intent?.status !== "creating" &&
        (!intent?.paymentId || intent.paymentId === payment.id))) {
      transaction.set(intentRef, {
        userId: attempt.userId,
        plan: attempt.plan,
        paymentId: payment.id,
        paymentMethod: attempt.paymentMethod,
        status: paid ? "paid" : clearing ? "cleared" : "pending",
        leaseExpiresAt: null,
        lastError: null,
        updatedAt,
        ...(!intentSnapshot.exists ? { createdAt: updatedAt } : {}),
      }, { merge: true });
    }

    return { attempt, ignored: false };
  });
}

async function recoverActiveCheckout(userId: string, plan: CheckoutPlan) {
  const intentSnapshot = await getAdminDb().collection(CHECKOUT_INTENTS_COLLECTION).doc(getCheckoutIntentId(userId, plan)).get();
  const intent = intentSnapshot.data() as CheckoutIntent | undefined;
  if (!intent || intent.userId !== userId || intent.plan !== plan) return null;
  const cleared = intent.status === "cleared";
  if (!cleared && !recoverableCheckout(intent)) return null;

  if (intent.paymentId) {
    const saved = await getPaymentAttempt(intent.paymentId);
    const attempt = saved.data() as PaymentAttemptRecord | undefined;
    // Older checkouts cleared overdue charges even though they could still be paid.
    if (attempt?.userId === userId && attempt.plan === plan && (!cleared || attempt.status === "OVERDUE")) {
      return reconcilePayment(attempt, await getPayment(attempt.id));
    }
  }
  if (cleared) return null;

  const submission = intent.submission;
  const reference = submission?.installmentCount === 1 ? submission.externalReference : null;
  const payment = intent.paymentId ? await getPayment(intent.paymentId) : reference ? await findPaymentByReference(reference) : null;
  const attempt = payment && attemptFromCheckoutIntent(intent, payment);
  return payment && attempt ? reconcilePayment(attempt, payment, { checkout: intent }) : null;
}

async function resolveActiveAttempt(userId: string, userData: UserPaymentSnapshot | undefined): Promise<PaymentAttemptRecord | null> {

  const activePaymentId = userData?.pendingCheckoutPayment?.paymentId || userData?.pendingPixPayment?.paymentId;

  if (activePaymentId) {
    const attemptDoc = await getPaymentAttempt(activePaymentId);
    const attempt = attemptDoc.data() as PaymentAttemptRecord | undefined;
    if (attempt?.userId === userId) return attempt;
  }

  return userData ? normalizeAttemptFromLegacyUser(userId, userData) : null;
}

function usablePixQr(attempt: PaymentAttemptRecord) {
  return Boolean(attempt.qrCode && attempt.qrCodePayload && Date.parse(attempt.expiresAt || "") > Date.now());
}

async function restorePixQr(attempt: PaymentAttemptRecord) {
  const qr = await getPixQrCode(attempt.id);
  if (!qr.encodedImage || !qr.payload) throw new Error("ASAAS_PIX_QR_CODE_INVALID");
  const qrFields = { qrCode: qr.encodedImage, qrCodePayload: qr.payload, expiresAt: normalizeProviderDate(qr.expirationDate, "PIX_EXPIRATION_DATE") };
  const db = getAdminDb();
  const attemptRef = db.collection(PAYMENT_ATTEMPTS_COLLECTION).doc(attempt.id);
  const userRef = db.collection(USER_COLLECTION).doc(attempt.userId);
  return db.runTransaction(async tx => {
    const [savedAttempt, user] = await Promise.all([tx.get(attemptRef), tx.get(userRef)]);
    const current = savedAttempt.data() as PaymentAttemptRecord | undefined;
    if (!current || current.userId !== attempt.userId || current.plan !== attempt.plan) throw new Error("INVALID_PAYMENT_RECONCILIATION_TARGET");
    if (isPaymentPaid(current.status) || shouldClearPendingPayment(current.status) || usablePixQr(current)) return current;

    const updated = { ...current, ...qrFields, updatedAt: nowIso() };
    tx.set(attemptRef, { ...qrFields, updatedAt: updated.updatedAt }, { merge: true });
    const data = (user.data() || {}) as UserPaymentSnapshot;
    if (buildPendingClearUpdate(data, attempt.id).matchesPending) {
      tx.set(userRef, buildUserPendingPaymentUpdate(updated), { merge: true });
    }
    return updated;
  });
}

async function presentCheckout(attempt: PaymentAttemptRecord, reusedExisting = false) {
  const activePix = attempt.paymentMethod === "PIX" && !isPaymentPaid(attempt.status) && !shouldClearPendingPayment(attempt.status);
  const current = activePix && !usablePixQr(attempt) ? await restorePixQr(attempt) : attempt;
  if (isPaymentPaid(current.status)) return getAttemptResponse(current, { reusedExisting });
  if (shouldClearPendingPayment(current.status)) return getAttemptResponse(current, { expired: true });
  // An expired code alone does not close the provider charge.
  if (activePix && !usablePixQr(current)) return getAttemptResponse(current, { expired: true, chargeStillOpen: true });
  return getAttemptResponse(current, { reusedExisting });
}

export async function getCheckoutState(userId: string, plan: CheckoutPlan = "lifetime"): Promise<CheckoutStateResponse> {
  assertPaymentsEnabled();
  assertCheckoutPlanEnabled(plan);
  const userDoc = await getUserDoc(userId);
  const userData = userDoc.data() as UserPaymentSnapshot | undefined;

  if (plan === "lifetime" && resolveSubscriptionAccess(userData) === "premium") {
    return {
      success: true,
      alreadyPremium: true,
      message: "Este usuario ja possui acesso premium.",
      reconciliationStatus: "already_premium",
      reconciliationReason: "already_premium",
    };
  }

  const active = await resolveActiveAttempt(userId, userData);
  const result = active ? await reconcilePayment(active, await getPayment(active.id)) : await recoverActiveCheckout(userId, plan);
  return result ? presentCheckout(result.attempt, true) : { success: true, hasPendingPayment: false };
}

export async function createCheckout(input: CheckoutRequestInput): Promise<CheckoutStateResponse> {
  assertPaymentsEnabled();
  const plan = input.plan ?? "lifetime";
  assertCheckoutPlanEnabled(plan);
  const paymentMethod = input.paymentMethod ?? "PIX";
  const creditCardMode: CreditCardCheckoutMode =
    paymentMethod === "CREDIT_CARD" ? input.creditCardMode ?? "INVOICE_URL" : "INVOICE_URL";
  if (creditCardMode !== "INVOICE_URL") {
    throw new Error("DIRECT_CARD_NOT_ALLOWED");
  }
  const installmentCount =
    paymentMethod === "CREDIT_CARD" && Number.isFinite(input.installmentCount)
      ? Math.min(MAX_CHECKOUT_INSTALLMENTS, Math.max(1, Math.trunc(input.installmentCount as number)))
      : 1;
  const { value: baseValue, description } = getPlanPricing(plan);
  const installmentTotals = calculateCheckoutInstallmentTotals(baseValue, installmentCount);
  const value = paymentMethod === "CREDIT_CARD" ? installmentTotals.totalAmount : baseValue;
  const existingState = await getCheckoutState(input.userId, plan);
  if (existingState.alreadyPremium || existingState.hasPendingPayment) {
    return existingState;
  }

  let claim: CheckoutIntentClaim;
  try {
    claim = await claimCheckoutIntent(input.userId, plan);
  } catch (error) {
    if (error instanceof Error && error.message === "CHECKOUT_ALREADY_TRACKED") {
      const trackedState = await getCheckoutState(input.userId, plan);
      if (trackedState.alreadyPremium || trackedState.hasPendingPayment) {
        return trackedState;
      }
    }
    throw error;
  }

  let paymentCreationStarted = false;
  let createdPaymentId: string | undefined;
  let tracked: PaymentAttemptRecord;

  try {
    const customer = await createOrGetCustomer(input.name, input.email, input.cpfCnpj);
    const reference = installmentCount === 1 ? checkoutReference(claim) : claim.userId;
    await beginCheckoutSubmission(claim, {
      externalReference: reference, customerId: customer.id, paymentMethod, value, installmentCount, localCustomerId: input.localCustomerId,
    });
    paymentCreationStarted = true;
    const payment = paymentMethod === "PIX" ? await createPixPayment(customer.id, value, description, reference)
      : await createCreditCardPayment({
        customer: customer.id, value, description, dueDate: formatDateDaysFromNow(CARD_DUE_DAYS),
        externalReference: reference, installmentCount,
      });
    if (!payment?.id) throw new Error("ASAAS_PAYMENT_ID_INVALID");
    createdPaymentId = payment.id;

    const attempt = buildPaymentAttemptFromAsaas({
      payment,
      userId: input.userId,
      asaasCustomerId: customer.id,
      paymentMethod,
      creditCardMode: paymentMethod === "CREDIT_CARD" ? creditCardMode : undefined,
      value,
      description,
      plan,
      installmentCount,
      localCustomerId: input.localCustomerId,
      externalReference: reference,
    });

    const result = await reconcilePayment(attempt, payment, { checkout: { claimToken: claim.token } });
    tracked = result.attempt;
  } catch (error) {
    const rejectedBeforeCreation = error instanceof AsaasApiError && [400, 401, 403, 422].includes(error.status);
    const reconciliationRequired = Boolean(createdPaymentId || (paymentCreationStarted && !rejectedBeforeCreation));
    const intentStatus = reconciliationRequired ? "reconciliation_required" : "failed";

    await finalizeCheckoutIntent(claim, intentStatus, error, createdPaymentId);
    if (reconciliationRequired) {
      console.error("[payments] checkout_reconciliation_required", {
        intentId: claim.id,
        plan,
        paymentMethod,
        error: error instanceof Error ? error.message : "Unexpected checkout error",
      });
    }
    throw error;
  }
  // The provider charge is durable before fetching its resumable payment instructions.
  return presentCheckout(tracked);
}

export async function verifyPaymentStatus(userId: string, paymentId: string): Promise<PaymentVerificationResponse> {
  assertPaymentsEnabled();
  const ownership = await assertPaymentBelongsToUser(paymentId, userId);
  const payment = ownership.payment ?? await getPayment(paymentId);
  const resolution = await resolveTrackedPaymentAttempt(userId, payment, { existingAttempt: ownership.attempt, checkout: ownership.checkout });

  if (resolution.kind === "unresolved") {
    console.error("[payments] verification_reconciliation_unresolved", {
      paymentId: payment.id,
      reason: resolution.reason,
      status: payment.status,
    });
    return buildUnresolvedVerificationResponse({
      paymentId: payment.id,
      status: payment.status,
      reason: resolution.reason,
    });
  }

  const { attempt } = await reconcilePayment(resolution.attempt, payment, { checkout: resolution.checkout });
  const isPaid = isPaymentPaid(attempt.status);
  const unpaidStatus = shouldClearPendingPayment(attempt.status) ? "cleared" : "pending";
  return {
    isPaid,
    status: attempt.status,
    paymentId: attempt.id,
    plan: attempt.plan,
    reconciliationStatus: isPaid ? "paid" : unpaidStatus,
    reconciliationReason: isPaid ? resolution.reason : unpaidStatus,
  };
}

export async function handleAsaasWebhook(payload: {
  id?: string;
  event?: string;
  dateCreated?: string;
  payment?: AsaasPayment;
}) {
  const { event, payment } = payload;
  const rawEventId = typeof payload.id === "string" ? payload.id.trim() : "";

  if (!rawEventId || !event || !payment?.id) {
    throw new Error("INVALID_ASAAS_WEBHOOK_PAYLOAD");
  }

  const webhookEventId = sanitizeWebhookEventId(rawEventId);
  const claim = await claimWebhookEvent({
    eventId: webhookEventId,
    providerEventId: rawEventId,
    event,
    payment,
    dateCreated: payload.dateCreated,
  });

  if (claim.kind === "completed") {
    return { success: true, duplicated: true, ignoredEvent: event };
  }

  if (claim.kind === "processing") {
    throw new Error("WEBHOOK_EVENT_IN_PROGRESS");
  }

  try {
    const attemptDoc = await getPaymentAttempt(payment.id);
    const attempt: PaymentAttemptRecord | null = attemptDoc.exists
      ? (attemptDoc.data() as PaymentAttemptRecord)
      : null;

    const checkout = attempt ? undefined : await resolveCheckoutIntentForPayment(payment);
    const providerReference = payment.externalReference;
    const matchesAttempt = !providerReference || providerReference === attempt?.externalReference || providerReference === attempt?.userId;
    const userId = checkout?.userId || (matchesAttempt ? attempt?.userId : undefined) ||
      (checkoutReferenceIntentId(providerReference) ? undefined : providerReference);
    if (!userId) {
      throw new Error("Nao foi possivel determinar o usuario local para o pagamento recebido.");
    }

    const userDoc = await getUserDoc(userId);
    const userData = userDoc.data() as UserPaymentSnapshot | undefined;
    const resolution = await resolveTrackedPaymentAttempt(userId, payment, {
      existingAttempt: attempt,
      userData,
      checkout,
    });

    if (resolution.kind === "unresolved") {
      console.error("[payments] webhook_reconciliation_unresolved", {
        eventId: rawEventId,
        paymentId: payment.id,
        event,
        reason: resolution.reason,
      });
      await finalizeWebhookEvent({
        eventId: webhookEventId,
        claimToken: claim.token,
        outcome: "completed",
        details: {
          reconciliationStatus: "unresolved",
          reconciliationReason: resolution.reason,
          userId,
          needsManualReconciliation: true,
        },
      });

      return {
        success: true,
        paymentId: payment.id,
        ignoredEvent: event,
        reconciliationStatus: "unresolved",
        reconciliationReason: resolution.reason,
        needsManualReconciliation: true,
      };
    }

    const reconciled = await reconcilePayment(resolution.attempt, payment, {
      webhook: { event, dateCreated: payload.dateCreated },
      checkout: resolution.checkout,
    });
    const paid = isPaymentPaid(reconciled.attempt.status);
    const unpaidStatus = shouldClearPendingPayment(reconciled.attempt.status) ? "cleared" : "pending";
    const reconciliationStatus = paid ? "paid" : unpaidStatus;
    const reconciliationReason = paid ? resolution.reason : unpaidStatus;
    await finalizeWebhookEvent({
      eventId: webhookEventId,
      claimToken: claim.token,
      outcome: "completed",
      details: {
        reconciliationStatus,
        reconciliationReason,
        userId,
        needsManualReconciliation: false,
      },
    });

    return {
      success: true,
      ...(paid && !reconciled.ignored ? { grantedAccess: true } : { ignoredEvent: event }),
      paymentId: payment.id,
      reconciliationStatus,
      reconciliationReason,
    };
  } catch (error) {
    console.error("[payments] webhook_processing_failed", {
      eventId: rawEventId,
      paymentId: payment.id,
      event,
      error: error instanceof Error ? error.message : "Unexpected webhook error",
    });
    await finalizeWebhookEvent({
      eventId: webhookEventId,
      claimToken: claim.token,
      outcome: "failed",
      details: {
        lastError: error instanceof Error ? error.message.slice(0, 500) : "Unexpected webhook error",
      },
    });
    throw error;
  }
}
