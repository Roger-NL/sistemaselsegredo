import { describe, expect, it } from "vitest";
import { pages } from "../src/features/first-day/content";
import { activeFirstDayRouteId, firstDayFolio, firstDayRouteGroups, firstDayTotalFolios } from "../src/features/first-day/first-day-route";
import { prologueOrder } from "../src/features/first-day/prologue";

const entries = firstDayRouteGroups.flatMap(group => group.entries);

describe("Percurso de First Day", () => {
  it("separates the cover, prologue, chapter openings and ending from the numbered pages", () => {
    expect(entries.filter(entry => entry.state.kind === "tutorial").map(entry => entry.state))
      .toEqual(prologueOrder.map(tutorialStep => ({ kind: "tutorial", position: 0, tutorialStep })));
    expect(entries.filter(entry => entry.state.kind === "opening").map(entry => entry.state))
      .toEqual([2, 3, 4, 5].map(chapter => ({ kind: "opening", position: pages.findIndex(page => page.part === chapter) + 1, chapter })));
    expect(entries.filter(entry => entry.state.kind !== "page").every(entry => entry.folio === undefined)).toBe(true);
    expect([...new Set(entries.flatMap(entry => entry.folio === undefined ? [] : [entry.folio]))])
      .toEqual(Array.from({ length: 36 }, (_, index) => index + 1));
    expect(firstDayTotalFolios).toBe(36);
  });

  it("addresses each court question with the same number, prompt and scene as the reader", () => {
    const court = pages.at(-1)!;
    if (!("edition" in court) || court.kind !== "Desafio") throw new Error("Expected court challenge");
    const questions = entries.filter(entry => entry.state.kind === "page" && entry.state.position === pages.length);
    expect(questions.slice(0, -1).map(entry => [entry.folio, entry.detail]))
      .toEqual(court.exercises.map((exercise, index) => [32 + index, exercise.instruction]));
    expect(questions.at(-1)?.folio).toBe(firstDayFolio(pages.length, court.exercises.length));
    expect(questions.at(-1)?.detail).toBe(court.confirmation);
  });

  it("matches every destination and keeps partial answers on their own activity", () => {
    expect(new Set(entries.map(entry => entry.id)).size).toBe(entries.length);
    for (const entry of entries) {
      const state = entry.state;
      expect(activeFirstDayRouteId({ ...state, finished: state.kind === "ending" })).toBe(entry.id);
    }
    const askToSit = entries.filter(entry => entry.folio === 1);
    expect(activeFirstDayRouteId({ position: 1, count: 3 })).toBe(askToSit[0].id);
    expect(activeFirstDayRouteId({ position: 1, count: 5 })).toBe(askToSit[1].id);
    const greetings = entries.filter(entry => entry.folio === 14);
    expect(activeFirstDayRouteId({ position: 14, frame: 0, count: 2 })).toBe(greetings[1].id);
    expect(activeFirstDayRouteId({ position: 14, frame: 1, count: 1 })).toBe(greetings[2].id);
  });
});
