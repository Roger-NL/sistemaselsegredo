"use client";

import { useEffect, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";
import { BrowserText } from "@/components/i18n/BrowserText";
import type { AdminLiveClassAvailability as Availability } from "@/contracts/live-class";
import { offsetMonth } from "./calendar";

const monthFormat = new Intl.DateTimeFormat("pt-BR", { year: "numeric", month: "long", timeZone: "UTC" });
const dayFormat = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" });

type RequestState = { month: string };
type Result = { request: RequestState; refreshKey: number; availability: Availability | null; error: string };

export function AdminLiveClassAvailability({ refreshKey }: { refreshKey: number }) {
  const [open, setOpen] = useState(false);
  return <details className="live-class-admin-availability" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary><CalendarDays size={17} aria-hidden="true"/>Consultar horários livres</summary>
    {open && <AvailabilityMonth refreshKey={refreshKey}/>}
  </details>;
}

function AvailabilityMonth({ refreshKey }: { refreshKey: number }) {
  const [request, setRequest] = useState<RequestState>({ month: "" });
  const [result, setResult] = useState<Result>();
  const [day, setDay] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/api/admin/live-classes?month=${request.month}`, { cache: "no-store", signal: controller.signal });
        const body = await response.json() as Availability & { error?: string };
        if (!response.ok) throw new Error(body.error || "Não foi possível consultar os horários.");
        if (!controller.signal.aborted) setResult({ request, refreshKey, availability: body, error: "" });
      } catch (cause) {
        if (!controller.signal.aborted) {
          setResult({ request, refreshKey, availability: null, error: cause instanceof Error ? cause.message : "Não foi possível consultar os horários." });
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [request, refreshKey]);

  const settled = result?.request === request && result.refreshKey === refreshKey ? result : undefined;
  const availability = settled?.availability;
  const days = [...new Set(availability?.slots.map(slot => slot.day))];
  const selectedDay = days.includes(day) ? day : days[0];
  const times = availability?.slots.filter(slot => slot.day === selectedDay);

  return <div className="live-class-admin-month" aria-busy={!settled}>
    {!settled && <p role="status">Consultando horários…</p>}
    {settled?.error && <div className="live-class-admin-availability-error"><p role="alert"><BrowserText>{settled.error}</BrowserText></p>
      <button type="button" className="admin-button" onClick={() => setRequest({ month: request.month })}><RotateCcw size={15} aria-hidden="true"/>Tentar novamente</button>
      {request.month && <button type="button" className="admin-button" onClick={() => setRequest({ month: "" })}>Voltar ao mês atual</button>}
    </div>}
    {availability && <>
      <div className="live-class-admin-month-header">
        <button type="button" className="admin-icon-button" aria-label="Mês anterior" disabled={availability.month <= availability.currentMonth}
          onClick={() => setRequest({ month: offsetMonth(availability.month, -1) })}><ChevronLeft size={19} aria-hidden="true"/></button>
        <strong><BrowserText>{monthFormat.format(new Date(`${availability.month}-01T12:00:00Z`))}</BrowserText></strong>
        <button type="button" className="admin-icon-button" aria-label="Próximo mês" disabled={availability.month >= offsetMonth(availability.currentMonth, 2)}
          onClick={() => setRequest({ month: offsetMonth(availability.month, 1) })}><ChevronRight size={19} aria-hidden="true"/></button>
      </div>
      {selectedDay ? <><label>Dia com horários livres<select value={selectedDay} onChange={event => setDay(event.target.value)}>
        {days.map(date => <option key={date} value={date}>{dayFormat.format(new Date(`${date}T12:00:00Z`))}</option>)}
      </select></label><ul className="live-class-admin-times" aria-label="Horários livres">
        {times?.map(slot => <li key={slot.start}><time dateTime={slot.start}>{slot.time}</time></li>)}
      </ul></> : <p>Nenhum horário livre neste mês.</p>}
      <p className="live-class-admin-zone">Fuso da agenda <BrowserText>{availability.timezone}</BrowserText></p>
    </>}
  </div>;
}
