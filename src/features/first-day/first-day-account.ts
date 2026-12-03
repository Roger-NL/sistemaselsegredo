import { pages } from "./content";
import { decodeFirstDayProgress, type FirstDayProgress } from "./first-day-progress";
import { firstDayTotalFolios } from "./first-day-route";
import { getSequelSteps } from "./sequel-content";

export type FirstDayAccountReading = { uid: string; revision: number; snapshot: string | null; resetRevision?: number; testMode?: true };

/** Passive panels are recorded when the reader turns the page. Interactive panels also require their saved answers. */
export function firstDayStudy(progress: FirstDayProgress) {
  let completed = 0;
  for (const [index, page] of pages.entries()) {
    const count = progress.counts[page.id] ?? 0;
    const passed = progress.readPages?.includes(page.id);
    if (page.kind === "Desafio" && "edition" in page && index === pages.length - 1) {
      completed += Math.min(count, firstDayTotalFolios - index);
    } else if (page.kind === "Ação") {
      if (count === page.words.length) completed++;
    } else if ("edition" in page && getSequelSteps(page).length) {
      if (count === getSequelSteps(page).length) completed++;
    } else if (page.kind === "Desafio" && !("edition" in page)) {
      const attempt = progress.attempts[page.id];
      if (attempt?.result === "correct" && (page.part === 1 || page.rounds.length === 1 || attempt.round === 1)) completed++;
    } else if (passed) {
      completed++;
    }
  }
  const total = firstDayTotalFolios;
  const finished = progress.demoCompleted === true && completed === total;
  return { completed: finished ? total : Math.min(completed, total - 1), total, finished };
}

export function storedFirstDayStudy(raw: unknown) {
  return firstDayStudy(decodeFirstDayProgress(typeof raw === "string" ? raw : null));
}
