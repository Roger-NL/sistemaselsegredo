"use client";

import Link from "next/link";
import type { ComponentProps, MouseEvent } from "react";
import { createFirstDayProgressStore } from "./first-day-progress";
import { firstDayVoiceRate, firstDayVoiceUrl } from "./narration";

let pending: HTMLAudioElement | null = null;

export function takeCoverAudio() {
  const player = pending;
  pending = null;
  return player;
}

export function FirstDayLink({ onClick, reading, ...props }: Omit<ComponentProps<typeof Link>, "href"> & {
  reading?: { position: number; sound: boolean };
}) {
  function enter(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event);
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const { position, sound } = reading ?? createFirstDayProgressStore().getSnapshot();
    pending?.pause();
    pending = null;
    if (position > 0 || !sound) return;
    const player = pending = new Audio(firstDayVoiceUrl("cover"));
    player.playbackRate = firstDayVoiceRate("cover");
    void player.play()?.catch(() => {});
  }
  return <Link {...props} href="/first-day" onClick={enter} />;
}
