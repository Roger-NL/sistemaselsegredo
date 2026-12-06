import type { Metadata, Viewport } from "next";
import { getDashboardIdentity } from "@/server/dashboard/account";
import { SessionVerificationUnavailable } from "@/server/auth/session-verification";
import { getAdminAuth } from "@/server/firebase";
import { getFirstDayAccountReading } from "@/server/first-day/reading";
import { isTestOwner, isTestOwnerUid } from "@/server/superuser/policy";
import { StudentAccountUnavailable } from "@/features/dashboard/StudentAccountUnavailable";
import { FirstDay } from "@/features/first-day/FirstDay";
import { coverSources, pages, partOnePortraitMedia, storyImage, usesCleanReading } from "@/features/first-day/content";

export const viewport: Viewport = { themeColor: "#29212a" };

export const metadata: Metadata = {
  title: "First Day",
  description: "Leia First Day. Monte suas primeiras frases em inglês e converse com Ana no gibi interativo da BasedSpeak.",
  alternates: { canonical: "/first-day" },
};

async function allowsDevMode(uid: string) {
  if (!isTestOwnerUid(uid)) return false;
  try { return isTestOwner(await getAdminAuth().getUser(uid)); }
  catch { return false; }
}

export default async function FirstDayPage() {
  let identity;
  try { identity = await getDashboardIdentity(); }
  catch (error) {
    if (error instanceof SessionVerificationUnavailable) return <StudentAccountUnavailable />;
    throw error;
  }
  const [accountReading, canUseDevMode] = identity
    ? await Promise.all([getFirstDayAccountReading(identity.uid).catch(() => null), allowsDevMode(identity.uid)])
    : [undefined, false] as const;
  if (accountReading === null) return <StudentAccountUnavailable />;
  const openingScenes = pages.slice(0, 2).filter(usesCleanReading);
  const desktopMedia = `not all and ${partOnePortraitMedia}`;
  return <>
    {coverSources.map(({ media, src }) => <link key={src} rel="preload" as="image" href={src} media={media} fetchPriority="high" />)}
    {openingScenes.flatMap((page, index) => [true, false].map(portrait => {
      const image = storyImage(page, portrait);
      return <link key={image.src} rel="preload" as="image" href={image.src}
        media={portrait ? partOnePortraitMedia : desktopMedia} fetchPriority={index === 0 ? "high" : "low"} />;
    }))}
    <FirstDay key={accountReading?.uid} accountReading={accountReading} canUseDevMode={canUseDevMode} />
  </>;
}
