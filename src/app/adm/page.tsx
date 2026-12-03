import type { Metadata } from "next";
import { AdminWorkspace } from "@/features/admin/AdminWorkspace";
import { AdminSessionUnavailable } from "@/features/admin/AdminSessionUnavailable";
import "@/features/admin/admin.css";
import { getRequestPrincipal } from "@/server/auth/principal";
import { SessionVerificationUnavailable } from "@/server/auth/session-verification";
import { redirect } from "next/navigation";

export const metadata: Metadata = {
  title: "Administração",
  description: "Área de gestão do BasedSpeak.",
  robots: { index: false, follow: false },
};

export default async function AdminPage() {
  let principal;
  try { principal = await getRequestPrincipal(); }
  catch (error) {
    if (error instanceof SessionVerificationUnavailable) return <AdminSessionUnavailable path="/adm" />;
    throw error;
  }
  if (!principal || principal.role !== "admin" || (principal.accountStatus && principal.accountStatus !== "active")) redirect("/adm/entrar");
  return <AdminWorkspace />;
}
