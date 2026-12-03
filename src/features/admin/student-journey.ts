import type { AdminUser } from "@/contracts/management";
import { filterUsers } from "./model";

export const JOURNEY_LABELS = {
  pending: "Cadastro pendente", not_started: "Ainda não começou", conversation: "Lendo First Day", study: "First Day concluído",
  ready: "Pode agendar", requested: "Aula solicitada", scheduled: "Aula confirmada", completed: "Aula realizada", inactive: "Acesso indisponível",
} as const;
export type JourneyStage = keyof typeof JOURNEY_LABELS;
export type JourneyFilter = JourneyStage | "all";
// An existing reservation remains visible even if access/progress is later reset.
export function journeyStage(user: AdminUser): JourneyStage {
  if (user.liveClass?.status === "pending") return "requested";
  if (user.liveClass?.status === "confirmed") return "scheduled";
  if (user.liveClass?.status === "completed") return "completed";
  if (user.status === "suspended" || user.status === "rejected") return "inactive";
  if (user.canBookLiveClass) return "ready";
  if (user.firstDay?.finished) return "study";
  if (user.firstDay?.started) return "conversation";
  if (user.firstDay) return user.status === "pending" ? "pending" : "not_started";
  if (user.studyCompleted > 0 || user.conversation?.completed) return "study";
  if (user.conversation) return "conversation";
  if (user.status === "pending") return "pending";
  return "not_started";
}

export const progressBands = [
  { min: 0, max: 0, label: "0%" }, { min: 1, max: 9, label: "1–9%" }, { min: 10, max: 24, label: "10–24%" },
  { min: 25, max: 49, label: "25–49%" }, { min: 50, max: 74, label: "50–74%" }, { min: 75, max: 99, label: "75–99%" },
  { min: 100, max: 100, label: "100%" },
] as const;

export function highestProgress(user: AdminUser) {
  return user.firstDay?.maxPercent ?? user.progress;
}

export function inReadingPeriod(user: AdminUser, basis: "registration" | "activity", from: string, to: string) {
  if (!from && !to) return true;
  const date = basis === "registration" ? user.createdAt : user.firstDay ? user.firstDay.lastActivityAt : user.lastLearningAt;
  if (!date) return false;
  const time = Date.parse(date);
  if (from && time < new Date(`${from}T00:00:00`).getTime()) return false;
  if (to) {
    const end = new Date(`${to}T00:00:00`);
    end.setDate(end.getDate() + 1);
    if (time >= end.getTime()) return false;
  }
  return true;
}
export function journeyCounts(users: AdminUser[]) {
  const counts = Object.fromEntries(Object.keys(JOURNEY_LABELS).map(key => [key, 0])) as Record<JourneyStage, number>;
  for (const user of users) counts[journeyStage(user)]++;
  return counts;
}
export function filterJourney(users: AdminUser[], search: string, stage: JourneyFilter, includeManagers = false) {
  return filterUsers(users, search, "all", includeManagers ? "all" : "student")
    .filter(user => stage === "all" || journeyStage(user) === stage)
    .sort((a, b) => (b.lastLearningAt || "").localeCompare(a.lastLearningAt || "") || a.name.localeCompare(b.name, "pt-BR"));
}
