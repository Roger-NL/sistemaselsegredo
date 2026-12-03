"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, RotateCcw, Search } from "lucide-react";
import { BrowserText } from "@/components/i18n/BrowserText";
import { InterfaceIcon } from "@/components/ui/InterfaceIcon";
import type { Activity, AdminUser } from "@/contracts/management";
import { canRequestLiveClass, LIVE_CLASS_REQUEST_ACTIVITY, liveClassRequestTime, type LiveClassBooking, type LiveClassStatus } from "@/contracts/live-class";
import { filterUsers } from "@/features/admin/model";
import { AdminLiveClassAvailability } from "./AdminLiveClassAvailability";
import "./live-class.css";

export type AgendaFilter = LiveClassStatus | "all" | "ready" | "unbooked";
type Decision = "confirm" | "cancel" | "complete";
type AgendaEntry = { user: AdminUser; booking: LiveClassBooking | null };

const labels: Record<AgendaFilter, string> = {
  all: "Todos",
  pending: "Solicitadas",
  confirmed: "Confirmadas",
  cancelled: "Canceladas",
  completed: "Realizadas",
  ready: "Podem agendar",
  unbooked: "Sem agendamento",
};
const statusLabels: Record<LiveClassStatus, string> = {
  pending: "Aguardando confirmação",
  confirmed: "Confirmada",
  cancelled: "Cancelada",
  completed: "Realizada",
};
const statusOrder: Record<LiveClassStatus | "unbooked", number> = { pending: 0, confirmed: 1, completed: 2, cancelled: 3, unbooked: 4 };
const filters = Object.keys(labels) as AgendaFilter[];
const dateFormats = new Map<string, Intl.DateTimeFormat>();
const pageSize = 20;

function matchesStatus(entry: AgendaEntry, filter: AgendaFilter) {
  if (filter === "all") return true;
  if (filter === "ready") return canRequestLiveClass(entry.user.canBookLiveClass, entry.booking?.status);
  return (entry.booking?.status ?? "unbooked") === filter;
}

function compareEntries(a: AgendaEntry, b: AgendaEntry) {
  const aStatus = a.booking?.status ?? "unbooked";
  const bStatus = b.booking?.status ?? "unbooked";
  const difference = statusOrder[aStatus] - statusOrder[bStatus];
  if (difference || !a.booking || !b.booking) return difference || a.user.name.localeCompare(b.user.name, "pt-BR");
  return aStatus === "pending" || aStatus === "confirmed"
    ? a.booking.start.localeCompare(b.booking.start) : b.booking.updatedAt.localeCompare(a.booking.updatedAt);
}

function dateFormat(timezone?: string) {
  const key = timezone ?? "";
  const cached = dateFormats.get(key);
  if (cached) return cached;
  const format = new Intl.DateTimeFormat("pt-BR", {
    timeZone: timezone, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
  dateFormats.set(key, format);
  return format;
}

function bookingTime(booking: LiveClassBooking) {
  try {
    return dateFormat(booking.timezone).formatRange(new Date(booking.start), new Date(booking.end));
  } catch {
    return "Horário indisponível";
  }
}

function activityTime(value: string, timezone?: string) {
  try {
    return dateFormat(timezone).format(new Date(value));
  } catch {
    return "Data indisponível";
  }
}

function schedulingHistory(activity: Activity[]) {
  const byUser = new Map<string, Activity[]>();
  for (const entry of activity) {
    if (entry.description !== LIVE_CLASS_REQUEST_ACTIVITY &&
      entry.description !== "Sua aula gratuita foi confirmada" &&
      entry.description !== "Aula gratuita realizada" &&
      !entry.description.startsWith("Agendamento cancelado:")) continue;
    const history = byUser.get(entry.userId) ?? [];
    history.push(entry);
    byUser.set(entry.userId, history);
  }
  return byUser;
}

function BookingHistory({ booking, activity }: { booking: LiveClassBooking; activity?: Activity[] }) {
  const knownDate = liveClassRequestTime(booking, activity?.filter(item => item.description === LIVE_CLASS_REQUEST_ACTIVITY).map(item => item.at));
  const [lookup, setLookup] = useState<string | null>();
  const [failed, setFailed] = useState(false);
  const lookupStarted = useRef(false);
  const requestedAt = knownDate ?? lookup;
  async function loadRequestTime() {
    if (knownDate || lookupStarted.current) return;
    lookupStarted.current = true;
    setFailed(false);
    try {
      const params = new URLSearchParams({ bookingId: booking.id, revision: String(booking.revision) });
      const response = await fetch(`/api/admin/live-classes?${params}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Não foi possível consultar a data do pedido.");
      const data = await response.json() as { requestedAt: string | null };
      setLookup(data.requestedAt);
    } catch {
      lookupStarted.current = false;
      setFailed(true);
    }
  }

  return <details className="live-class-admin-history" onToggle={event => {
    if (event.currentTarget.open) void loadRequestTime();
  }}>
    <summary>Histórico do agendamento</summary>
    <p>{booking.status === "cancelled" ? "Último pedido em" : "Pedido atual em"}{" "}
      {requestedAt ? <time dateTime={requestedAt}><BrowserText>{activityTime(requestedAt, booking.timezone)}</BrowserText></time>
        : <span aria-live="polite">{failed ? "Não foi possível consultar a data." : lookup === null ? "Data indisponível" : "Consultando o histórico…"}</span>}
    </p>
    {failed && requestedAt === undefined && <button type="button" className="admin-text-button" onClick={() => void loadRequestTime()}>Tentar novamente</button>}
    <p>Última atualização em <time dateTime={booking.updatedAt}><BrowserText>{activityTime(booking.updatedAt, booking.timezone)}</BrowserText></time></p>
    {activity?.length ? <ol>{activity.map(item => <li key={item.id}>
      <span><BrowserText>{item.description}</BrowserText></span>
      <time dateTime={item.at}><BrowserText>{activityTime(item.at, booking.timezone)}</BrowserText></time>
    </li>)}</ol> : null}
  </details>;
}

export function AdminLiveClasses({ uid, userId, users, activity, initialFilter = "all", onUpdated }: {
  uid: string;
  userId?: string;
  users: AdminUser[];
  activity: Activity[];
  initialFilter?: AgendaFilter;
  onUpdated: () => Promise<void>;
}) {
  const [filter, setFilter] = useState<AgendaFilter>(initialFilter);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<{ booking: LiveClassBooking; decision: Decision } | null>(null);
  const [reason, setReason] = useState("");
  const [meetingUrl, setMeetingUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [receipts, setReceipts] = useState<ReadonlyMap<string, LiveClassBooking>>(() => new Map());
  const [availabilityRevision, setAvailabilityRevision] = useState(0);
  const decisionForm = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!selected) return;
    decisionForm.current?.scrollIntoView({ block: "nearest", behavior: "instant" });
    decisionForm.current?.querySelector<HTMLElement>("input,textarea,button")?.focus({ preventScroll: true });
  }, [selected]);

  const scoped = users.filter(user => userId ? user.id === userId : user.role === "student");
  const entries = scoped.map(user => {
    const receipt = receipts.get(user.id);
    return { user, booking: receipt && receipt.revision > (user.liveClass?.revision ?? 0) ? receipt : user.liveClass };
  });
  const history = schedulingHistory(activity);
  const matchingIds = new Set(filterUsers(scoped, search, "all", "all").map(user => user.id));
  const matching = entries.filter(entry => matchingIds.has(entry.user.id));
  const visible = matching.filter(entry => matchesStatus(entry, filter)).sort(compareEntries);
  const pageCount = Math.max(1, Math.ceil(visible.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageStart = (currentPage - 1) * pageSize;
  const displayed = visible.slice(pageStart, pageStart + pageSize);
  const now = Date.now();

  async function refresh() {
    if (saving || refreshing) return;
    setRefreshing(true);
    try { await onUpdated(); setAvailabilityRevision(current => current + 1); }
    catch { setError("Não foi possível atualizar a agenda. Tente novamente."); }
    finally { setRefreshing(false); }
  }

  function openDecision(booking: LiveClassBooking, decision: Decision) {
    setError("");
    setNotice("");
    setReason("");
    setMeetingUrl(decision === "confirm" ? booking.meetingUrl : "");
    setSelected({ booking, decision });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || saving) return;
    const { booking, decision } = selected;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/admin/live-classes", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Workspace-Uid": uid },
        body: JSON.stringify({ id: booking.id, revision: booking.revision, decision, reason, meetingUrl }),
      });
      const result = await response.json() as { booking?: LiveClassBooking; error?: string };
      if (response.status === 409) { setSelected(null); await onUpdated(); }
      if (!response.ok || !result.booking) throw new Error(result.error || "Não foi possível atualizar a aula.");
      const updated = result.booking;
      setReceipts(current => new Map(current).set(updated.userId, updated));
      setNotice("O agendamento foi atualizado no painel do aluno.");
      setSelected(null);
      setAvailabilityRevision(current => current + 1);
      await onUpdated();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível atualizar a aula.");
    } finally {
      setSaving(false);
    }
  }

  return <section className="admin-card live-class-admin" aria-labelledby="live-class-admin-title">
    <header className="admin-card-heading">
      <div><h2 id="live-class-admin-title"><CalendarDays size={20} aria-hidden="true"/>Aulas gratuitas dos alunos</h2>
        <p>Acompanhe os pedidos e quem ainda pode agendar.</p></div>
      <button type="button" className="admin-button" disabled={saving || refreshing} onClick={() => void refresh()}>
        <RotateCcw size={15} aria-hidden="true"/>{refreshing ? "Atualizando…" : "Atualizar agenda"}
      </button>
    </header>
    <AdminLiveClassAvailability refreshKey={availabilityRevision}/>
    <div className="live-class-admin-toolbar">
      {!userId && <label className="live-class-admin-search">Buscar aluno
        <span><Search size={17} aria-hidden="true"/>
          <input type="search" placeholder="Nome ou e-mail" value={search} onChange={event => {
            setSearch(event.target.value);
            setPage(1);
          }}/>
        </span>
      </label>}
      <div className="live-class-admin-filters" role="group" aria-label="Estados da aula">
        {filters.map(status => <button key={status} type="button" aria-pressed={filter === status} onClick={() => {
          if (status === filter) return;
          setFilter(status);
          setPage(1);
        }}>
          <BrowserText>{labels[status]}</BrowserText><span><BrowserText>{matching.filter(entry => matchesStatus(entry, status)).length}</BrowserText></span>
        </button>)}
      </div>
    </div>
    {error && <p className="live-class-admin-feedback admin-form-error" role="alert"><BrowserText>{error}</BrowserText></p>}
    {notice && <p className="live-class-admin-feedback admin-notice" role="status"><BrowserText>{notice}</BrowserText></p>}
    {pageCount > 1 && <nav className="admin-pagination" aria-label="Páginas da agenda">
      <button type="button" className="admin-button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>
        <ChevronLeft size={16} aria-hidden="true"/>Anterior
      </button>
      <span aria-live="polite"><BrowserText>{`${pageStart + 1}–${pageStart + displayed.length} de ${visible.length}`}</BrowserText></span>
      <button type="button" className="admin-button" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>
        Próxima<ChevronRight size={16} aria-hidden="true"/>
      </button>
    </nav>}
    <div className="live-class-admin-list">
      {displayed.map(({ user, booking }) => <article key={user.id} className="live-class-admin-item">
        <div className="live-class-admin-person">
          <span className="live-class-admin-status" data-status={booking?.status ?? "unbooked"}>
            <BrowserText>{booking ? statusLabels[booking.status] : "Sem agendamento"}</BrowserText>
          </span>
          <h3><BrowserText>{user.name}</BrowserText></h3>
          {user.email && <p><BrowserText>{user.email}</BrowserText></p>}
        </div>
        <div className="live-class-admin-slot">
          {booking ? <>
            <p><time dateTime={booking.start}><BrowserText>{bookingTime(booking)}</BrowserText></time></p>
            <p className="live-class-admin-zone"><BrowserText>{booking.timezone}</BrowserText></p>
            {booking.status === "pending" && Date.parse(booking.start) <= now && <p className="live-class-admin-overdue">Horário já passou</p>}
            {booking.reason && <p>Motivo <BrowserText>{booking.reason}</BrowserText></p>}
            {booking.status === "cancelled" && user.canBookLiveClass && <p>Disponível para novo pedido</p>}
            {booking.status === "confirmed" && booking.meetingUrl && <a href={booking.meetingUrl} target="_blank" rel="noreferrer">
              Link da aula <InterfaceIcon name="arrow-up-right"/>
            </a>}
          </> : <p>{user.canBookLiveClass ? "Pode solicitar a aula" : user.status === "suspended" || user.status === "rejected"
            ? "Acesso indisponível" : "Agenda ainda não liberada"}</p>}
        </div>
        {booking && (booking.status === "pending" || booking.status === "confirmed") && <div className="live-class-admin-actions">
          {Date.parse(booking.start) > now && (user.status === "active" || user.status === "pending") && <button type="button" className="admin-button admin-button-primary" disabled={saving}
            onClick={() => openDecision(booking, "confirm")}>{booking.status === "confirmed" ? "Editar acesso" : "Confirmar aula"}</button>}
          <button type="button" className="admin-button" disabled={saving} onClick={() => openDecision(booking, "cancel")}>Cancelar horário</button>
          {booking.status === "confirmed" && Date.parse(booking.end) <= now && <button type="button" className="admin-button" disabled={saving}
            onClick={() => openDecision(booking, "complete")}>Marcar realizada</button>}
        </div>}
        {booking && <BookingHistory key={booking.revision} booking={booking} activity={history.get(user.id)}/>}
      </article>)}
      {!visible.length && <div className="admin-empty"><CalendarDays size={26} aria-hidden="true"/>
        <h3>Nenhum aluno nesta seleção.</h3><p>{search || filter !== "all" ? "Ajuste a busca ou os filtros." : "Os alunos cadastrados aparecerão aqui."}</p>
      </div>}
    </div>
    {selected && <form ref={decisionForm} onSubmit={submit} className="live-class-admin-decision">
      <h3>{selected.decision === "confirm" ? selected.booking.status === "confirmed" ? "Editar acesso" : "Confirmar aula"
        : selected.decision === "cancel" ? "Cancelar agendamento" : "Registrar aula realizada"}</h3>
      <p><BrowserText>{selected.booking.studentName}</BrowserText><span> · </span>
        <BrowserText>{bookingTime(selected.booking)}</BrowserText><span> · </span><BrowserText>{selected.booking.timezone}</BrowserText></p>
      <fieldset disabled={saving}>
        {selected.decision === "confirm" && <label>Link de acesso à aula (opcional)
          <input type="url" placeholder="https://…" value={meetingUrl} onChange={event => setMeetingUrl(event.target.value)} maxLength={1000}/>
          <small>Sem link, envie as orientações pelo contato com o aluno no painel.</small>
        </label>}
        {selected.decision === "cancel" && <label>Motivo para o aluno
          <textarea required value={reason} onChange={event => setReason(event.target.value)} maxLength={1000} rows={3}/>
          <small>O horário será liberado. Quem ainda tem direito à aula poderá escolher outro.</small>
        </label>}
        <div><button type="submit" className="admin-button admin-button-primary">{saving ? "Salvando…" : "Salvar decisão"}</button>
          <button type="button" className="admin-button" onClick={() => setSelected(null)}>Voltar</button></div>
      </fieldset>
    </form>}
  </section>;
}
