export type LiveClassStatus = "pending" | "confirmed" | "cancelled" | "completed";
export type LiveClassBooking = {
  id: string; userId: string; studentName: string; studentEmail: string;
  start: string; end: string; timezone: string; status: LiveClassStatus;
  revision: number; createdAt: string; requestedAt?: string; updatedAt: string; reason: string; meetingUrl: string;
};
export type LiveClassSlot = { start: string; end: string; day: string; time: string };
export type LiveClassAvailability = {
  userId: string; eligible: boolean; completed: number; total: number;
  month: string; timezone: string; slots: LiveClassSlot[]; booking: LiveClassBooking | null;
};
export type AdminLiveClassAvailability = Pick<LiveClassAvailability, "month" | "timezone" | "slots"> & {
  currentMonth: string;
};
export const LIVE_CLASS_LABELS: Record<LiveClassStatus, string> = {
  pending: "Aguardando confirmação", confirmed: "Aula confirmada", cancelled: "Escolha outro horário", completed: "Aula realizada",
};

export const LIVE_CLASS_REQUEST_ACTIVITY = "Aluno solicitou a aula gratuita";

export function canRequestLiveClass(eligible: boolean, status?: LiveClassStatus) {
  return eligible && (status === undefined || status === "cancelled");
}

export function liveClassRequestTime(booking: LiveClassBooking, history: readonly string[] = []) {
  if (booking.requestedAt) return booking.requestedAt;
  // Only a new request can write a pending booking. A later decision updates the date again.
  if (booking.status === "pending") return booking.updatedAt;
  // A decision on a second request requires at least four revisions.
  if (booking.revision <= 3) return booking.createdAt;
  const first = Date.parse(booking.createdAt);
  const last = Date.parse(booking.updatedAt);
  let latestRequest: string | null = null;
  let latestTime = first;
  for (const date of history) {
    const time = Date.parse(date);
    if (time >= latestTime && time <= last) {
      latestTime = time;
      latestRequest = date;
    }
  }
  return latestRequest;
}

export function liveClassDate(start: string, timezone: string) {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: timezone, day: "2-digit", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(start));
}
