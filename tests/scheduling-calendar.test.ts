import { describe, expect, it, vi } from 'vitest';
import { getDeterministicCalendarEventId } from '../src/server/integrations/google-calendar';
import type { LiveSessionBooking } from '../src/server/scheduling/types';

const booking: LiveSessionBooking = {
  id: 'user-1_p2',
  userId: 'user-1',
  sourcePillarId: 2,
  title: 'Primeira aula ao vivo',
  status: 'pending_confirmation',
  requestedSlotStart: '2026-08-10T12:00:00.000Z',
  requestedSlotEnd: '2026-08-10T12:50:00.000Z',
  bookingRevision: 1,
};

describe('getDeterministicCalendarEventId', () => {
  it('returns the same provider-safe ID for retries of one booking revision', () => {
    const first = getDeterministicCalendarEventId(booking);
    const retry = getDeterministicCalendarEventId({ ...booking });

    expect(retry).toBe(first);
    expect(first).toMatch(/^[0-9a-v]{5,1024}$/);
  });

  it('changes the ID when the booking revision changes', () => {
    expect(getDeterministicCalendarEventId({ ...booking, bookingRevision: 2 }))
      .not.toBe(getDeterministicCalendarEventId(booking));
  });
});

it("consults only occupied intervals and rejects per-calendar errors", async () => {
  const query = vi.fn();
  vi.resetModules();
  vi.stubEnv('GOOGLE_CALENDAR_ID', 'teacher-test');
  vi.stubEnv('GOOGLE_CALENDAR_SERVICE_ACCOUNT', JSON.stringify({ client_email: 'test@example.invalid', private_key: 'fixture' }));
  vi.doMock('googleapis/build/src/apis/calendar', () => ({
    auth: { JWT: class {} }, calendar: () => ({ freebusy: { query } }),
  }));
  try {
    const { getTeacherBusyTimes } = await import('../src/server/integrations/google-calendar');
    const start = '2027-03-29T09:00:00Z', end = '2027-03-29T10:00:00Z';
    query.mockResolvedValueOnce({ data: { calendars: { 'teacher-test': { busy: [{ start, end }] } } } });
    expect(await getTeacherBusyTimes(start, end)).toEqual([{ from: Date.parse(start), until: Date.parse(end) }]);
    expect(query).toHaveBeenCalledWith({ requestBody: { timeMin: start, timeMax: end, items: [{ id: 'teacher-test' }] } });
    query.mockResolvedValueOnce({ data: { calendars: { 'teacher-test': { errors: [{ reason: 'forbidden' }] } } } });
    await expect(getTeacherBusyTimes(start, end)).rejects.toThrow('CALENDAR_AVAILABILITY_UNAVAILABLE');
  } finally {
    vi.doUnmock('googleapis/build/src/apis/calendar');
    vi.unstubAllEnvs();
    vi.resetModules();
  }
});
