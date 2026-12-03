import "server-only";

const rejectedCredentials = new Set([
  "auth/id-token-expired",
  "auth/id-token-revoked",
  "auth/invalid-id-token",
  "auth/session-cookie-expired",
  "auth/session-cookie-revoked",
  "auth/user-disabled",
  "auth/user-not-found",
]);

export class SessionVerificationUnavailable extends Error {
  constructor() {
    super("A verificação da sessão está temporariamente indisponível. Tente novamente.");
    this.name = "SessionVerificationUnavailable";
  }
}

export function isRejectedFirebaseCredential(error: unknown) {
  if (!error || typeof error !== "object" || !("code" in error) || typeof error.code !== "string") return false;
  if (rejectedCredentials.has(error.code)) return true;
  // Firebase also reports public-key download failures as argument errors. Only
  // the SDK's explicit token-validation messages establish credential rejection.
  return error.code === "auth/argument-error" && "message" in error && typeof error.message === "string" &&
    /^(?:Decoding Firebase (?:ID token|session cookie) failed\.|Firebase (?:ID token|session cookie) has |verify(?:IdToken|SessionCookie)\(\) expects )/.test(error.message);
}
