"use client";

import { createContext, useContext, useSyncExternalStore } from "react";
import { EnglishWords } from "./WordMeaning";
import type { DialogueClip, FirstDayVoiceClip } from "./narration";
import { firstDayWordTimes } from "./first-day-word-times";

type WordRange = number | readonly [first: number, last: number];
type TranslationTrack = `${Exclude<DialogueClip, "challenge-door">}-pt` | "door-answer-pt";
export type ReadAlongTrack = FirstDayVoiceClip | TranslationTrack;
type ActiveWord = { clip: FirstDayVoiceClip; index: number };
type Translation = readonly [english: DialogueClip, portuguese: TranslationTrack, words: readonly (readonly [WordRange, WordRange])[]];

// Inclusive ranges keep expressions such as "by the way" and "eu sou" together.
const translations: readonly Translation[] = [
  ["learner-seat", "learner-seat-pt", [[0, 0], [[1, 2], 1], [3, 2], [4, 3]]],
  ["ana-sure", "ana-sure-pt", [[0, 0]]],
  ["rafael-intro", "rafael-intro-pt", [[0, [1, 2]], [1, [3, 4]], [[2, 4], 0]]],
  ["ana-intro", "ana-intro-pt", [[0, [0, 1]], [1, [2, 3]]]],
  ["example-window", "example-window-pt", [[[0, 1], 0], [[2, 3], 1]]],
  ["example-seat", "example-seat-pt", [[[0, 1], 0], [2, 1], [3, 2]]],
  ["example-comic", "example-comic-pt", [[[0, 1], 0], [[2, 3], 1]]],
  ["challenge-door", "door-answer-pt", [[[0, 1], 0], [2, 1], [3, 2], [4, 3]]],
  ["ana-door-reply", "ana-door-reply-pt", [[0, 0], [1, 1], [2, 2], [[3, 4], [3, 4]]]],
];

function contains(range: WordRange | undefined, index: number) {
  return typeof range === "number" ? range === index : range !== undefined && index >= range[0] && index <= range[1];
}

export function matchingWords(track: ReadAlongTrack, active: ActiveWord | null): WordRange | undefined {
  if (!active) return;
  if (track === active.clip) return active.index;
  for (const [en, pt, words] of translations) {
    if (active.clip === en && track === pt) return words.find(([from]) => contains(from, active.index))?.[1];
  }
}

// Use media time so the highlight follows replays, buffering and changes in playback rate.
// Only publish on a word boundary. Text that isn't active keeps the same snapshot.
export function createReadAlong() {
  let active: ActiveWord | null = null;
  const listeners = new Set<() => void>();
  function publish(clip: FirstDayVoiceClip, index: number) {
    if (index < 0 ? active === null : active?.clip === clip && active.index === index) return;
    active = index < 0 ? null : { clip, index };
    listeners.forEach(listener => listener());
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    getSnapshot: () => active,
    follow(player: HTMLAudioElement, clip: FirstDayVoiceClip) {
      const times = firstDayWordTimes[clip];
      const singleWord = clip.startsWith("word-");
      if (!times && !singleWord) return;
      let timer: number | undefined;
      let buffering = false;
      const clear = () => {
        window.clearTimeout(timer);
        publish(clip, -1);
      };
      function refresh() {
        window.clearTimeout(timer);
        if (buffering || player.paused || player.ended || player.seeking || player.readyState < 2) {
          publish(clip, -1);
          return;
        }
        if (singleWord) {
          publish(clip, 0);
          return;
        }
        const now = player.currentTime * 100;
        const index = times?.findIndex(([, end]) => now < end) ?? -1;
        const span = times?.[index];
        const reading = span !== undefined && now >= span[0];
        publish(clip, reading ? index : -1);
        if (span && player.playbackRate > 0) {
          const boundary = reading ? span[1] : span[0];
          timer = window.setTimeout(refresh, Math.max(16, (boundary - now) * 10 / player.playbackRate));
        }
      }
      function onPlaying() { buffering = false; refresh(); }
      function onWaiting() { buffering = true; clear(); }
      const events = {
        playing: onPlaying, waiting: onWaiting, timeupdate: refresh, ratechange: refresh,
        seeking: clear, seeked: onPlaying, pause: clear, ended: clear, error: clear,
      };
      for (const [event, handler] of Object.entries(events)) player.addEventListener(event, handler);
      refresh();
      return () => {
        for (const [event, handler] of Object.entries(events)) player.removeEventListener(event, handler);
        clear();
      };
    },
  };
}

export const ReadAlongContext = createContext<ReturnType<typeof createReadAlong> | null>(null);
const subscribeEmpty = () => () => {};
const readEmpty = () => undefined;

export function ReadAlongText({ track, text, offset = 0, glossary = false }: {
  track: ReadAlongTrack;
  text: string;
  offset?: number;
  glossary?: boolean;
}) {
  const store = useContext(ReadAlongContext);
  const highlighted = useSyncExternalStore(
    store?.subscribe ?? subscribeEmpty,
    () => matchingWords(track, store?.getSnapshot() ?? null),
    readEmpty,
  );
  let word = offset;
  return text.split(/(\s+)/).map((part, index) => {
    if (!part.trim()) return part;
    const current = contains(highlighted, word++);
    return <span key={index} data-read-along-active={current || undefined}>
      {glossary ? <EnglishWords text={part}/> : part}
    </span>;
  });
}
