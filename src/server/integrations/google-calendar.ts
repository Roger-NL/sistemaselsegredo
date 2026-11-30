import "server-only";

import { createHash } from 'node:crypto';
import { auth as calendarAuth, calendar as createCalendar } from 'googleapis/build/src/apis/calendar';
import { addMinutes, eachDayOfInterval, format, isAfter, isBefore, parseISO, startOfDay } from 'date-fns';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import type { LiveSessionAvailabilitySlot, LiveSessionBooking, SchedulingCalendarDayItem } from '@/server/scheduling/types';

const CALENDAR_SCOPE = ['https://www.googleapis.com/auth/calendar'];
const DEFAULT_TIMEZONE = process.env.GOOGLE_CALENDAR_TIMEZONE || 'America/Sao_Paulo';
const DEFAULT_CALENDAR_ID = process.env.GOOGLE_CALENDAR_ID || '';
const DEFAULT_TUTOR_EMAIL = process.env.GOOGLE_CALENDAR_TUTOR_EMAIL || '';
const SLOT_DURATION_MINUTES = Number(process.env.GOOGLE_CALENDAR_SLOT_DURATION_MINUTES || 50);
const SLOT_GAP_MINUTES = Number(process.env.GOOGLE_CALENDAR_SLOT_GAP_MINUTES || 10);
const WORKDAY_START_HOUR = Number(process.env.GOOGLE_CALENDAR_WORKDAY_START_HOUR || 9);
const WORKDAY_END_HOUR = Number(process.env.GOOGLE_CALENDAR_WORKDAY_END_HOUR || 18);
const WORKDAYS = (process.env.GOOGLE_CALENDAR_WORKDAYS || '1,2,3,4,5')
  .split(',')
  .map((value) => Number(value.trim()))
  .filter((value) => !Number.isNaN(value));

interface BusyRange {
  start: Date;
  end: Date;
}

function getGoogleApiStatus(error: unknown) {
  if (!error || typeof error !== 'object') return null;

  const candidate = error as {
    code?: unknown;
    response?: { status?: unknown };
  };
  const status = candidate.response?.status ?? candidate.code;
  return typeof status === 'number' ? status : Number(status) || null;
}

export function getDeterministicCalendarEventId(booking: LiveSessionBooking) {
  const bookingKey = [
    booking.id || `${booking.userId}_p${booking.sourcePillarId}`,
    String(booking.bookingRevision ?? 0),
    booking.requestedSlotStart || '',
    booking.requestedSlotEnd || '',
  ].join('|');

  // Google Calendar accepts lowercase base32hex-compatible identifiers. A
  // SHA-256 hex digest is deterministic, opaque, and valid for that alphabet.
  return `bs${createHash('sha256').update(bookingKey).digest('hex').slice(0, 50)}`;
}

function parseServiceAccount() {
  const raw = process.env.GOOGLE_CALENDAR_SERVICE_ACCOUNT;
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw);
    if (parsed.private_key) {
      parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
    }
    return parsed;
  } catch (error) {
    console.error('[scheduling] Falha ao parsear GOOGLE_CALENDAR_SERVICE_ACCOUNT', error);
    return null;
  }
}

function getCalendarClient(scopes = CALENDAR_SCOPE) {
  const serviceAccount = parseServiceAccount();
  if (!serviceAccount || !DEFAULT_CALENDAR_ID) return null;

  const auth = new calendarAuth.JWT({
    email: serviceAccount.client_email,
    key: serviceAccount.private_key,
    scopes,
  });

  return createCalendar({ version: 'v3', auth });
}

export function getSchedulingTimezone() {
  return DEFAULT_TIMEZONE;
}

export function getSchedulingTutorEmail() {
  return DEFAULT_TUTOR_EMAIL || undefined;
}

export function isGoogleCalendarConfigured() {
  return Boolean(parseServiceAccount() && DEFAULT_CALENDAR_ID);
}

function intersects(rangeA: BusyRange, rangeB: BusyRange) {
  return rangeA.start < rangeB.end && rangeA.end > rangeB.start;
}

async function listBusyRanges(timeMin: string, timeMax: string): Promise<BusyRange[]> {
  const calendar = getCalendarClient();
  if (!calendar) return [];

  const response = await calendar.events.list({
    calendarId: DEFAULT_CALENDAR_ID,
    singleEvents: true,
    orderBy: 'startTime',
    timeMin,
    timeMax,
    maxResults: 250,
  });

  return (response.data.items || [])
    .map((item) => {
      const startValue = item.start?.dateTime || item.start?.date;
      const endValue = item.end?.dateTime || item.end?.date;
      if (!startValue || !endValue) return null;
      return {
        start: new Date(startValue),
        end: new Date(endValue),
      } as BusyRange;
    })
    .filter((item): item is BusyRange => Boolean(item));
}

/** Read-only availability for the free class: no event details or writes. */
export async function getTeacherBusyTimes(timeMin: string, timeMax: string) {
  const calendar = getCalendarClient(['https://www.googleapis.com/auth/calendar.events.freebusy']);
  if (!calendar) throw new Error('CALENDAR_NOT_CONFIGURED');
  const { data } = await calendar.freebusy.query({
    requestBody: { timeMin, timeMax, items: [{ id: DEFAULT_CALENDAR_ID }] },
  });
  const range = data.calendars?.[DEFAULT_CALENDAR_ID];
  if (range?.errors?.length || !Array.isArray(range?.busy)) throw new Error('CALENDAR_AVAILABILITY_UNAVAILABLE');
  return range.busy.map(({ start, end }) => {
    const from = Date.parse(start ?? ''), until = Date.parse(end ?? '');
    if (!Number.isFinite(from) || !Number.isFinite(until) || until <= from) throw new Error('INVALID_CALENDAR_INTERVAL');
    return { from, until };
  });
}

function makeZonedDate(day: Date, hour: number, minute: number) {
  const zoned = toZonedTime(day, DEFAULT_TIMEZONE);
  const localDate = format(zoned, 'yyyy-MM-dd');
  return fromZonedTime(`${localDate}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`, DEFAULT_TIMEZONE);
}

export async function getAvailableSchedulingSlots(options: {
  earliestScheduleAt: string;
  daysAhead?: number;
}): Promise<LiveSessionAvailabilitySlot[]> {
  const daysAhead = options.daysAhead ?? 21;
  const now = new Date();
  const notBefore = isAfter(parseISO(options.earliestScheduleAt), now) ? parseISO(options.earliestScheduleAt) : now;
  const rangeStart = startOfDay(notBefore);
  const rangeEnd = addMinutes(rangeStart, daysAhead * 24 * 60);

  const busyRanges = await listBusyRanges(rangeStart.toISOString(), rangeEnd.toISOString());
  const days = eachDayOfInterval({ start: rangeStart, end: rangeEnd });
  const slots: LiveSessionAvailabilitySlot[] = [];

  for (const day of days) {
    const zonedDay = toZonedTime(day, DEFAULT_TIMEZONE);
    const weekday = zonedDay.getDay();
    if (!WORKDAYS.includes(weekday)) continue;

    let cursor = makeZonedDate(day, WORKDAY_START_HOUR, 0);
    const workdayEnd = makeZonedDate(day, WORKDAY_END_HOUR, 0);

    while (isBefore(addMinutes(cursor, SLOT_DURATION_MINUTES), addMinutes(workdayEnd, 1))) {
      const slotEnd = addMinutes(cursor, SLOT_DURATION_MINUTES);
      const slotRange = { start: cursor, end: slotEnd };
      const slotStartsInFuture = !isBefore(cursor, notBefore);
      const isBusy = busyRanges.some((busy) => intersects(slotRange, busy));

      if (slotStartsInFuture && !isBusy) {
        const displayDate = toZonedTime(cursor, DEFAULT_TIMEZONE);
        slots.push({
          start: cursor.toISOString(),
          end: slotEnd.toISOString(),
          timezone: DEFAULT_TIMEZONE,
          label: format(displayDate, "EEE, dd/MM 'às' HH:mm"),
        });
      }

      cursor = addMinutes(slotEnd, SLOT_GAP_MINUTES);
    }
  }

  return slots.slice(0, 60);
}

export async function createCalendarEventForBooking(booking: LiveSessionBooking) {
  const calendar = getCalendarClient();
  if (!calendar || !booking.requestedSlotStart || !booking.requestedSlotEnd) {
    return null;
  }

  const isConfirmed = booking.status === 'confirmed';
  const summaryPrefix = isConfirmed ? '[CONFIRMADO]' : '[PENDENTE]';
  const statusLine = isConfirmed
    ? 'Status inicial: confirmado pelo admin no painel.'
    : 'Status inicial: pendente de confirmação do tutor no painel.';

  const eventId = getDeterministicCalendarEventId(booking);

  try {
    const existing = await calendar.events.get({
      calendarId: DEFAULT_CALENDAR_ID,
      eventId,
    });

    if (existing.data.status === 'cancelled') {
      throw new Error('CALENDAR_EVENT_ID_CANCELLED');
    }

    return {
      eventId,
      htmlLink: existing.data.htmlLink || undefined,
    };
  } catch (error) {
    if (getGoogleApiStatus(error) !== 404) {
      throw error;
    }
  }

  try {
    const response = await calendar.events.insert({
      calendarId: DEFAULT_CALENDAR_ID,
      requestBody: {
        id: eventId,
        summary: `${summaryPrefix} Sessão ao vivo • ${booking.studentName || 'Aluno'}`,
        description: [
          `Aluno: ${booking.studentName || '-'}`,
          `Email: ${booking.studentEmail || '-'}`,
          `Telefone: ${booking.studentPhone || '-'}`,
          `Booking ID: ${booking.id || '-'}`,
          `Tutor principal: ${booking.tutorEmail || DEFAULT_TUTOR_EMAIL || '-'}`,
          '',
          statusLine,
          'Gestão oficial pelo painel admin do BasedSpeak.',
        ].join('\n'),
        start: {
          dateTime: booking.requestedSlotStart,
          timeZone: DEFAULT_TIMEZONE,
        },
        end: {
          dateTime: booking.requestedSlotEnd,
          timeZone: DEFAULT_TIMEZONE,
        },
        colorId: isConfirmed ? '10' : '5',
        extendedProperties: {
          private: {
            bookingId: booking.id || `${booking.userId}_p${booking.sourcePillarId}`,
            bookingRevision: String(booking.bookingRevision ?? 0),
            slotLockId: booking.slotLockId || '',
          },
        },
        reminders: {
          useDefault: true,
        },
      },
    });

    return {
      eventId: response.data.id || eventId,
      htmlLink: response.data.htmlLink || undefined,
    };
  } catch (error) {
    // Concurrent retries may both observe the initial 404. The deterministic
    // ID makes the loser receive 409; reading the winner makes the retry safe.
    if (getGoogleApiStatus(error) === 409) {
      const existing = await calendar.events.get({
        calendarId: DEFAULT_CALENDAR_ID,
        eventId,
      });
      if (existing.data.status === 'cancelled') {
        throw new Error('CALENDAR_EVENT_ID_CANCELLED');
      }
      return {
        eventId,
        htmlLink: existing.data.htmlLink || undefined,
      };
    }

    throw error;
  }
}

export async function getCalendarEventState(eventId: string) {
  const calendar = getCalendarClient();
  if (!calendar) return null;

  try {
    const response = await calendar.events.get({
      calendarId: DEFAULT_CALENDAR_ID,
      eventId,
    });

    const event = response.data;
    return {
      status: event.status,
      htmlLink: event.htmlLink || undefined,
      summary: event.summary || undefined,
    };
  } catch (error) {
    const providerStatus = getGoogleApiStatus(error);
    if (providerStatus === 404 || providerStatus === 410) {
      return {
        status: 'cancelled',
        htmlLink: undefined,
        summary: undefined,
      };
    }
    console.error(JSON.stringify({
      level: 'error',
      event: 'scheduling_calendar_event_read_failed',
      providerStatus,
    }));
    return null;
  }
}

function replaceSummaryMarker(summary: string | undefined, marker: 'PENDENTE' | 'CONFIRMADO') {
  const baseSummary = (summary || 'Sessão ao vivo')
    .replace(/^\[(PENDENTE|CONFIRMADO|RECUSAR|CANCELAR|OK)\]\s*/i, '')
    .trim();

  return `[${marker}] ${baseSummary}`;
}

export async function updateCalendarEventMarker(eventId: string, marker: 'PENDENTE' | 'CONFIRMADO') {
  const calendar = getCalendarClient();
  if (!calendar) return null;

  const current = await calendar.events.get({
    calendarId: DEFAULT_CALENDAR_ID,
    eventId,
  });

  const nextSummary = replaceSummaryMarker(current.data.summary || undefined, marker);
  const response = await calendar.events.patch({
    calendarId: DEFAULT_CALENDAR_ID,
    eventId,
    requestBody: {
      summary: nextSummary,
      colorId: marker === 'CONFIRMADO' ? '10' : '5',
    },
  });

  return {
    status: response.data.status,
    htmlLink: response.data.htmlLink || undefined,
    summary: response.data.summary || undefined,
  };
}

export async function listCalendarEventsForDate(dateKey: string): Promise<SchedulingCalendarDayItem[]> {
  const calendar = getCalendarClient();
  if (!calendar) return [];

  const timeMin = fromZonedTime(`${dateKey}T00:00:00`, DEFAULT_TIMEZONE).toISOString();
  const timeMax = fromZonedTime(`${dateKey}T23:59:59`, DEFAULT_TIMEZONE).toISOString();

  const response = await calendar.events.list({
    calendarId: DEFAULT_CALENDAR_ID,
    singleEvents: true,
    orderBy: 'startTime',
    timeMin,
    timeMax,
    maxResults: 250,
  });

  return (response.data.items || [])
    .filter((item) => item.status !== 'cancelled')
    .map((item) => ({
      id: item.id || undefined,
      title: item.summary || 'Evento sem título',
      start: item.start?.dateTime || item.start?.date || null,
      end: item.end?.dateTime || item.end?.date || null,
      status: item.status || null,
      htmlLink: item.htmlLink || null,
    }));
}

export async function cancelCalendarEvent(eventId: string) {
  const calendar = getCalendarClient();
  if (!calendar) return;

  try {
    await calendar.events.delete({
      calendarId: DEFAULT_CALENDAR_ID,
      eventId,
    });
  } catch (error) {
    const providerStatus = getGoogleApiStatus(error);
    if (providerStatus === 404 || providerStatus === 410) return;

    console.error(JSON.stringify({
      level: 'error',
      event: 'scheduling_calendar_event_cancel_failed',
      providerStatus,
    }));
    throw error;
  }
}
