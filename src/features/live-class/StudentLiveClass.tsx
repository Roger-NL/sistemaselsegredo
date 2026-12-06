"use client";
import Link from "next/link";
import { InterfaceIcon } from "@/components/ui/InterfaceIcon";

import { BrowserText } from "@/components/i18n/BrowserText";

import "./live-class.css";
import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarDays, Check, ChevronLeft, ChevronRight, Globe, LockKeyhole, X } from "lucide-react";
import type { StudentWorkspace } from "@/contracts/workspace";
import { LIVE_CLASS_LABELS, liveClassDate, type LiveClassAvailability } from "@/contracts/live-class";
import { calendarDays, offsetMonth } from "./calendar";
import { studentWorkspace } from "@/features/dashboard/workspace-store";
import { flushFirstDayReading, hasPendingFirstDayReading } from "@/features/first-day/first-day-account-store";
import { accountCanPractice } from "@/features/dashboard/practice-access";

export function StudentLiveClass({ workspace, disabled, onCloseDashboard }: {
  workspace: StudentWorkspace;
  disabled: boolean;
  onCloseDashboard?: () => void;
}) {
  const [receivedData, setData] = useState<LiveClassAvailability | null>(null);
  const [month, setMonth] = useState("");
  const [day, setDay] = useState("");
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const dialog = useRef<HTMLDialogElement>(null);
  const sequence = useRef(0);
  const dashboardView = Boolean(onCloseDashboard);
  useEffect(() => {
    if (dashboardView && !dialog.current?.open) dialog.current?.showModal();
  }, [dashboardView]);
  const uid = workspace.account.id;
  const data = receivedData?.userId === uid ? receivedData : null;
  const load = useCallback(async () => {
    const ticket = ++sequence.current;
    async function readAvailability(): Promise<LiveClassAvailability | null> {
      const response = await fetch(`/api/student/live-class${month ? `?month=${month}` : ""}`, { cache: "no-store" });
      // The GET validates the requested month against the server's calendar window.
      // Clearing it restarts the request using the server's current month.
      if (month && response.status === 400) {
        if (ticket === sequence.current) {
          setMonth("");
          setData(null);
          setDay("");
          setSelected("");
        }
        return null;
      }
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível carregar sua aula.");
      if (result.userId !== uid) throw new Error("A conta conectada mudou. Atualize o painel.");
      return result;
    }

    try {
      let result = await readAvailability();
      if (!result || ticket !== sequence.current) return;
      let syncError = "";
      if (!result.eligible && (!result.booking || result.booking.status === "cancelled") && hasPendingFirstDayReading(uid)) {
        try { await flushFirstDayReading(uid); }
        catch (cause) {
          syncError = cause instanceof Error ? cause.message : "Não foi possível sincronizar o First Day.";
        }
        if (ticket !== sequence.current) return;
        if (!syncError) result = await readAvailability();
      }
      if (result && ticket === sequence.current) { setData(result); setError(syncError); }
    } catch (cause) {
      if (ticket === sequence.current) {
        setData(null);
        setSelected("");
        setError(cause instanceof Error ? cause.message : "Não foi possível carregar sua aula.");
      }
    }
    finally { if (ticket === sequence.current) setLoading(false); }
  }, [month, uid]);
  // A panel refresh must also reload the booking when study progress is unchanged.
  useEffect(() => {
    const sequenceRef = sequence;
    void load();
    const refresh = () => { if (document.visibilityState === "visible") void load(); };
    const interval = setInterval(refresh, 30_000);
    window.addEventListener("focus", refresh);
    return () => { sequenceRef.current++; clearInterval(interval); window.removeEventListener("focus", refresh); };
  }, [load, workspace]);
  const booking = data ? data.booking : workspace.liveClass?.userId === uid ? workspace.liveClass : null;
  const available = Boolean(data?.eligible && (!booking || booking.status === "cancelled") && accountCanPractice(workspace.account.status));
  const currentMonth = data ? new Intl.DateTimeFormat("sv-SE", { timeZone: data.timezone, year: "numeric", month: "2-digit" }).format(new Date()) : "";
  const activeDay = data?.slots.some(slot => slot.day === day) ? day : data?.slots[0]?.day || "";
  const times = data?.slots.filter(slot => slot.day === activeDay) || [];
  const choice = (!month || data?.month === month) && times.find(slot => slot.start === selected);

  async function book() {
    if (!choice || busy || disabled || !available) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await studentWorkspace.flush();
      const response = await fetch("/api/student/live-class", { method: "POST", headers: { "Content-Type": "application/json", "X-Workspace-Uid": uid }, body: JSON.stringify({ start: choice.start }) });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 409) {
          setSelected("");
          await load();
        }
        throw new Error(result.error || "Não foi possível agendar.");
      }
      if (studentWorkspace.getSnapshot().workspace?.account.id !== uid) throw new Error("A conta conectada mudou. Atualize o painel.");
      // An availability response started before the reservation cannot supersede its receipt.
      sequence.current++;
      setData(previous => previous ? { ...previous, booking: result.booking, slots: [] } : previous);
      setNotice("Pedido enviado ao professor. Acompanhe a confirmação aqui.");
      if (!dashboardView) dialog.current?.close();
      setSelected("");
      void studentWorkspace.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível agendar. Tente novamente."); }
    finally { setBusy(false); }
  }
  const bookingSummary = <>
    <strong className="live-class-title">{booking ? <BrowserText>{LIVE_CLASS_LABELS[booking.status]}</BrowserText> : loading ? <BrowserText>{"Carregando…"}</BrowserText> : available ? <BrowserText>{"Sua vez de conversar."}</BrowserText> : <BrowserText>{"Um próximo encontro."}</BrowserText>}</strong>
    {(!dashboardView || !booking) && <p>Uma aula gratuita de uma hora com o professor após a conclusão de First Day.</p>}
    {booking && <div className="live-class-booking"><time dateTime={booking.start}><BrowserText>{liveClassDate(booking.start, booking.timezone)}</BrowserText></time><small><BrowserText>1 hora · </BrowserText><BrowserText>{booking.timezone}</BrowserText></small>{booking.reason && <p><BrowserText>{booking.reason}</BrowserText></p>}{booking.status === "confirmed" && (booking.meetingUrl ? <a href={booking.meetingUrl} target="_blank" rel="noreferrer">Entrar na aula <InterfaceIcon name="arrow-up-right" /></a> : <p>O professor enviará as orientações de acesso pelo contato do painel.</p>)}{booking.status === "pending" && <p>O professor recebeu seu pedido. O horário será confirmado nesta área.</p>}</div>}
    {booking && ["pending", "confirmed"].includes(booking.status) && <a href="#contato">Falar com o professor <InterfaceIcon name="arrow-up-right" /></a>}
    {(!booking || booking.status === "cancelled") && data && !data.eligible && !loading && !error && <p className="live-class-lock"><LockKeyhole size={16} aria-hidden="true" />{!accountCanPractice(workspace.account.status) ? <BrowserText>{"Seu acesso à aula está indisponível. Fale com o professor."}</BrowserText> : <BrowserText>{`Conclua First Day para liberar a agenda. ${data.completed} de ${data.total} páginas concluídas.`}</BrowserText>}</p>}
  </>;
  return <article className={dashboardView ? "study-agenda-host" : "student-progress-card live-class-card"} id="aula-ao-vivo" tabIndex={-1} aria-label="Minha aula ao vivo">
    {!dashboardView && <><span><CalendarDays size={17} aria-hidden="true" />Minha aula ao vivo</span>
    {bookingSummary}
    <button type="button" className="dashboard-primary" disabled={!available || disabled || loading} onClick={() => { setNotice(""); dialog.current?.showModal(); void load(); }}><CalendarDays size={16} aria-hidden="true" />{booking?.status === "cancelled" ? <BrowserText>{"Escolher outro horário"}</BrowserText> : booking?.status === "pending" ? <BrowserText>{"Pedido enviado"}</BrowserText> : booking?.status === "confirmed" ? <BrowserText>{"Aula agendada"}</BrowserText> : booking?.status === "completed" ? <BrowserText>{"Aula concluída"}</BrowserText> : <BrowserText>{"Agendar minha aula"}</BrowserText>}</button>
    {notice && <p role="status" className="student-sent"><Check size={16} /><BrowserText>{notice}</BrowserText></p>}
    {error && <div role="alert" className="dashboard-form-error"><p><BrowserText>{error}</BrowserText></p><button type="button" onClick={() => void load()}>Tentar novamente</button></div>}
    </>}
    <dialog ref={dialog} className={dashboardView ? "live-class-dialog study-agenda" : "live-class-dialog"} onClose={onCloseDashboard} aria-labelledby="live-class-dialog-title" onCancel={event => { if (busy) event.preventDefault(); }}>
      <header><div>{!dashboardView && <p className="dashboard-overline">SEU ENCONTRO COM O PROFESSOR</p>}<h2 id="live-class-dialog-title">{dashboardView && !available ? "Minha aula ao vivo" : "Vamos marcar?"}</h2></div><button type="button" className="dashboard-icon-button" aria-label="Fechar agenda" disabled={busy} onClick={() => dialog.current?.close()}><X size={20} /></button></header>
      {dashboardView && !available ? <div className="study-agenda-summary" aria-live="polite">{bookingSummary}
        {notice && <p className="dashboard-sr-only" role="status">{notice}</p>}
        {error && <div role="alert" className="dashboard-form-error"><p>{error}</p><button type="button" onClick={() => void load()}>Tentar novamente</button></div>}
        {data && !data.eligible && (!booking || booking.status === "cancelled") && accountCanPractice(workspace.account.status) &&
          <Link className="study-return" href="/first-day" prefetch={false}>Continuar First Day <InterfaceIcon name="arrow-up-right" /></Link>}
        {booking && <footer><button type="button" className="dashboard-primary" onClick={() => dialog.current?.close()}>Voltar ao painel</button></footer>}
      </div> : <>
      <p>Escolha um horário para sua aula gratuita de uma hora. O pedido será enviado ao professor para confirmação.</p>
      {dashboardView && booking?.status === "cancelled" && <p className="study-agenda-previous">
        Seu horário anterior foi cancelado.{booking.reason && <> <BrowserText>{booking.reason}</BrowserText></>}
      </p>}
      {data && <div className="live-class-picker"><div className="live-class-calendar">
      {!dashboardView && <p className="live-class-timezone"><BrowserText>Horários em </BrowserText><BrowserText>{data.timezone}</BrowserText><BrowserText>.</BrowserText></p>}
      <div className="live-class-month"><button type="button" aria-label="Mês anterior" disabled={busy || data.month <= currentMonth} onClick={() => { setMonth(offsetMonth(data.month, -1)); setSelected(""); }}><ChevronLeft size={18} /></button><strong><BrowserText>{new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${data.month}-01T12:00:00Z`))}</BrowserText></strong><button type="button" aria-label="Próximo mês" disabled={busy || data.month >= offsetMonth(currentMonth, 2)} onClick={() => { setMonth(offsetMonth(data.month, 1)); setSelected(""); }}><ChevronRight size={18} /></button></div>
      <div className="live-class-days" aria-label="Escolha o dia">{(dashboardView ? ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"] : ["D", "S", "T", "Q", "Q", "S", "S"]).map((label, index) => <span aria-hidden="true" key={`weekday-${index}`}><BrowserText>{label}</BrowserText></span>)}{Array.from({ length: new Date(`${data.month}-01T12:00:00Z`).getUTCDay() }, (_, index) => <span key={`offset-${index}`} />)}{calendarDays(data.month).map(date => <button type="button" key={date} aria-label={`Dia ${date.slice(-2)}`} aria-pressed={date === activeDay} disabled={busy || !data.slots.some(slot => slot.day === date)} onClick={() => { setDay(date); setSelected(""); }}><BrowserText>{Number(date.slice(-2))}</BrowserText></button>)}</div>
      </div><div className="live-class-slots"><div className="live-class-slot-heading"><h3><BrowserText>Horários</BrowserText>{activeDay ? <BrowserText>{` · ${activeDay.slice(-2)}/${activeDay.slice(5, 7)}`}</BrowserText> : <BrowserText>{""}</BrowserText>}</h3>{dashboardView && <p className="live-class-timezone"><Globe size={14} aria-hidden="true"/> <BrowserText>{data.timezone}</BrowserText></p>}</div><div className="live-class-times" aria-label="Escolha o horário">{times.map(slot => <button type="button" key={slot.start} aria-pressed={selected === slot.start} disabled={busy} onClick={() => setSelected(slot.start)}><BrowserText>{slot.time}</BrowserText></button>)}</div>{!times.length && <p>Nenhum horário disponível neste mês. Experimente o próximo.</p>}
      {choice && <p className="live-class-choice"><BrowserText>Sua escolha: </BrowserText><strong><BrowserText>{liveClassDate(choice.start, data.timezone)}</BrowserText></strong> <BrowserText>· </BrowserText><BrowserText>{data.timezone}</BrowserText></p>}</div></div>}
      {error && <div role="alert" className="dashboard-form-error"><p><BrowserText>{error}</BrowserText></p>
        {dashboardView && <button type="button" onClick={() => void load()}>Tentar novamente</button>}
      </div>}
      <footer><button type="button" className="dashboard-primary" disabled={!choice || busy || disabled || !available} onClick={() => void book()}>{busy ? <BrowserText>{"Enviando pedido…"}</BrowserText> : <BrowserText>{"Solicitar este horário"}</BrowserText>}</button><small>Uma aula gratuita por conta. Você poderá acompanhar o pedido no painel.</small></footer></>}
    </dialog>
  </article>;
}
