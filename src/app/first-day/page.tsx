import type { Metadata, Viewport } from "next";
import { getDashboardIdentity } from "@/server/dashboard/account";
import { getFirstDayAccountReading } from "@/server/first-day/reading";
import { FirstDay } from "@/features/first-day/FirstDay";
import { coverSources, pages, partOnePortraitMedia, storyImage, usesCleanReading } from "@/features/first-day/content";

export const viewport: Viewport = { themeColor: "#29212a" };

export const metadata: Metadata = {
  title: "First Day",
  description: "Leia First Day. Monte suas primeiras frases em inglês e converse com Ana no gibi interativo da BasedSpeak.",
  alternates: { canonical: "/first-day" },
};

export default async function FirstDayPage() {
  const identity = await getDashboardIdentity();
  const accountReading = identity ? await getFirstDayAccountReading(identity.uid) : undefined;
  const openingScenes = pages.slice(0, 2).filter(usesCleanReading);
  const desktopMedia = `not all and ${partOnePortraitMedia}`;
  return <>
    {coverSources.map(({ media, src }) => <link key={src} rel="preload" as="image" href={src} media={media} fetchPriority="high" />)}
    {openingScenes.flatMap((page, index) => [true, false].map(portrait => {
      const image = storyImage(page, portrait);
      return <link key={image.src} rel="preload" as="image" href={image.src}
        media={portrait ? partOnePortraitMedia : desktopMedia} fetchPriority={index === 0 ? "high" : "low"} />;
    }))}
    <FirstDay accountReading={accountReading} />
  </>;
}
