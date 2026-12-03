import "server-only";
import type { AdminFirstDayReading } from "@/contracts/management";
import { pages } from "@/features/first-day/content";
import { firstDayStudy } from "@/features/first-day/first-day-account";
import { decodeFirstDayProgress, type FirstDayProgress } from "@/features/first-day/first-day-progress";
import { firstDayFolio } from "@/features/first-day/first-day-route";
import { iso } from "@/server/workspace/validation";

export const firstDayInactivitySeconds = 90;

function hasStarted(progress: FirstDayProgress) {
  return progress.tutorialSeen || Boolean(progress.position || progress.readPages?.length || Object.keys(progress.counts).length || Object.keys(progress.attempts).length);
}

function activityKey(progress: FirstDayProgress) {
  const { position, tutorialSeen, lessonFinished, chapterOpening, counts, attempts, frames, readPages } = progress;
  return JSON.stringify([position, tutorialSeen, lessonFinished, chapterOpening, counts, attempts, frames, readPages]);
}

type ReadingMetrics = Pick<AdminFirstDayReading, "startedAt" | "maxCompletedFolios" | "finishedAt" | "lastActivityAt" | "lastActivity"> & {
  activeMilliseconds: number | null;
};

function metricsFromData(raw: unknown): ReadingMetrics | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Partial<ReadingMetrics>;
  return {
    startedAt: iso(value.startedAt), finishedAt: iso(value.finishedAt), lastActivityAt: iso(value.lastActivityAt),
    maxCompletedFolios: Number.isSafeInteger(value.maxCompletedFolios) ? Math.max(0, value.maxCompletedFolios!) : 0,
    lastActivity: typeof value.lastActivity === "string" ? value.lastActivity : null,
    activeMilliseconds: Number.isSafeInteger(value.activeMilliseconds) && value.activeMilliseconds! >= 0 ? value.activeMilliseconds! : null,
  };
}

function secondsBetween(earlier: string | null, later: string | null) {
  if (!earlier || !later) return null;
  return Math.max(0, Math.floor((Date.parse(later) - Date.parse(earlier)) / 1000));
}

export function summarizeFirstDayReading(data: Record<string, unknown> = {}) {
  const progress = decodeFirstDayProgress(typeof data.snapshot === "string" ? data.snapshot : null);
  const study = firstDayStudy(progress);
  const metrics = metricsFromData(data.metrics);
  const page = pages[progress.position - 1];
  const maxCompletedFolios = Math.min(study.total, Math.max(study.completed, metrics?.maxCompletedFolios ?? 0));
  const started = hasStarted(progress) || maxCompletedFolios > 0 || Boolean(metrics?.lastActivityAt);
  const lastActivityAt = metrics?.lastActivityAt ?? (started ? iso(data.updatedAt) : null);
  const startedAt = metrics?.startedAt ?? null;
  const finishedAt = metrics?.finishedAt ?? null;
  const reading: AdminFirstDayReading = {
    started, startedAt,
    currentFolio: page ? firstDayFolio(progress.position, progress.counts[page.id]) : null,
    maxCompletedFolios, maxPercent: Math.round(maxCompletedFolios * 100 / study.total),
    finished: study.finished || maxCompletedFolios === study.total, finishedAt, lastActivityAt,
    lastActivity: metrics?.lastActivity ?? (lastActivityAt ? "Progresso salvo" : null),
    activeSeconds: metrics?.activeMilliseconds == null ? null : Math.floor(metrics.activeMilliseconds / 1000),
    elapsedSeconds: secondsBetween(startedAt, finishedAt),
  };
  return { reading, study };
}

export function trackFirstDayReading(data: Record<string, unknown>, previous: FirstDayProgress, next: FirstDayProgress, at: string, imported: boolean) {
  const previousMetrics = metricsFromData(data.metrics);
  const startedBefore = hasStarted(previous);
  if (!hasStarted(next) || activityKey(previous) === activityKey(next))
    return { metrics: previousMetrics, activityChanged: false, justStarted: false, justFinished: false };

  const before = firstDayStudy(previous), after = firstDayStudy(next);
  const justStarted = !startedBefore && !previousMetrics?.lastActivityAt;
  const finishedBefore = before.finished || (previousMetrics?.maxCompletedFolios ?? 0) >= before.total;
  const justFinished = after.finished && !finishedBefore;
  const page = pages[next.position - 1];
  const lastActivity = imported ? "Leitura do navegador vinculada" : justFinished ? "First Day concluído"
    : justStarted ? "First Day iniciado" : page ? page.title : "Voltou à capa";
  let activeMilliseconds = previousMetrics?.activeMilliseconds ?? null;
  if (!finishedBefore && !imported && previousMetrics?.lastActivityAt) {
    const gap = Date.parse(at) - Date.parse(previousMetrics.lastActivityAt);
    if (gap > 0) activeMilliseconds = (activeMilliseconds ?? 0) + (gap <= firstDayInactivitySeconds * 1000 ? gap : 0);
  }
  const metrics: ReadingMetrics = {
    startedAt: previousMetrics?.startedAt ?? (justStarted && !imported ? at : null),
    maxCompletedFolios: Math.max(previousMetrics?.maxCompletedFolios ?? 0, before.completed, after.completed),
    finishedAt: previousMetrics?.finishedAt ?? (justFinished && !imported ? at : null),
    lastActivityAt: at, lastActivity, activeMilliseconds,
  };
  return { metrics, activityChanged: true, justStarted, justFinished };
}
