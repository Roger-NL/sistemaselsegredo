import { expect, it } from "vitest";
import { decodeFirstDayProgress, encodeFirstDayProgress, initialFirstDayProgress } from "@/features/first-day/first-day-progress";
import { summarizeFirstDayReading, trackFirstDayReading } from "@/server/first-day/reading-analytics";
import { savedFirstDay } from "./helpers/first-day-study";

const at = (seconds: number) => new Date(Date.UTC(2026, 10, 30, 12, 0, seconds)).toISOString();
const empty = initialFirstDayProgress;

it("keeps the highest saved progress while ignoring preferences and gaps over 90 seconds", () => {
  const start = { ...empty, tutorialSeen: true };
  const reading = decodeFirstDayProgress(savedFirstDay(4));
  const finished = decodeFirstDayProgress(savedFirstDay());
  const first = trackFirstDayReading({}, empty, start, at(0), false);
  expect(first).toMatchObject({ justStarted: true, metrics: { startedAt: at(0), activeMilliseconds: null } });
  const advance = trackFirstDayReading({ metrics: first.metrics }, start, reading, at(30), false);
  expect(advance.metrics).toMatchObject({ maxCompletedFolios: 35, activeMilliseconds: 30_000 });
  const settings = trackFirstDayReading({ metrics: advance.metrics }, reading, { ...reading, sound: false }, at(80), false);
  expect(settings.activityChanged).toBe(false);
  expect(settings.metrics).toEqual(advance.metrics);
  const review = { ...reading, position: 0 };
  const returning = trackFirstDayReading({ metrics: advance.metrics }, reading, review, at(150), false);
  expect(returning.metrics).toMatchObject({ maxCompletedFolios: 35, lastActivity: "Voltou à capa", activeMilliseconds: 30_000 });
  const complete = trackFirstDayReading({ metrics: returning.metrics }, review, finished, at(180), false);
  expect(complete).toMatchObject({ justFinished: true, metrics: { maxCompletedFolios: 36, finishedAt: at(180), activeMilliseconds: 60_000 } });
  const afterFinish = trackFirstDayReading({ metrics: complete.metrics }, finished, review, at(210), false);
  const { reading: summary } = summarizeFirstDayReading({ snapshot: encodeFirstDayProgress(review), metrics: afterFinish.metrics });
  expect(summary).toMatchObject({ started: true, maxPercent: 100, finished: true, currentFolio: null,
    elapsedSeconds: 180, activeSeconds: 60, lastActivityAt: at(210) });
});

it("does not assign retrospective starts or durations for historical and imported reading", () => {
  const historical = summarizeFirstDayReading({ snapshot: savedFirstDay(), updatedAt: at(20) }).reading;
  expect(historical).toMatchObject({ started: true, maxPercent: 100, lastActivityAt: at(20), activeSeconds: null, elapsedSeconds: null, finishedAt: null });
  const imported = trackFirstDayReading({}, empty, decodeFirstDayProgress(savedFirstDay()), at(0), true);
  expect(imported.metrics).toMatchObject({ startedAt: null, finishedAt: null, maxCompletedFolios: 36 });
  expect(summarizeFirstDayReading().reading).toMatchObject({ started: false, maxPercent: 0, lastActivityAt: null });
});
