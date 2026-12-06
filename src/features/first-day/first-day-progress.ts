import { pages, type FirstDayPage } from "./content";
import { getSequelSteps, type SequelPage } from "./sequel-content";
import { sequelWordBank } from "./sequel-word-bank";

export type ChallengeAttempt = {
  placed: readonly number[];
  result?: "correct" | "incorrect";
  translated?: boolean;
  round?: 0 | 1;
  language?: "en" | "pt-BR";
};

export type FirstDayProgress = {
  position: number;
  chapterOpening?: ComicChapter;
  lessonFinished?: true;
  demoCompleted?: true;
  tutorialSeen: boolean;
  counts: Record<string, number>;
  attempts: Record<string, ChallengeAttempt>;
  frames?: Record<string, number>;
  readPages?: string[];
  sound: boolean;
  readingLanguage: "en" | "pt-BR";
};

export type FirstDayResetTarget = FirstDayPage["part"] | "all";
export type ComicChapter = Exclude<FirstDayPage["part"], 1>;

export function chapterOpeningAt(position: number): ComicChapter | undefined {
  const page = pages[position - 1];
  if (page && page.part !== 1 && pages[position - 2]?.part !== page.part) return page.part;
}

function legacySequelStepCount(page: SequelPage) {
  if (page.kind === "Desafio") return page.exercises.length;
  return page.id === "meet-leo-v2-greetings" || page.id === "borrow-comic-v2-request" ? 1 : 0;
}

export const firstDayGuestStorageKey = "basedspeak:first-day:v1";
export const firstDayReviewHref = "/first-day?rever=1";
const partTwoRequestVersion = 4;
const partFourRequestVersion = 1;
const partFiveChallengeVersion = 2;
const partFiveStoryVersion = 1;
const revisedPartFiveStories = new Set([
  "see-you-tomorrow-v2-meeting", "see-you-tomorrow-v2-thanks", "see-you-tomorrow-v2-bell",
]);
const sequelActivityVersion = 2;
export const initialFirstDayProgress: FirstDayProgress = {
  position: 0, tutorialSeen: false, counts: {}, attempts: {}, sound: true, readingLanguage: "en",
};

function readObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function isIntegerBetween(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

export function decodeFirstDayProgress(raw: string | null): FirstDayProgress {
  try {
    if (raw === null) return initialFirstDayProgress;
    const saved = readObject(JSON.parse(raw));
    const savedCounts = readObject(saved.counts);
    const savedAttempts = readObject(saved.attempts);
    const savedFrames = readObject(saved.frames);
    const counts: FirstDayProgress["counts"] = {};
    const attempts: FirstDayProgress["attempts"] = {};
    const frames: Record<string, number> = {};
    const legacySequel = saved.sequelActivityVersion !== 1 && saved.sequelActivityVersion !== sequelActivityVersion;
    const legacyPhrases = saved.sequelActivityVersion !== sequelActivityVersion;
    const finalChallengeVersion = saved.partFiveChallengeVersion;

    for (const page of pages) {
      if ("edition" in page) {
        const steps = getSequelSteps(page);
        const count = savedCounts[page.id];
        if (page.id === "see-you-tomorrow-v2-challenge" && finalChallengeVersion !== partFiveChallengeVersion) {
          // Unversioned answers use different exercises. Version 1 also wrote migrated completions as five answers.
          if (finalChallengeVersion !== 1 || (count !== undefined && !isIntegerBetween(count, 0, steps.length - 1))) continue;
        }
        const panels = page.kind === "História" ? page.panels : page.kind === "Desafio" ? page.closing : undefined;
        const frame = savedFrames[page.id];
        if (panels && isIntegerBetween(frame, 0, panels.length - 1)) frames[page.id] = frame;
        // The previous edition's existing exercises are still the first steps.
        // A save from that edition cannot include the newly interactive lines.
        const savedStepLimit = legacySequel ? legacySequelStepCount(page) : steps.length;
        if (isIntegerBetween(count, 1, savedStepLimit)) counts[page.id] = count;
        if (page.id === "borrow-comic-v2-challenge" && saved.partFourRequestVersion !== partFourRequestVersion) continue;
        if (saved.partFiveStoryVersion !== partFiveStoryVersion && revisedPartFiveStories.has(page.id)) continue;
        const completed = counts[page.id] ?? 0;
        const exercise = completed < savedStepLimit ? steps[completed]?.exercise : undefined;
        const { language, placed } = readObject(savedAttempts[page.id]);
        // Portuguese pieces use a different bank. Completed steps are kept above.
        if (exercise?.mode === "assemble" && language === "en") {
          const bank = sequelWordBank(exercise.bank.en, exercise.solution.en);
          const maxLength = legacyPhrases ? exercise.solution.en.length : bank.order.length;
          const maxIndex = (legacyPhrases ? exercise.bank.en.length : bank.words.length) - 1;
          if (Array.isArray(placed) && placed.length > 0 && placed.length <= maxLength
            && placed.every(index => isIntegerBetween(index, 0, maxIndex))
            && new Set(placed).size === placed.length) {
            attempts[page.id] = { language, placed: legacyPhrases ? placed.flatMap(index => bank.groups[index]) : placed };
          }
        }
        continue;
      }
      if (page.kind === "Ação") {
        const count = savedCounts[page.id];
        if (isIntegerBetween(count, 1, page.words.length)) counts[page.id] = count;
      }
      if (page.kind === "Desafio") {
        let attempt = readObject(savedAttempts[page.id]);
        if (page.part === 2 && page.rounds.length === 2) {
          const version = saved.partTwoRequestVersion;
          if (version !== partTwoRequestVersion) {
            // Earlier editions asked a different question, so only carry over completed challenges.
            const oldSolution = version === 3 ? [0, 1]
              : version === 2 ? [2, 0]
              : version === 1 || version === undefined ? [2, 0, 3]
              : undefined;
            const oldRound = version === 2 || version === 3 ? 0 : 1;
            const words = attempt.placed;
            if (!oldSolution || attempt.round !== oldRound || attempt.result !== "correct"
              || !Array.isArray(words) || words.length !== oldSolution.length
              || !oldSolution.every((word, slot) => words[slot] === word)) continue;
            attempt = { round: 1, placed: page.rounds[1].solution, result: "correct" };
          } else if (attempt.round !== 0 && attempt.round !== 1) {
            continue;
          }
        }
        const round = page.part !== 1 && page.rounds.length === 2 && attempt.round === 1 ? 1 : 0;
        const task = page.part === 1 ? undefined : page.rounds[round];
        const bank = page.part === 1 ? page.words : task?.bank;
        if (!bank) continue;
        const count = task ? task.solution.length : bank.length;
        const savedWords: unknown = attempt.placed;
        const placed = Array.isArray(savedWords) && savedWords.length <= count
          && savedWords.every(word => isIntegerBetween(word, 0, bank.length - 1))
          && new Set(savedWords).size === savedWords.length ? savedWords as number[] : [];
        const translated = attempt.translated === true;
        const checked = placed.length === count
          && (attempt.result === "correct" || attempt.result === "incorrect");
        const result = checked
          ? (placed.every((index, slot) => bank[index] === bank[task?.solution[slot] ?? slot]) ? "correct" : "incorrect")
          : undefined;
        if (placed.length || translated || (task && round === 1)) {
          attempts[page.id] = { placed, result, translated, ...(task && { round }) };
        }
      }
    }

    // Readers who reached the old ending resume before the new borrowing scene.
    const legacyPart = typeof saved.pageId === "string"
      ? /^meet-leo-\d+$/.test(saved.pageId) ? 3 : /^see-you-\d+$/.test(saved.pageId) ? 4 : undefined
      : undefined;
    const bookmark = saved.pageId === "see-you-tomorrow-v2-thanks" && savedFrames[saved.pageId] === 1
      ? "see-you-tomorrow-v2-invite" : saved.pageId;
    const position = pages.findIndex(page => legacyPart ? page.part === legacyPart : page.id === bookmark) + 1;
    const readingLanguage = saved.readingLanguage === "pt-BR" ? "pt-BR" : initialFirstDayProgress.readingLanguage;
    // Older saves recorded the lesson but not the prologue.
    const tutorialSeen = typeof saved.tutorialSeen === "boolean" ? saved.tutorialSeen
      : position > 0 || Object.keys(counts).length > 0 || Object.keys(attempts).length > 0;
    const opening = chapterOpeningAt(position);
    const savedOpening = legacyPart ?? saved.chapterOpening ?? (saved.partTwoOpening === true ? 2 : undefined);
    const finalPage = pages.at(-1);
    const ended = position === pages.length && saved.lessonFinished === true;
    const finishedAtEnd = ended && finalPage && "edition" in finalPage
      && counts[finalPage.id] === getSequelSteps(finalPage).length;
    const oldCount = finalPage && savedCounts[finalPage.id];
    const oldVersion = saved.sequelActivityVersion;
    const legacyFinished = ended && finalChallengeVersion === undefined
      && ((oldVersion === undefined && oldCount === 3) || ((oldVersion === 1 || oldVersion === 2) && oldCount === 4));
    const demoCompleted = saved.demoCompleted === true || finishedAtEnd || legacyFinished;
    // Previously only the bookmark was recorded for pages without an exercise.
    const knownReadPages = Array.isArray(saved.readPages) ? new Set(saved.readPages)
      : new Set(pages.slice(0, demoCompleted ? pages.length : Math.max(0, position - 1)).map(item => item.id));
    const readPages = pages.filter(item => knownReadPages.has(item.id)).map(item => item.id);

    return {
      position, tutorialSeen, counts, attempts, sound: saved.sound !== false, readingLanguage,
      ...(Object.keys(frames).length > 0 && { frames }),
      ...(readPages.length > 0 && { readPages }),
      ...(opening !== undefined && opening === savedOpening && { chapterOpening: opening }),
      ...(demoCompleted && { demoCompleted: true as const }),
      ...(finishedAtEnd && { lessonFinished: true as const }),
    };
  } catch {
    return initialFirstDayProgress;
  }
}

export function resetFirstDayProgress(progress: FirstDayProgress, target: FirstDayResetTarget): FirstDayProgress {
  if (target === "all") return { ...initialFirstDayProgress, readingLanguage: progress.readingLanguage, sound: progress.sound };

  const { frames: previousFrames, readPages: previousReadPages, ...state } = progress;
  const resetIds = new Set(pages.filter(page => page.part === target).map(page => page.id));
  const readPages = previousReadPages?.filter(id => !resetIds.has(id));
  const counts = { ...progress.counts };
  const attempts = { ...progress.attempts };
  const frames = { ...previousFrames };
  for (const page of pages) {
    if (page.part !== target) continue;
    delete counts[page.id];
    delete attempts[page.id];
    delete frames[page.id];
  }

  const position = pages[progress.position - 1]?.part === target
    ? pages.findIndex(page => page.part === target) + 1
    : progress.position;
  const resetEnding = target === pages.at(-1)?.part;
  return { ...state, position, counts, attempts,
    ...(readPages?.length && { readPages }),
    ...(Object.keys(frames).length > 0 && { frames }),
    chapterOpening: target === progress.chapterOpening ? undefined : progress.chapterOpening,
    lessonFinished: resetEnding ? undefined : progress.lessonFinished,
    demoCompleted: resetEnding ? undefined : progress.demoCompleted };
}

export function recordFirstDayPageTurn(before: FirstDayProgress, next: FirstDayProgress) {
  const leaving = pages[before.position - 1];
  if (!leaving || before.chapterOpening || before.lessonFinished || next.position !== before.position + 1 ||
      next.readPages?.includes(leaving.id)) return next;
  return { ...next, readPages: [...(next.readPages ?? []), leaving.id] };
}

export function encodeFirstDayProgress(progress: FirstDayProgress): string {
  const { position, ...answers } = progress;
  return JSON.stringify({
    ...answers, readPages: answers.readPages ?? [], pageId: pages[position - 1]?.id ?? null,
    partTwoRequestVersion, partFourRequestVersion, partFiveChallengeVersion, partFiveStoryVersion, sequelActivityVersion,
  });
}

export function createFirstDayProgressStore() {
  let snapshot: FirstDayProgress | undefined;
  let persistedSnapshot: string | null = null;
  const subscribers = new Set<() => void>();

  function readStorage() {
    try {
      const saved = window.localStorage.getItem(firstDayGuestStorageKey);
      if (saved !== persistedSnapshot) {
        persistedSnapshot = saved;
        snapshot = decodeFirstDayProgress(saved);
      }
    } catch {
      // Storage can be unavailable while the lesson is open.
    }
    return snapshot ??= initialFirstDayProgress;
  }

  return {
    getSnapshot: () => snapshot ?? readStorage(),
    getServerSnapshot: () => initialFirstDayProgress,
    subscribe(listener: () => void) {
      subscribers.add(listener);
      return () => { subscribers.delete(listener); };
    },
    refresh() {
      readStorage();
      subscribers.forEach(listener => listener());
    },
    update(updater: (previous: FirstDayProgress) => FirstDayProgress) {
      // Another tab may have saved progress since this one last rendered.
      const previous = readStorage();
      const next = snapshot = recordFirstDayPageTurn(previous, updater(previous));
      try {
        const saved = encodeFirstDayProgress(next);
        window.localStorage.setItem(firstDayGuestStorageKey, saved);
        persistedSnapshot = saved;
      } catch {
        // Keep the lesson usable if storage is disabled or full.
      }
      subscribers.forEach(listener => listener());
    },
  };
}
