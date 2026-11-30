import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { availableClassSlots } from "@/server/live-class/availability";

const getTeacherBusyTimes = vi.hoisted(() => vi.fn());
vi.mock("@/server/integrations/google-calendar", () => ({ getTeacherBusyTimes }));

const now = new Date("2027-03-01T00:15:00Z");
const calendarConfig = [
  "LIVE_CLASS_WORKDAYS", "LIVE_CLASS_WORKDAY_START_HOUR", "LIVE_CLASS_WORKDAY_END_HOUR",
  "GOOGLE_CALENDAR_WORKDAYS", "GOOGLE_CALENDAR_WORKDAY_START_HOUR", "GOOGLE_CALENDAR_WORKDAY_END_HOUR",
  "GOOGLE_CALENDAR_TIMEZONE", "GOOGLE_CALENDAR_ID", "GOOGLE_CALENDAR_SERVICE_ACCOUNT",
];
beforeEach(() => {
  for (const name of calendarConfig) vi.stubEnv(name, undefined);
  getTeacherBusyTimes.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

it("keeps requests on the internal agenda when no teacher availability is configured", async () => {
  const slots = await availableClassSlots("2027-03", "Europe/Lisbon", now);
  expect(slots[0].start).toBe("2027-03-01T01:00:00.000Z");
  expect(slots.some(slot => slot.day === "2027-03-28" && slot.time === "01:00")).toBe(false);
  expect(getTeacherBusyTimes).not.toHaveBeenCalled();
});

it("shows the configured teacher's weekday and working hours in the requested timezone, even across a month boundary", async () => {
  vi.stubEnv("GOOGLE_CALENDAR_TIMEZONE", "America/New_York");
  vi.stubEnv("GOOGLE_CALENDAR_WORKDAYS", "0");
  vi.stubEnv("GOOGLE_CALENDAR_WORKDAY_START_HOUR", "21");
  vi.stubEnv("GOOGLE_CALENDAR_WORKDAY_END_HOUR", "22");
  const slots = await availableClassSlots("2027-03", "Europe/Lisbon", now);
  // Sunday evening, February 28 for the teacher, is already March for the reader.
  expect(slots[0]).toMatchObject({ day: "2027-03-01", time: "02:00", start: "2027-03-01T02:00:00.000Z" });
  expect(slots.length).toBe(5);
  expect(slots.every(slot => Date.parse(slot.end) - Date.parse(slot.start) === 3_600_000)).toBe(true);
  vi.stubEnv("LIVE_CLASS_WORKDAYS", "1");
  vi.stubEnv("LIVE_CLASS_WORKDAY_START_HOUR", "16");
  vi.stubEnv("LIVE_CLASS_WORKDAY_END_HOUR", "17");
  expect((await availableClassSlots("2027-03", "Europe/Lisbon", now))[0].time).toBe("16:00");
});

it("keeps the one-hour booking grid and rejects partial lessons at a fractional timezone boundary", async () => {
  vi.stubEnv("GOOGLE_CALENDAR_TIMEZONE", "Asia/Kolkata");
  vi.stubEnv("GOOGLE_CALENDAR_WORKDAYS", "1");
  vi.stubEnv("GOOGLE_CALENDAR_WORKDAY_START_HOUR", "9");
  vi.stubEnv("GOOGLE_CALENDAR_WORKDAY_END_HOUR", "11");
  const slots = await availableClassSlots("2027-03", "UTC", now);
  expect(slots.filter(slot => slot.day === "2027-03-01").map(slot => slot.time)).toEqual(["04:00"]);
});

it("never treats partial working hours or a configured provider's failure as free time", async () => {
  vi.stubEnv("LIVE_CLASS_WORKDAYS", "1,2,3");
  await expect(availableClassSlots("2027-03", "UTC", now)).rejects.toMatchObject({ status: 503 });
  vi.stubEnv("LIVE_CLASS_WORKDAYS", "");
  vi.stubEnv("GOOGLE_CALENDAR_ID", "test-calendar");
  getTeacherBusyTimes.mockRejectedValue(new Error("calendar unavailable"));
  await expect(availableClassSlots("2027-03", "UTC", now)).rejects.toMatchObject({ status: 503 });
});

it("excludes even partial overlaps in the list and rechecks the exact interval on submission", async () => {
  vi.stubEnv("GOOGLE_CALENDAR_ID", "test-calendar");
  const overlap = [{ from: Date.parse("2027-03-01T01:59:00Z"), until: Date.parse("2027-03-01T02:00:00Z") }];
  getTeacherBusyTimes.mockResolvedValue(overlap);
  const slots = await availableClassSlots("2027-03", "UTC", now);
  expect(slots[0].time).toBe("02:00");
  const requested = "2027-03-01T01:00:00.000Z";
  expect(await availableClassSlots("2027-03", "UTC", now, requested)).toEqual([]);
  expect(getTeacherBusyTimes).toHaveBeenLastCalledWith(requested, "2027-03-01T02:00:00.000Z");
});
