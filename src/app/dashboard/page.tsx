import type { Metadata, Viewport } from "next";
import { Dashboard } from "@/features/dashboard/Dashboard";
import { GuestLibrary } from "@/features/dashboard/GuestLibrary";
import { getFirstDayAccountReading } from "@/server/first-day/reading";
import { getDashboardAccount } from "@/server/dashboard/account";

export const viewport: Viewport = { themeColor: "#251e27" };

export const metadata: Metadata = {
  title: "Meu painel",
  description: "Seu espaço no BasedSpeak. Continue a leitura, acompanhe seu avanço e acesse sua conta.",
  robots: { index: false, follow: false },
};

export default async function DashboardPage() {
  const account = await getDashboardAccount();
  if (!account) return <GuestLibrary />;
  const { uid, ...profile } = account;
  const reading = await getFirstDayAccountReading(uid);
  return <Dashboard key={uid} account={profile} accountReading={reading} />;
}
