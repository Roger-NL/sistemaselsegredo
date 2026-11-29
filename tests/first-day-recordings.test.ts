import { statSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { pages } from "@/features/first-day/content";
import { dubChapter, dubEnding, dubPage, dubTutorial, dubTutorialActions } from "@/features/first-day/first-day-dub";
import { dialogue, firstDayVoiceUrl, narration, wordVoices, type FirstDayVoiceClip } from "@/features/first-day/narration";
import { prologue } from "@/features/first-day/prologue";
import { firstDayWordTimes } from "@/features/first-day/first-day-word-times";
import { matchingWords } from "@/features/first-day/ReadAlongText";

it("keeps the introduction pieces, spoken line and Portuguese translation in sync", () => {
  const page = pages.find(page => page.id === "meet-ana");
  if (page?.part !== 1 || page.kind !== "Ação") throw new Error("Missing introduction");
  expect(page.words.join(" ")).toBe("I’m Rafael, by the way.");
  expect(dialogue[page.voice].text).toBe(page.words.join(" "));
  expect(page.translations.at(-1)).toBe("Aliás, eu sou o Rafael.");
});

it("ships a recording for every selectable word and every locally recorded line", () => {
  const clips = new Set<FirstDayVoiceClip>(Object.values(wordVoices));
  for (const panel of Object.values(prologue)) {
    if (panel.audio) clips.add(panel.audio);
    for (const piece of panel.pieces) clips.add(piece.voice);
  }
  for (const id of Object.keys({ ...dialogue, ...narration }) as Array<keyof typeof dialogue | keyof typeof narration>) {
    clips.add(id);
  }
  for (const clip of [...Object.values(dubChapter).flat(), ...Object.values(dubTutorial).flat(), ...dubEnding,
    ...dubTutorialActions.intro, ...dubTutorialActions.drag.flat()]) clips.add(clip);
  for (const page of pages) {
    const dub = dubPage(page.id);
    expect(dub, page.id).toBeDefined();
    if (!dub) continue;
    const frames = dub.frames?.flatMap(frame => [...(frame.intro ?? []), ...(frame.answer ?? []), ...(frame.after ?? [])]) ?? [];
    const rounds = dub.rounds?.flatMap(round => [...(round.prompt ?? []), ...(round.answer ?? []), ...(round.hint ?? [])]) ?? [];
    for (const clip of [...dub.intro, ...(dub.study ?? []), ...frames, ...rounds, ...(dub.complete ?? [])]) clips.add(clip);
  }
  for (const clip of clips) {
    const pathname = firstDayVoiceUrl(clip);
    expect(statSync(join(process.cwd(), "public", pathname)).size, pathname).toBeGreaterThan(0);
  }
});

it("places the timed words of every Part 1 recording in transcript order", () => {
  const recordings = { ...narration, ...dialogue };
  for (const [id, times] of Object.entries(firstDayWordTimes)) {
    const { text } = recordings[id as keyof typeof recordings];
    if (!times) throw new Error(`Missing word timing for ${id}`);
    expect(times, id).toHaveLength(text.split(/\s+/).length);
    let previousEnd = 0;
    for (const [start, end] of times) {
      expect(start, id).toBeGreaterThanOrEqual(previousEnd);
      expect(end, id).toBeGreaterThan(start);
      previousEnd = end;
    }
  }
});

it("tracks Portuguese narration directly and maps English dialogue to its written translation", () => {
  expect(matchingWords("lunchtime-pt", { clip: "lunchtime-pt", index: 3 })).toBe(3);
  expect(matchingWords("empty-chair-pt", { clip: "lunchtime-pt", index: 6 })).toBeUndefined();
  expect(matchingWords("learner-seat-pt", { clip: "learner-seat", index: 2 })).toBe(1);
  expect(matchingWords("rafael-intro-pt", { clip: "rafael-intro", index: 4 })).toBe(0);
  expect(matchingWords("example-seat-pt", { clip: "example-seat", index: 2 })).toBe(1);
  expect(matchingWords("example-seat-pt", { clip: "dub-p06-seat", index: 2 })).toBe(1);
});
