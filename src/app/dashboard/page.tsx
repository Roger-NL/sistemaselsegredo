import type { Metadata, Viewport } from "next";
import { cache } from "react";
import { Dashboard } from "@/features/dashboard/Dashboard";
import { GuestLibrary } from "@/features/dashboard/GuestLibrary";
import { StudentAccountUnavailable } from "@/features/dashboard/StudentAccountUnavailable";
import { getFirstDayAccountReading } from "@/server/first-day/reading";
import { getDashboardAccount } from "@/server/dashboard/account";
import { SessionVerificationUnavailable } from "@/server/auth/session-verification";

export const viewport: Viewport = { themeColor: "#251e27" };

const dashboardAccount = cache(getDashboardAccount);

export async function generateMetadata(): Promise<Metadata> {
  const signedInMetadata: Metadata = { title: "Meu painel", robots: { index: false, follow: false } };
  try {
    if (await dashboardAccount()) return signedInMetadata;
  } catch (error) {
    if (error instanceof SessionVerificationUnavailable) return signedInMetadata;
    throw error;
  }
  return {
    title: "Galeria de histórias",
    description: "Aprenda inglês com histórias interativas. Comece First Day gratuitamente na biblioteca do BasedSpeak.",
    alternates: { canonical: "/dashboard" },
    robots: { index: true, follow: true },
  };
}

export default async function DashboardPage() {
  let account;
  try { account = await dashboardAccount(); }
  catch (error) {
    if (error instanceof SessionVerificationUnavailable) return <StudentAccountUnavailable />;
    throw error;
  }
  if (!account) return <GuestLibrary />;
  const { uid, ...profile } = account;
  const reading = await getFirstDayAccountReading(uid).catch(() => null);
  if (!reading) return <StudentAccountUnavailable />;
  return <Dashboard key={uid} account={profile} accountReading={reading} />;
}
