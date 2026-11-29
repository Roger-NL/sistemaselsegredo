"use client";

import { createContext, useContext, useMemo, useSyncExternalStore } from "react";
import { EnglishWords } from "./WordMeaning";
import type { DialogueClip, FirstDayVoiceClip } from "./narration";
import { firstDayDubWordTimes, firstDayWordTimes } from "./first-day-word-times";
import { dubbedRecordings } from "./first-day-dub-word-times";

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

const studyDialogue: Partial<Record<FirstDayVoiceClip, DialogueClip>> = {
  "dub-p06-seat": "example-seat",
  "dub-p06-open": "example-window",
};

function contains(range: WordRange | undefined, index: number) {
  return typeof range === "number" ? range === index : range !== undefined && index >= range[0] && index <= range[1];
}

export function matchingWords(track: ReadAlongTrack, active: ActiveWord | null): WordRange | undefined {
  if (!active) return;
  const spoken = studyDialogue[active.clip] ?? active.clip;
  if (track === active.clip || track === spoken) return active.index;
  for (const [en, pt, words] of translations) {
    if (spoken === en && track === pt) return words.find(([from]) => contains(from, active.index))?.[1];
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
      const times = firstDayWordTimes[clip] ?? firstDayDubWordTimes[clip] ?? dubbedRecordings[clip]?.times;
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

function lexeme(word: string) {
  return word.toLowerCase().normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "");
}

/** Match the printed words to the recording, allowing for punctuation, excerpts and transcription slips. */
function dubbedWordMap(spoken: string, printed: string) {
  const source = spoken.trim().split(/\s+/).map(lexeme);
  const target = printed.trim().split(/\s+/).map(lexeme);
  const consecutive = source.findIndex((_, start) =>
    target.every((word, index) => word === source[start + index]));
  const indices: (number | undefined)[] = Array(source.length).fill(undefined);
  if (consecutive >= 0) {
    target.forEach((_, index) => { indices[consecutive + index] = index; });
    return indices;
  }

  // A short longest common subsequence preserves order when the two phrasings differ.
  const lengths = Array.from({ length: source.length + 1 }, () => new Uint16Array(target.length + 1));
  for (let i = source.length - 1; i >= 0; i--) {
    for (let j = target.length - 1; j >= 0; j--) {
      lengths[i][j] = source[i] === target[j] ? 1 + lengths[i + 1][j + 1]
        : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
    }
  }

  if (source.length === target.length && lengths[0][0] >= Math.max(2, source.length * .8)) {
    return target.map((_, index) => index);
  }
  for (let i = 0, j = 0; i < source.length && j < target.length;) {
    if (source[i] === target[j]) indices[i++] = j++;
    else if (lengths[i + 1][j] >= lengths[i][j + 1]) i++;
    else j++;
  }
  return indices;
}

export function DubbedText({ track, text, glossary = false }: {
  track?: FirstDayVoiceClip;
  text: string;
  glossary?: boolean;
}) {
  const store = useContext(ReadAlongContext);
  const recording = track && dubbedRecordings[track];
  const words = useMemo(() => recording ? dubbedWordMap(recording.words, text) : undefined, [recording, text]);
  const highlighted = useSyncExternalStore(
    words ? store?.subscribe ?? subscribeEmpty : subscribeEmpty,
    () => {
      const active = store?.getSnapshot();
      return active && active.clip === track ? words?.[active.index] : undefined;
    },
    readEmpty,
  );
  return words ? renderWords(text, highlighted, 0, glossary, true) : glossary ? <EnglishWords text={text}/> : text;
}

function renderWords(text: string, highlighted: WordRange | undefined, offset: number, glossary: boolean, underline = false) {
  let word = offset;
  return text.split(/(\s+)/).map((part, index) => {
    if (!part.trim()) return part;
    const current = contains(highlighted, word++);
    return <span key={index} data-read-along-active={current || undefined}
      data-read-along-underline={underline && current || undefined}>
      {glossary ? <EnglishWords text={part}/> : part}
    </span>;
  });
}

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
  return renderWords(text, highlighted, offset, glossary);
}
