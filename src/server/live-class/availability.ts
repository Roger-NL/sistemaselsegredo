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

export async function availableClassSlots(month: string, timezone: string, now: Date, requestedStart?: string) {
  let slots = monthSlots(month, timezone, now, hoursFromConfig(timezone));
  if (requestedStart) slots = slots.filter(slot => slot.start === requestedStart);
  if (!slots.length || (!process.env.GOOGLE_CALENDAR_ID && !process.env.GOOGLE_CALENDAR_SERVICE_ACCOUNT)) return slots;

  try {
    const { getTeacherBusyTimes } = await import("@/server/integrations/google-calendar");
    const busy = await getTeacherBusyTimes(slots[0].start, slots[slots.length - 1].end);
    return slots.filter(slot => {
      const start = Date.parse(slot.start), end = Date.parse(slot.end);
      return !busy.some(range => range.from < end && range.until > start);
    });
  } catch {
    throw new RequestPayloadError("Não foi possível consultar a agenda do professor. Tente novamente.", 503);
  }
}
