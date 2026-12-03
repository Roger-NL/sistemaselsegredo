import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getRequestPrincipal } from "@/server/auth/principal";
import { SessionVerificationUnavailable } from "@/server/auth/session-verification";
import { AdminLogin } from "@/features/admin/AdminLogin";
import { AdminSessionUnavailable } from "@/features/admin/AdminSessionUnavailable";
import "@/features/admin/admin.css";

export const metadata: Metadata = { title: "Acesso à administração", robots: { index: false, follow: false } };
export default async function AdminLoginPage() {
  let principal;
  try { principal = await getRequestPrincipal(); }
  catch (error) {
    if (error instanceof SessionVerificationUnavailable) return <AdminSessionUnavailable path="/adm/entrar" />;
    throw error;
  }
  if (principal?.role === "admin" && (!principal.accountStatus || principal.accountStatus === "active")) redirect("/adm");
  return <AdminLogin />;
}
