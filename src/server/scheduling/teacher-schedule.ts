import "server-only";
import type { Transaction } from "firebase-admin/firestore";
import { getAdminDb } from "@/server/firebase";

const bookingFields = {
  free: { collection: "demo_live_classes", start: "start", end: "end", statuses: ["pending", "confirmed", "completed"] },
  premium: { collection: "live_sessions", start: "requestedSlotStart", end: "requestedSlotEnd", statuses: ["pending_confirmation", "confirmed", "completed"] },
} as const;

type BookingType = keyof typeof bookingFields;
export type BookingInterval = { start: string; end: string };

export function overlapsBooking(slot: BookingInterval, other: BookingInterval) {
  return Date.parse(slot.start) < Date.parse(other.end) && Date.parse(other.start) < Date.parse(slot.end);
}

export async function readTeacherReservations(
  firstStart: string,
  transaction?: Transaction,
  except?: { type: BookingType; id: string },
): Promise<BookingInterval[]> {
  const reservations = await Promise.all(Object.entries(bookingFields).map(async ([type, fields]) => {
    const query = getAdminDb().collection(fields.collection).where(fields.end, ">", firstStart);
    const snapshot = await (transaction ? transaction.get(query) : query.get());
    return snapshot.docs.flatMap(doc => {
      const { status, [fields.start]: start, [fields.end]: end } = doc.data();
      const statuses: readonly string[] = fields.statuses;
      if ((except?.type === type && except.id === doc.id) || !statuses.includes(status) || typeof start !== "string" || typeof end !== "string") return [];
      return [{ start, end }];
    });
  }));
  return reservations.flat();
}

export async function reserveTeacherInterval(transaction: Transaction, slot: BookingInterval, except?: { type: BookingType; id: string }) {
  const day = new Date(slot.start);
  day.setUTCHours(0, 0, 0, 0);
  const days = getAdminDb().collection("teacher_schedule_days");
  const refs = [];
  for (; day.getTime() < Date.parse(slot.end); day.setUTCDate(day.getUTCDate() + 1)) {
    refs.push(days.doc(day.toISOString().slice(0, 10)));
  }

  // Both calendars contend on the same UTC day, including when neither has a booking yet.
  const revisions = await Promise.all(refs.map(ref => transaction.get(ref)));
  const reserved = await readTeacherReservations(slot.start, transaction, except);
  if (reserved.some(other => overlapsBooking(slot, other))) return false;
  refs.forEach((ref, index) => {
    transaction.set(ref, { revision: (Number(revisions[index].data()?.revision) || 0) + 1 });
  });
  return true;
}
