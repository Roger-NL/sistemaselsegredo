import { pages } from "@/features/first-day/content";
import { encodeFirstDayProgress, initialFirstDayProgress, type FirstDayProgress } from "@/features/first-day/first-day-progress";
import { getSequelSteps } from "@/features/first-day/sequel-content";

export function savedFirstDay(finalAnswers = 5) {
  const state: FirstDayProgress = { ...initialFirstDayProgress, position: pages.length, demoCompleted: finalAnswers === 5 || undefined,
    lessonFinished: finalAnswers === 5 || undefined, counts: {}, attempts: {}, readPages: pages.map(page => page.id) };
  for (const page of pages) {
    if ("edition" in page) {
      state.counts[page.id] = page === pages.at(-1) ? finalAnswers : getSequelSteps(page).length;
    } else if (page.kind === "Ação") {
      state.counts[page.id] = page.words.length;
    } else if (page.kind === "Desafio") {
      const round = page.part === 1 || page.rounds.length === 1 ? 0 : 1;
      state.attempts[page.id] = { round, result: "correct", placed: page.part === 1 ? page.words.map((_, i) => i) : page.rounds.at(-1)!.solution };
    }
  }
  return encodeFirstDayProgress(state);
}
