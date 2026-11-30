import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import type { LiveClassSlot } from "@/contracts/live-class";

export const LIVE_CLASS_DURATION = 60;
export function monthKey(now: Date, timezone: string) { return formatInTimeZone(now, timezone, "yyyy-MM"); }
export function offsetMonth(month: string, offset: number) {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + offset, 1)).toISOString().slice(0, 7);
}
export function calendarDays(month: string) {
  const [year, number] = month.split("-").map(Number);
  return Array.from({ length: new Date(Date.UTC(year, number, 0)).getUTCDate() }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
}
export type TeacherHours = { weekdays: readonly number[]; startHour: number; endHour: number; timezone: string };

function duringTeacherHours(instant: Date, hours: TeacherHours) {
  const [weekday, hour] = formatInTimeZone(instant, hours.timezone, "i H").split(" ").map(Number);
  return hours.weekdays.includes(weekday % 7) && hour >= hours.startHour && hour < hours.endHour;
}

export function monthSlots(month: string, timezone: string, now = new Date(), hours?: TeacherHours): LiveClassSlot[] {
  const result: LiveClassSlot[] = [];
  for (const day of calendarDays(month)) for (let hour = 0; hour < 24; hour++) {
    const time = `${String(hour).padStart(2, "0")}:00`;
    const start = fromZonedTime(`${day}T${time}:00`, timezone);
    if (start <= now || formatInTimeZone(start, timezone, "yyyy-MM-dd HH:mm") !== `${day} ${time}`) continue;
    const end = new Date(start.getTime() + LIVE_CLASS_DURATION * 60_000);
    // Keep the original booking grid. The entire lesson must fit in the
    // teacher's window, even when the two timezones differ by half an hour.
    if (hours && (!duringTeacherHours(start, hours) || !duringTeacherHours(new Date(end.getTime() - 1), hours))) continue;
    result.push({ start: start.toISOString(), end: end.toISOString(), day, time });
  }
  return result;
}
