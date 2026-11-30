import { pages } from "./content";
import { recordFirstDayPageTurn, type FirstDayProgress } from "./first-day-progress";
import type { FirstDayRouteState } from "./first-day-route";
import { getSequelSteps } from "./sequel-content";

// The tester can enter a solved scene and interact with it. Only this copy
// receives those answers; the student's bookmark and booking eligibility stay intact.
export function createFirstDayRoutePreview(saved: FirstDayProgress, target: FirstDayRouteState) {
  let snapshot: FirstDayProgress = {
    ...saved,
    position: target.position,
    chapterOpening: target.kind === "opening" ? target.chapter : undefined,
    lessonFinished: target.kind === "ending" ? true : undefined,
    counts: { ...saved.counts },
    attempts: { ...saved.attempts },
    frames: { ...saved.frames },
  };
  const page = pages[target.position - 1];
  if (target.kind === "page" && page) {
    delete snapshot.attempts[page.id];
    snapshot.counts[page.id] = target.count ?? 0;
    snapshot.frames = { ...snapshot.frames, [page.id]: target.frame ?? 0 };
    if (page.kind === "Desafio" && !("edition" in page)) {
      const round = target.round ?? 0;
      const solution = page.part === 1 ? page.words.map((_, index) => index) : page.rounds[round]?.solution;
      snapshot.attempts[page.id] = {
        placed: target.solved ? solution ?? [] : [],
        ...(target.round !== undefined && { round }),
        ...(target.solved && { result: "correct" }),
      };
    }
  } else if (target.kind === "ending" && page && "edition" in page) {
    snapshot.counts[page.id] = getSequelSteps(page).length;
  }

  const listeners = new Set<() => void>();
  const getSnapshot = () => snapshot;
  return {
    getSnapshot,
    getServerSnapshot: getSnapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    update(updater: (value: FirstDayProgress) => FirstDayProgress) {
      snapshot = recordFirstDayPageTurn(snapshot, updater(snapshot));
      listeners.forEach(listener => listener());
    },
  };
}
