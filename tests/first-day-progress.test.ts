// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { pages } from "@/features/first-day/content";
import { chapterOpeningAt, createFirstDayProgressStore, resetFirstDayProgress } from "@/features/first-day/first-day-progress";
import { getSequelSteps } from "@/features/first-day/sequel-content";
import { sequelWordBank } from "@/features/first-day/sequel-word-bank";

const storageKey = "basedspeak:first-day:v1";
const exerciseProgress = {
  counts: { "ask-to-sit": 5, "meet-ana": 2 },
  attempts: { "close-the-door": { placed: [0, 1, 2, 3, 4], result: "correct", translated: true } },
};

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.removeItem(storageKey);
});

it("migrates a placed greeting into its individual words", () => {
  const page = pages.find(candidate => candidate.id === "meet-leo-v2-greetings");
  if (!page || !("edition" in page)) throw new Error("The greeting page is missing");
  const { bank, solution } = getSequelSteps(page)[0].exercise;
  const wordBank = sequelWordBank(bank.en, solution.en);
  localStorage.setItem(storageKey, JSON.stringify({
    pageId: page.id,
    sequelActivityVersion: 1,
    attempts: { [page.id]: { placed: [1], language: "en" } },
  }));
  expect(createFirstDayProgressStore().getSnapshot()).toMatchObject({
    attempts: { [page.id]: { placed: wordBank.groups[1], language: "en" } },
  });
  expect(wordBank.groups[1].map(index => wordBank.words[index])).toEqual(["Hello,", "Leo!"]);
});

it("retains completed steps when an unfinished exercise used Portuguese pieces", () => {
  const pageId = pages.at(-1)!.id;
  localStorage.setItem(storageKey, JSON.stringify({
    pageId, sequelActivityVersion: 2, partFiveChallengeVersion: 2, counts: { [pageId]: 2 },
    attempts: { [pageId]: { placed: [1], language: "pt-BR" } },
  }));
  const { counts, attempts } = createFirstDayProgressStore().getSnapshot();
  expect(counts[pageId]).toBe(2);
  expect(attempts[pageId]).toBeUndefined();
});

it("drops the old Part 4 word indexes and retains completion and other answers", () => {
  const pageId = "borrow-comic-v2-challenge";
  const oldAttempt = { language: "en", placed: [2, 1] };
  const saved = { pageId, sequelActivityVersion: 2, attempts: { ...exerciseProgress.attempts, [pageId]: oldAttempt } };
  localStorage.setItem(storageKey, JSON.stringify(saved));
  const store = createFirstDayProgressStore();
  expect(store.getSnapshot().attempts[pageId]).toBeUndefined();
  expect(store.getSnapshot().attempts["close-the-door"]?.result).toBe("correct");
  store.update(previous => ({ ...previous, attempts: { ...previous.attempts, [pageId]: { language: "en", placed: [3, 1] } } }));
  expect(createFirstDayProgressStore().getSnapshot().attempts[pageId]?.placed).toEqual([3, 1]);

  localStorage.setItem(storageKey, JSON.stringify({ ...saved, counts: { [pageId]: 1 } }));
  expect(createFirstDayProgressStore().getSnapshot().counts[pageId]).toBe(1);
});

function savedReading(pageId: string | null) {
  localStorage.setItem(storageKey, JSON.stringify({
    pageId, ...exerciseProgress, sound: true, readingLanguage: "pt-BR",
  }));
  return createFirstDayProgressStore();
}

it("clears the first part from the cover and persists the change", () => {
  const store = savedReading(null);
  store.update(progress => resetFirstDayProgress(progress, 1));

  expect(createFirstDayProgressStore().getSnapshot()).toEqual({
    position: 0, tutorialSeen: true, counts: {}, attempts: {}, sound: true, readingLanguage: "pt-BR",
  });
});

it("keeps the current page when a different part is reset", () => {
  const store = savedReading(pages.at(-1)!.id);
  const previous = store.getSnapshot();
  store.update(progress => resetFirstDayProgress(progress, 1));

  expect(store.getSnapshot()).toEqual({ ...previous, counts: {}, attempts: {},
    readPages: previous.readPages?.filter(id => pages.find(page => page.id === id)?.part !== 1) });
  expect(previous).toMatchObject(exerciseProgress);
});

it.each([1, 2, 3, 4, 5] as const)("returns to the start of Part %s when resetting that part from within it", part => {
  const partPages = pages.filter(page => page.part === part);
  const store = savedReading(partPages.at(-1)!.id);
  store.update(progress => resetFirstDayProgress(progress, part));

  const firstPosition = pages.indexOf(partPages[0]) + 1;
  expect(store.getSnapshot().position).toBe(firstPosition);
  expect(createFirstDayProgressStore().getSnapshot().position).toBe(firstPosition);
  if (part !== 1) expect(store.getSnapshot()).toMatchObject(exerciseProgress);
});

it("goes back to the cover and preserves the settings when all parts are reset", () => {
  const store = savedReading("close-the-door");
  store.update(progress => resetFirstDayProgress(progress, "all"));

  expect(createFirstDayProgressStore().getSnapshot()).toEqual({
    position: 0, tutorialSeen: false, counts: {}, attempts: {}, sound: true, readingLanguage: "pt-BR",
  });
});


it("remembers opening the prologue even before the first lesson page", () => {
  const store = createFirstDayProgressStore();
  expect(store.getSnapshot().tutorialSeen).toBe(false);
  store.update(current => ({ ...current, tutorialSeen: true }));
  expect(createFirstDayProgressStore().getSnapshot()).toMatchObject({ position: 0, tutorialSeen: true });
});

it("offers the prologue to an older cover-only save with just audio preferences", () => {
  localStorage.setItem(storageKey, JSON.stringify({ pageId: null, sound: false }));
  expect(createFirstDayProgressStore().getSnapshot()).toMatchObject({ sound: false, tutorialSeen: false });
});

it("keeps another guest tab's reading progress when changing the audio from a stale cover", () => {
  const reading = createFirstDayProgressStore();
  const cover = createFirstDayProgressStore();
  expect(cover.getSnapshot().position).toBe(0);

  const firstPageId = pages[0].id;
  reading.update(progress => ({ ...progress, position: 1, tutorialSeen: true, counts: { [firstPageId]: 4 } }));
  reading.update(progress => ({ ...progress, position: 2 }));
  cover.update(progress => ({ ...progress, position: Math.max(0, progress.position), sound: false }));

  const saved = createFirstDayProgressStore().getSnapshot();
  expect(saved).toMatchObject({ position: 2, tutorialSeen: true, counts: { [firstPageId]: 4 }, sound: false });
  expect(saved.readPages).toContain(firstPageId);
});

it("persists a deliberate backward turn and reset from a stale guest tab", () => {
  const reading = savedReading(pages[1].id);
  const reviewing = createFirstDayProgressStore();
  expect(reviewing.getSnapshot().position).toBe(2);

  reading.update(progress => ({ ...progress, position: 3 }));
  reviewing.update(progress => ({ ...progress, position: 1 }));
  expect(createFirstDayProgressStore().getSnapshot()).toMatchObject({ position: 1, ...exerciseProgress });

  reading.update(progress => resetFirstDayProgress(progress, "all"));
  reviewing.update(progress => ({ ...progress, sound: false }));
  expect(createFirstDayProgressStore().getSnapshot()).toMatchObject({ position: 0, counts: {}, attempts: {}, sound: false });
});

it("retains in-memory progress through guest storage failures", () => {
  const store = createFirstDayProgressStore();
  const inaccessible = () => { throw new Error("Storage unavailable"); };
  vi.spyOn(Storage.prototype, "getItem").mockImplementationOnce(inaccessible);
  vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(inaccessible);

  store.update(progress => ({ ...progress, position: 1, tutorialSeen: true }));
  store.refresh();
  expect(store.getSnapshot()).toMatchObject({ position: 1, tutorialSeen: true });

  store.update(progress => ({ ...progress, position: 2 }));
  expect(createFirstDayProgressStore().getSnapshot()).toMatchObject({ position: 2, tutorialSeen: true });
});

it("retains a partly filled location question and resets Part 2 independently", () => {
  const store = savedReading("the-comic-5");
  store.update(previous => ({
    ...previous,
    counts: { ...previous.counts, "the-comic-1": 4 },
    attempts: { ...previous.attempts, "the-comic-5": { round: 0, placed: [2] } },
  }));
  const resumed = createFirstDayProgressStore();
  expect(resumed.getSnapshot().attempts["the-comic-5"]).toMatchObject({ round: 0, placed: [2] });
  expect(resumed.getSnapshot().counts["the-comic-1"]).toBe(4);
  resumed.update(previous => resetFirstDayProgress(previous, 2));
  expect(createFirstDayProgressStore().getSnapshot()).toMatchObject({
    position: 8, ...exerciseProgress,
  });
  expect(resumed.getSnapshot().attempts["the-comic-5"]).toBeUndefined();
  expect(resumed.getSnapshot().counts["the-comic-1"]).toBeUndefined();
});

it.each([
  [{ round: 0, placed: [2, 3, 0, 1], result: "correct" }, "correct"],
  [{ round: 0, placed: [0, 1, 2, 3], result: "correct" }, "incorrect"],
  [{ round: 1, placed: [] }, undefined],
  [{ round: 1, placed: [1], result: "correct" }, "correct"],
  [{ round: 1, placed: [0], result: "correct" }, "incorrect"],
] as const)("checks the saved Part 2 round %j against its own bank", (attempt, result) => {
  localStorage.setItem(storageKey, JSON.stringify({
    pageId: "the-comic-5", partTwoRequestVersion: 4,
    attempts: { "the-comic-5": attempt },
  }));
  expect(createFirstDayProgressStore().getSnapshot().attempts["the-comic-5"]).toEqual({
    round: attempt.round, placed: attempt.placed, result, translated: false,
  });
});

it("discards invalid Part 2 word indexes and resumes the choice without a result", () => {
  localStorage.setItem(storageKey, JSON.stringify({
    pageId: "the-comic-5", partTwoRequestVersion: 4,
    attempts: { "the-comic-5": { round: 1, placed: [3], result: "correct" } },
  }));
  expect(createFirstDayProgressStore().getSnapshot().attempts["the-comic-5"]).toEqual({
    round: 1, placed: [], result: undefined, translated: false,
  });
});

it.each([
  [undefined, { round: 1, placed: [2, 0, 3], result: "correct" }, true],
  [undefined, { round: 1, placed: [] }, false],
  [1, { round: 1, placed: [2, 0, 3], result: "correct" }, true],
  [2, { round: 0, placed: [2, 0], result: "correct" }, true],
  [2, { round: 0, placed: [0, 2], result: "incorrect" }, false],
  [3, { round: 0, placed: [0, 1], result: "correct" }, true],
  [3, { round: 0, placed: [0] }, false],
  [3, { round: 0, placed: [1, 0], result: "correct" }, false],
  ["3", { round: 1, placed: [2, 0, 3], result: "correct" }, false],
] as const)("migrates Part 2 progress from version %s with attempt %j", (partTwoRequestVersion, before, complete) => {
  localStorage.setItem(storageKey, JSON.stringify({
    pageId: "meet-leo-v2-greetings", partTwoRequestVersion, sequelActivityVersion: 2,
    counts: { "meet-leo-v2-greetings": 1 },
    attempts: { ...exerciseProgress.attempts, "the-comic-5": before },
  }));
  const { position, counts, attempts } = createFirstDayProgressStore().getSnapshot();
  expect(pages[position - 1].id).toBe("meet-leo-v2-greetings");
  expect(counts["meet-leo-v2-greetings"]).toBe(1);
  expect(attempts["the-comic-5"]).toEqual(complete
    ? { round: 1, placed: [1], result: "correct", translated: false } : undefined);
  expect(attempts["close-the-door"]).toMatchObject(exerciseProgress.attempts["close-the-door"]);
});

it("restores the Part 2 opening without changing the exercise bookmark", () => {
  localStorage.setItem(storageKey, JSON.stringify({
    pageId: "the-comic-1", partTwoOpening: true, ...exerciseProgress,
  }));
  const store = createFirstDayProgressStore();
  expect(store.getSnapshot()).toMatchObject({
    position: 8, chapterOpening: 2, ...exerciseProgress,
  });
  store.update(previous => ({ ...previous, readingLanguage: "pt-BR" }));
  expect(JSON.parse(localStorage.getItem(storageKey)!)).toMatchObject({ pageId: "the-comic-1", chapterOpening: 2 });

  store.update(previous => resetFirstDayProgress(previous, 2));
  expect(createFirstDayProgressStore().getSnapshot().chapterOpening).toBeUndefined();
});

it("keeps the Part 3 opening at its own first page and clears it when Part 3 is reset", () => {
  const partPages = pages.filter(page => page.part === 3);
  const store = savedReading(partPages[0].id);
  const opening = chapterOpeningAt(store.getSnapshot().position);
  expect(opening).toBe(3);
  store.update(previous => ({ ...previous, chapterOpening: opening }));
  expect(createFirstDayProgressStore().getSnapshot()).toMatchObject({ chapterOpening: 3, ...exerciseProgress });

  store.update(previous => resetFirstDayProgress(previous, 2));
  expect(store.getSnapshot().chapterOpening).toBe(3);
  store.update(previous => resetFirstDayProgress(previous, 3));
  expect(createFirstDayProgressStore().getSnapshot().chapterOpening).toBeUndefined();

  localStorage.setItem(storageKey, JSON.stringify({ pageId: partPages[1].id, chapterOpening: 3 }));
  expect(createFirstDayProgressStore().getSnapshot().chapterOpening).toBeUndefined();
});

it.each([["meet-leo-3", 3], ["see-you-5", 4]] as const)(
  "migrates the old bookmark %s to the opening of Part %s without dropping earlier answers",
  (pageId, chapterOpening) => {
    localStorage.setItem(storageKey, JSON.stringify({
      pageId, lessonFinished: true, partTwoRequestVersion: 3,
      counts: { ...exerciseProgress.counts, "the-comic-1": 4, "meet-leo-1": 2, "see-you-1": 2 },
      attempts: {
        ...exerciseProgress.attempts,
        "the-comic-5": { round: 0, placed: [0, 1], result: "correct" },
        "meet-leo-5": { round: 1, placed: [0], result: "correct" },
        "see-you-5": { round: 1, placed: [0], result: "correct" },
      },
    }));
    const position = pages.findIndex(page => page.part === chapterOpening) + 1;
    const snapshot = createFirstDayProgressStore().getSnapshot();
    expect(snapshot).toMatchObject({ position, chapterOpening });
    expect(snapshot.lessonFinished).toBeUndefined();
    expect(snapshot.counts).toEqual({ ...exerciseProgress.counts, "the-comic-1": 4 });
    expect(snapshot.attempts).toEqual({
      ...exerciseProgress.attempts,
      "the-comic-5": { round: 1, placed: [1], result: "correct", translated: false },
    });
  },
);

function finalChallenge() {
  const page = pages.at(-1);
  if (page?.part !== 5 || !("edition" in page) || page.kind !== "Desafio") {
    throw new Error("Final chapter challenge is missing");
  }
  return page;
}

it("restores the completed introduction interaction and lets Part 3 reset it independently", () => {
  const introduction = pages.find(page => page.id === "meet-leo-v2-greetings");
  if (!introduction) throw new Error("Introduction interaction is missing");

  const store = savedReading(introduction.id);
  store.update(previous => ({ ...previous, counts: { ...previous.counts, [introduction.id]: 1 } }));
  const resumed = createFirstDayProgressStore();
  expect(resumed.getSnapshot().counts[introduction.id]).toBe(1);
  resumed.update(previous => resetFirstDayProgress(previous, 3));
  expect(createFirstDayProgressStore().getSnapshot().counts).toEqual(exerciseProgress.counts);
});

it("discards old word placements only from the three revised Part 5 story pages", () => {
  const pageId = "see-you-tomorrow-v2-meeting";
  const finalPage = finalChallenge();
  const savedAttempt = { language: "en", placed: [0] };
  const counts = { ...exerciseProgress.counts, [pageId]: 1, [finalPage.id]: 2 };
  const frames = { [pageId]: 1, "see-you-tomorrow-v2-thanks": 0, "see-you-tomorrow-v2-bell": 0 };
  const unaffected = { ...exerciseProgress.attempts, "meet-leo-v2-greetings": savedAttempt, [finalPage.id]: savedAttempt };
  localStorage.setItem(storageKey, JSON.stringify({
    pageId, sequelActivityVersion: 2, partFiveChallengeVersion: 2, counts, frames, demoCompleted: true,
    attempts: {
      ...unaffected, [pageId]: savedAttempt,
      "see-you-tomorrow-v2-thanks": savedAttempt, "see-you-tomorrow-v2-bell": savedAttempt,
    },
  }));
  const snapshot = createFirstDayProgressStore().getSnapshot();
  expect(snapshot).toMatchObject({
    position: pages.findIndex(page => page.id === pageId) + 1, counts, frames, demoCompleted: true,
  });
  expect(snapshot.attempts).toEqual(unaffected);
});

it("resumes new word placements on all three revised Part 5 story pages", () => {
  const pageId = "see-you-tomorrow-v2-meeting";
  const store = savedReading(pageId);
  const currentAttempt = { language: "en", placed: [0] } as const;
  store.update(previous => ({
    ...previous, counts: { ...previous.counts, [pageId]: 1 },
    attempts: {
      [pageId]: currentAttempt,
      "see-you-tomorrow-v2-thanks": currentAttempt, "see-you-tomorrow-v2-bell": currentAttempt,
    },
  }));
  expect(JSON.parse(localStorage.getItem(storageKey)!)).toMatchObject({ partFiveStoryVersion: 1 });
  expect(createFirstDayProgressStore().getSnapshot()).toMatchObject(store.getSnapshot());
});

it.each([[0, "see-you-tomorrow-v2-thanks"], [1, "see-you-tomorrow-v2-invite"]] as const)(
  "restores frame %s of the old thank-you scene on page %s",
  (frame, expectedPageId) => {
    const thanks = "see-you-tomorrow-v2-thanks";
    const counts = { ...exerciseProgress.counts, [thanks]: 1 };
    localStorage.setItem(storageKey, JSON.stringify({
      pageId: thanks, sequelActivityVersion: 2, partFiveStoryVersion: 1,
      counts, frames: { "see-you-tomorrow-v2-meeting": 1, [thanks]: frame },
    }));
    const store = createFirstDayProgressStore();
    const snapshot = store.getSnapshot();
    expect(pages[snapshot.position - 1]?.id).toBe(expectedPageId);
    expect(snapshot.counts).toEqual(counts);
    expect(snapshot.frames?.[expectedPageId] ?? 0).toBe(0);
    expect(snapshot.frames?.[thanks]).toBe(frame === 0 ? 0 : undefined);
    expect(snapshot.frames?.["see-you-tomorrow-v2-meeting"]).toBe(1);
    store.update(previous => previous);
    expect(JSON.parse(localStorage.getItem(storageKey)!)).toMatchObject({ pageId: expectedPageId });
  },
);

it.each([[undefined, 3], [1, 4], [2, 4]] as const)(
  "preserves the demo badge from sequel version %s with %s steps and reopens the final challenge",
  (sequelActivityVersion, steps) => {
    const finalPage = finalChallenge();
    localStorage.setItem(storageKey, JSON.stringify({
      ...exerciseProgress, pageId: finalPage.id, sequelActivityVersion, lessonFinished: true,
      counts: { ...exerciseProgress.counts, "meet-leo-v2-greetings": 1, [finalPage.id]: steps },
      frames: { "meet-leo-v2-greetings": 1, [finalPage.id]: 2 },
      attempts: { ...exerciseProgress.attempts, [finalPage.id]: { language: "en", placed: [1] } },
    }));
    const store = createFirstDayProgressStore();
    const snapshot = store.getSnapshot();
    expect(snapshot).toMatchObject({
      position: pages.length,
      demoCompleted: true,
      frames: { "meet-leo-v2-greetings": 1 },
    });
    expect(snapshot.counts).toEqual({ ...exerciseProgress.counts, "meet-leo-v2-greetings": 1 });
    expect(snapshot.frames?.[finalPage.id]).toBeUndefined();
    expect(snapshot.attempts).toEqual(exerciseProgress.attempts);
    expect(snapshot.lessonFinished).toBeUndefined();

    store.update(previous => ({ ...previous, counts: { ...previous.counts, [finalPage.id]: 1 } }));
    const resumed = createFirstDayProgressStore();
    expect(resumed.getSnapshot()).toMatchObject({ demoCompleted: true, counts: { [finalPage.id]: 1 } });
    expect(resumed.getSnapshot().lessonFinished).toBeUndefined();
    resumed.update(previous => resetFirstDayProgress(previous, 5));
    expect(createFirstDayProgressStore().getSnapshot().demoCompleted).toBeUndefined();
  },
);

it.each([[undefined, 3, false], [2, 3, true], [2, 4, false], [2, 5, true], ["2", 4, true]] as const)(
  "restarts an unfinished or invalid final challenge from sequel version %s with %s steps",
  (sequelActivityVersion, steps, lessonFinished) => {
    const finalPage = finalChallenge();
    localStorage.setItem(storageKey, JSON.stringify({
      ...exerciseProgress, pageId: finalPage.id, sequelActivityVersion, lessonFinished,
      counts: { ...exerciseProgress.counts, "borrow-comic-v2-request": 1, [finalPage.id]: steps },
      frames: { "meet-leo-v2-greetings": 1, [finalPage.id]: 1 },
      attempts: { ...exerciseProgress.attempts, [finalPage.id]: { language: "en", placed: [1] } },
    }));
    const snapshot = createFirstDayProgressStore().getSnapshot();
    expect(snapshot).toMatchObject({ position: pages.length, frames: { "meet-leo-v2-greetings": 1 } });
    expect(snapshot.counts).toEqual({ ...exerciseProgress.counts, "borrow-comic-v2-request": 1 });
    expect(snapshot.attempts).toEqual(exerciseProgress.attempts);
    expect(snapshot.frames?.[finalPage.id]).toBeUndefined();
    expect(snapshot.lessonFinished).toBeUndefined();
    expect(snapshot.demoCompleted).toBeUndefined();
  },
);

it("keeps a legacy demo badge after a reader returned to the start of the lesson", () => {
  const finalPage = finalChallenge();
  localStorage.setItem(storageKey, JSON.stringify({
    pageId: pages[0].id, demoCompleted: true, counts: { [finalPage.id]: 3 },
  }));
  const snapshot = createFirstDayProgressStore().getSnapshot();
  expect(snapshot).toMatchObject({ position: 1, demoCompleted: true });
  expect(snapshot.counts[finalPage.id]).toBeUndefined();
  expect(snapshot.lessonFinished).toBeUndefined();
});

it.each([0, 1, 2, 3, 4])("retains %s current answers from version 1 of the final challenge", count => {
  const { id: pageId } = finalChallenge();
  localStorage.setItem(storageKey, JSON.stringify({
    pageId, sequelActivityVersion: 2, partFiveChallengeVersion: 1, counts: { [pageId]: count },
    attempts: { [pageId]: { language: "en", placed: [1] } },
  }));
  const snapshot = createFirstDayProgressStore().getSnapshot();
  expect(snapshot.counts[pageId] ?? 0).toBe(count);
  expect(snapshot.attempts[pageId]).toEqual(count === 2 ? { language: "en", placed: [1] } : undefined);
  expect(snapshot.lessonFinished).toBeUndefined();
});

it.each([false, true])("restarts five ambiguous version 1 answers (explicit demo badge: %s)", demoCompleted => {
  const { id: pageId } = finalChallenge();
  localStorage.setItem(storageKey, JSON.stringify({
    pageId, sequelActivityVersion: 2, partFiveChallengeVersion: 1, counts: { [pageId]: 5 },
    lessonFinished: true, demoCompleted,
  }));
  const snapshot = createFirstDayProgressStore().getSnapshot();
  expect(snapshot.counts[pageId]).toBeUndefined();
  expect(snapshot.lessonFinished).toBeUndefined();
  expect(snapshot.demoCompleted).toBe(demoCompleted || undefined);
});

it("resumes the new final challenge assembly after a reload", () => {
  const finalPage = finalChallenge();
  const store = savedReading(finalPage.id);
  store.update(previous => ({
    ...previous,
    counts: { ...previous.counts, [finalPage.id]: 2 },
    attempts: { ...previous.attempts, [finalPage.id]: { language: "en", placed: [1] } },
    frames: { "meet-leo-v2-greetings": 1, "see-you-tomorrow-v2-wave": 0 },
  }));
  expect(JSON.parse(localStorage.getItem(storageKey)!)).toMatchObject({ partFiveChallengeVersion: 2 });
  const resumed = createFirstDayProgressStore();
  expect(resumed.getSnapshot()).toMatchObject({
    counts: { [finalPage.id]: 2 },
    attempts: { [finalPage.id]: { language: "en", placed: [1] } },
    frames: { "meet-leo-v2-greetings": 1, "see-you-tomorrow-v2-wave": 0 },
  });
  resumed.update(previous => resetFirstDayProgress(previous, 5));
  expect(createFirstDayProgressStore().getSnapshot().frames).toEqual({ "meet-leo-v2-greetings": 1 });
});

it("drops stale final challenge and invalid panel cursors, retaining valid story cursors", () => {
  const finalPage = finalChallenge();
  const store = savedReading(finalPage.id);
  store.update(previous => ({
    ...previous,
    lessonFinished: true,
    counts: { ...previous.counts, [finalPage.id]: getSequelSteps(finalPage).length },
    frames: {
      "meet-leo-v2-arrival": 1,
      "meet-leo-v2-greetings": 2,
      "meet-leo-v2-strip": 0,
      [finalPage.id]: 2,
    },
  }));
  const snapshot = createFirstDayProgressStore().getSnapshot();
  expect(snapshot.frames).toEqual({ "meet-leo-v2-arrival": 1 });
  expect(snapshot).toMatchObject({
    position: pages.length, lessonFinished: true, demoCompleted: true,
    counts: { [finalPage.id]: getSequelSteps(finalPage).length },
  });
});

it("restores the completed lesson and preserves it when an earlier chapter is reset", () => {
  const finalPage = finalChallenge();
  const store = savedReading(finalPage.id);
  store.update(previous => ({ ...previous, lessonFinished: true, counts: {
    ...previous.counts, [finalPage.id]: getSequelSteps(finalPage).length,
  } }));
  const resumed = createFirstDayProgressStore();
  expect(resumed.getSnapshot()).toMatchObject({ position: pages.length, lessonFinished: true, demoCompleted: true });

  resumed.update(previous => resetFirstDayProgress(previous, 4));
  expect(resumed.getSnapshot().lessonFinished).toBe(true);
  expect(resumed.getSnapshot().demoCompleted).toBe(true);
  resumed.update(previous => resetFirstDayProgress(previous, 5));
  expect(resumed.getSnapshot().lessonFinished).toBeUndefined();
  expect(resumed.getSnapshot().demoCompleted).toBeUndefined();
  expect(resumed.getSnapshot().counts[finalPage.id]).toBeUndefined();
});

it("remembers a completed demo after reopening the beginning to review it", () => {
  const finalPage = finalChallenge();
  const store = savedReading(finalPage.id);
  store.update(previous => ({ ...previous, lessonFinished: true, counts: { [finalPage.id]: getSequelSteps(finalPage).length } }));
  const resumed = createFirstDayProgressStore();
  resumed.update(previous => ({ ...previous, position: 1, lessonFinished: undefined }));

  const reviewed = createFirstDayProgressStore().getSnapshot();
  expect(reviewed).toMatchObject({ position: 1, demoCompleted: true });
  expect(reviewed.lessonFinished).toBeUndefined();
  expect(resetFirstDayProgress(reviewed, "all").demoCompleted).toBeUndefined();
});

it.each([1, 2, 3, 4])("restores %s completed steps without finishing the final challenge", count => {
  const finalPage = finalChallenge();
  expect(getSequelSteps(finalPage)).toHaveLength(5);
  const store = savedReading(finalPage.id);
  store.update(previous => ({ ...previous, lessonFinished: true, counts: {
    ...previous.counts, [finalPage.id]: count,
  } }));

  const snapshot = createFirstDayProgressStore().getSnapshot();
  expect(snapshot.lessonFinished).toBeUndefined();
  expect(snapshot.demoCompleted).toBeUndefined();
  expect(snapshot.counts[finalPage.id]).toBe(count);
});

it("drops an invalid final challenge step count and saved completion", () => {
  const finalPage = finalChallenge();
  const store = savedReading(finalPage.id);
  store.update(previous => ({ ...previous, lessonFinished: true, counts: {
    ...previous.counts, [finalPage.id]: getSequelSteps(finalPage).length + 1,
  } }));

  const snapshot = createFirstDayProgressStore().getSnapshot();
  expect(snapshot.lessonFinished).toBeUndefined();
  expect(snapshot.counts[finalPage.id]).toBeUndefined();
});
