import "server-only";
import { monthSlots, type TeacherHours } from "@/features/live-class/calendar";
import { RequestPayloadError } from "@/server/http/request";

function hoursFromConfig(timezone: string): TeacherHours | undefined {
  const free = [process.env.LIVE_CLASS_WORKDAYS, process.env.LIVE_CLASS_WORKDAY_START_HOUR, process.env.LIVE_CLASS_WORKDAY_END_HOUR];
  const useFreeHours = free.some(value => Boolean(value?.trim()));
  const values = useFreeHours ? free : [process.env.GOOGLE_CALENDAR_WORKDAYS, process.env.GOOGLE_CALENDAR_WORKDAY_START_HOUR, process.env.GOOGLE_CALENDAR_WORKDAY_END_HOUR];
  if (!values.some(value => Boolean(value?.trim()))) return undefined;
  const [workdays, start, end] = values.map(value => value?.trim() ?? "");
  const weekdays = workdays.split(",").map(value => value.trim());
  if (!weekdays.every(day => /^[0-6]$/.test(day)) || !/^\d{1,2}$/.test(start) || !/^\d{1,2}$/.test(end)
    || Number(end) > 24 || Number(start) >= Number(end)) {
    throw new RequestPayloadError("Os horários do professor estão indisponíveis. Tente novamente mais tarde.", 503);
  }
  return { weekdays: weekdays.map(Number), startHour: Number(start), endHour: Number(end),
    timezone: useFreeHours ? timezone : process.env.GOOGLE_CALENDAR_TIMEZONE || timezone };
}

export function teacherCalendarConfigured() {
  return Boolean(process.env.GOOGLE_CALENDAR_ID || process.env.GOOGLE_CALENDAR_SERVICE_ACCOUNT);
}

async function teacherBusyTimes(start: string, end: string) {
  if (!teacherCalendarConfigured()) return [];
  try {
    const { getTeacherBusyTimes } = await import("@/server/integrations/google-calendar");
    return await getTeacherBusyTimes(start, end);
  } catch {
    throw new RequestPayloadError("Não foi possível consultar a agenda do professor. Tente novamente.", 503);
  }
}

function conflictsWithCalendar(start: string, end: string, busy: { from: number; until: number }[]) {
  const startsAt = Date.parse(start), endsAt = Date.parse(end);
  return busy.some(range => range.from < endsAt && range.until > startsAt);
}

export async function assertTeacherCalendarAvailable(start: string, end: string) {
  if (conflictsWithCalendar(start, end, await teacherBusyTimes(start, end))) {
    throw new RequestPayloadError("A agenda do professor já está ocupada nesse horário. Cancele o pedido para liberar uma nova escolha.", 409);
  }
}

export async function availableClassSlots(month: string, timezone: string, now: Date, requestedStart?: string) {
  let slots = monthSlots(month, timezone, now, hoursFromConfig(timezone));
  if (requestedStart) slots = slots.filter(slot => slot.start === requestedStart);
  if (!slots.length) return slots;

  const busy = await teacherBusyTimes(slots[0].start, slots[slots.length - 1].end);
  return slots.filter(slot => !conflictsWithCalendar(slot.start, slot.end, busy));
}
