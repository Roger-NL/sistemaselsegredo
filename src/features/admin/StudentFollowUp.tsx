"use client";

import { useState } from "react";
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight, GraduationCap, MessageSquare, Search } from "lucide-react";
import { STATUS_LABELS, type AdminUser } from "@/contracts/management";
import { conversationNeedsReply, type TeacherConversation } from "@/contracts/workspace";
import { LIVE_CLASS_LABELS, liveClassDate } from "@/contracts/live-class";
import { filterJourney, highestProgress, inReadingPeriod, journeyCounts, journeyStage, JOURNEY_LABELS, progressBands, type JourneyFilter } from "./student-journey";

const summaryStages = ["not_started", "conversation", "ready", "requested", "scheduled", "completed"] as const;
const pageSize = 12;
const formatter = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });

const duration = (seconds: number | null | undefined) => {
  if (seconds == null) return "Sem dados";
  const hours = Math.floor(seconds / 3600), minutes = Math.floor(seconds % 3600 / 60);
  if (hours >= 24) return `${Math.floor(hours / 24)} d ${hours % 24} h`;
  if (hours) return `${hours} h ${minutes} min`;
  return minutes ? `${minutes} min` : seconds ? `${seconds} s` : "0 min";
};

function relative(value: string | null | undefined, asOf: string) {
  if (!value) return "";
  const seconds = Math.max(0, Math.floor((Date.parse(asOf) - Date.parse(value)) / 1000));
  return seconds < 60 ? "Agora há pouco" : `Há ${duration(seconds)}`;
}

export function JourneySummary({ users, onChoose }: { users: AdminUser[]; onChoose: (stage: JourneyFilter) => void }) {
  const students = users.filter(user => user.role === "student"), counts = journeyCounts(students);
  return <section className="admin-card admin-journey-summary">
    <header className="admin-card-heading"><div><h2><GraduationCap size={19} aria-hidden="true" />Percurso dos alunos</h2><p>Da primeira leitura à aula ao vivo.</p></div><button type="button" className="admin-text-button" onClick={() => onChoose("all")}>Ver alunos<ArrowRight size={15} aria-hidden="true" /></button></header>
    <div className="admin-journey-counts">{summaryStages.map(stage => <button key={stage} type="button" onClick={() => onChoose(stage)}><span>{JOURNEY_LABELS[stage]}</span><strong>{counts[stage]}</strong><span>Ver alunos<ArrowRight size={14} aria-hidden="true" /></span></button>)}</div>
  </section>;
}

export function StudentFollowUp({ users, conversations, stage, asOf, onStageChange, onManage, onSchedule, onMessages }: {
  users: AdminUser[]; conversations: TeacherConversation[]; stage: JourneyFilter; asOf: string; onStageChange: (stage: JourneyFilter) => void;
  onManage: (uid: string) => void; onSchedule: (uid: string) => void; onMessages: (uid: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [includeManagers, setIncludeManagers] = useState(false);
  const [basis, setBasis] = useState<"registration" | "activity">("registration");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [mode, setMode] = useState<"all" | "range" | "milestone">("all");
  const [minimum, setMinimum] = useState(0);
  const [maximum, setMaximum] = useState(100);
  const [page, setPage] = useState(1);

  const invalidDates = Boolean(from && to && from > to);
  const invalidRange = mode !== "all" && (minimum < 0 || minimum > 100 || mode === "range" && (maximum < minimum || maximum > 100));
  const cohort = invalidDates ? [] : filterJourney(users, search, stage, includeManagers).filter(user => inReadingPeriod(user, basis, from, to));
  const visible = invalidRange ? [] : cohort.filter(user => {
    const value = highestProgress(user);
    return mode === "all" || value >= minimum && (mode === "milestone" || value <= maximum);
  });
  const pageCount = Math.max(1, Math.ceil(visible.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const displayed = visible.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const total = users.filter(user => includeManagers || user.role === "student").length;
  const hasFilters = Boolean(search || stage !== "all" || from || to || mode !== "all" || includeManagers);

  function filter(update: () => void) {
    setPage(1);
    update();
  }

  function clear() {
    setPage(1); setSearch(""); setFrom(""); setTo(""); setBasis("registration"); setMode("all");
    setMinimum(0); setMaximum(100); setIncludeManagers(false); onStageChange("all");
  }

  return <section className="admin-card admin-followup">
    <header className="admin-card-heading"><div><h2>Progresso no First Day<span className="admin-inline-count">{total}</span></h2><p>Cada conta aparece uma vez. O maior progresso fica registrado durante as revisões.</p></div></header>
    <div className="admin-followup-filters">
      <label className="admin-search"><Search size={17} aria-hidden="true"/><span className="admin-sr-only">Buscar aluno</span><input type="search" placeholder="Nome ou e-mail" value={search} onChange={event => filter(() => setSearch(event.target.value))}/></label>
      <label>Etapa<select aria-label="Etapa" value={stage} onChange={event => filter(() => onStageChange(event.target.value as JourneyFilter))}><option value="all">Todas as etapas</option>{Object.entries(JOURNEY_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label className="admin-followup-managers"><input type="checkbox" checked={includeManagers} onChange={event => filter(() => setIncludeManagers(event.target.checked))}/>Incluir gestores</label>
    </div>
    <div className="admin-followup-filters admin-period-filters">
      <label>Período por<select aria-label="Período por" value={basis} onChange={event => filter(() => setBasis(event.target.value as "registration" | "activity"))}><option value="registration">Data de cadastro</option><option value="activity">Última atividade no First Day</option></select></label>
      <label>De<input type="date" aria-label="Início do período" value={from} onChange={event => filter(() => setFrom(event.target.value))}/></label>
      <label>Até<input type="date" aria-label="Fim do período" value={to} onChange={event => filter(() => setTo(event.target.value))}/></label>
      <label>Maior progresso<select aria-label="Maior progresso" value={mode} onChange={event => filter(() => setMode(event.target.value as typeof mode))}><option value="all">Todos os percentuais</option><option value="range">Faixa de progresso</option><option value="milestone">Marco atingido</option></select></label>
      {mode !== "all" && <label>{mode === "milestone" ? "Pelo menos (%)" : "Mínimo (%)"}<input type="number" min="0" max="100" value={minimum} onChange={event => filter(() => setMinimum(Number(event.target.value)))}/></label>}
      {mode === "range" && <label>Máximo (%)<input type="number" min="0" max="100" value={maximum} onChange={event => filter(() => setMaximum(Number(event.target.value)))}/></label>}
    </div>
    {invalidDates && <p className="admin-followup-result" role="alert">O início do período precisa vir antes do fim.</p>}
    {invalidRange && <p className="admin-followup-result" role="alert">Use percentuais entre 0 e 100 e um máximo igual ou maior que o mínimo.</p>}
    <div className="admin-progress-bands" aria-label="Alunos por faixa de progresso">
      {progressBands.map(band => <button type="button" key={band.label}
        aria-pressed={mode === "range" && minimum === band.min && maximum === band.max}
        onClick={() => filter(() => { setMode("range"); setMinimum(band.min); setMaximum(band.max); })}>
        <span>{band.label}</span><strong>{cohort.filter(user => highestProgress(user) >= band.min && highestProgress(user) <= band.max).length}</strong>
      </button>)}
    </div>
    <div className="admin-followup-result"><span role="status">{visible.length} {visible.length === 1 ? "conta encontrada" : "contas encontradas"}</span>{hasFilters && <button type="button" className="admin-text-button" onClick={clear}>Limpar filtros</button>}</div>
    {displayed.map(user => {
      const current = journeyStage(user), booking = user.liveClass, reading = user.firstDay;
      const messages = conversations.filter(item => item.userId === user.id);
      const unanswered = messages.filter(conversationNeedsReply).length;
      const last = reading ? reading.lastActivityAt : user.lastLearningAt;
      return <article key={user.id} className="admin-followup-person">
        <header><div><h3>{user.name}</h3><p>{user.email}</p><div className="admin-followup-badges"><span className="admin-status" data-status={user.status}>{STATUS_LABELS[user.status]}</span>{user.role === "manager" && <span className="admin-status">Gestor</span>}<span className="admin-followup-stage" data-stage={current}>{JOURNEY_LABELS[current]}</span>{user.testMode && <span className="admin-status">Conta em teste</span>}</div></div>
          <span className="admin-followup-date">{last ? <><strong>{reading?.lastActivity ?? "Progresso salvo"}</strong><br/><time dateTime={last}>{formatter.format(new Date(last))}</time><br/>{relative(last, asOf)}</> : "Sem atividade no First Day"}</span>
        </header>
        <dl className="admin-followup-progress">
          <div><dt>Maior progresso</dt><dd>{highestProgress(user)}%</dd><progress max={100} value={highestProgress(user)} aria-label={`Maior progresso de ${user.name}`}/><small>{reading?.maxCompletedFolios ?? user.studyCompleted} de {user.studyTotal} páginas concluídas</small></div>
          <div><dt>Situação da leitura</dt><dd>{reading?.finished ? "Concluída" : reading?.started ? "Em andamento" : "Ainda não iniciou"}</dd>{reading?.started && <small>{reading.currentFolio ? `Página atual ${reading.currentFolio} de ${user.studyTotal}` : "Na capa ou no prólogo"}</small>}{reading?.finishedAt && <small>Conclusão · <time dateTime={reading.finishedAt}>{formatter.format(new Date(reading.finishedAt))}</time></small>}</div>
          <div><dt>Tempo até concluir</dt><dd>{duration(reading?.elapsedSeconds)}</dd><small>Tempo ativo estimado · {duration(reading?.activeSeconds)}</small>{reading?.startedAt && <small>Início · <time dateTime={reading.startedAt}>{formatter.format(new Date(reading.startedAt))}</time></small>}</div>
          <div><dt>Aula ao vivo</dt><dd>{booking ? LIVE_CLASS_LABELS[booking.status] : "Sem agendamento"}</dd>{booking ? <><time dateTime={booking.start}>{liveClassDate(booking.start, booking.timezone)}</time><small>{booking.timezone}</small></> : <small>{user.canBookLiveClass ? "Elegível. Aguarda escolha." : "Benefício ainda indisponível."}</small>}</div>
        </dl>
        <footer><button type="button" className="admin-button" onClick={() => onManage(user.id)}>Ver conta<ArrowRight size={14} aria-hidden="true"/></button><button type="button" className="admin-button" onClick={() => onSchedule(user.id)}><CalendarDays size={15} aria-hidden="true"/>{booking?.status === "pending" ? "Conferir pedido" : "Ver agenda"}</button><button type="button" className="admin-button" onClick={() => onMessages(user.id)}><MessageSquare size={15} aria-hidden="true"/>Conversas ({messages.length}){unanswered > 0 && <span className="admin-inline-count">{unanswered} sem resposta</span>}</button></footer>
      </article>;
    })}
    {!visible.length && <div className="admin-empty"><GraduationCap size={26} aria-hidden="true"/><h3>{hasFilters ? "Nenhuma conta nesta seleção." : "Nenhum aluno cadastrado."}</h3></div>}
    {pageCount > 1 && <nav className="admin-pagination" aria-label="Páginas de alunos"><button type="button" className="admin-button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={16} aria-hidden="true"/>Anterior</button><span>{currentPage} de {pageCount}</span><button type="button" className="admin-button" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>Próxima<ChevronRight size={16} aria-hidden="true"/></button></nav>}
    <p className="admin-analysis-note">A estimativa de tempo ativo soma intervalos de até 90 segundos entre ações salvas. Leituras antigas podem ter progresso registrado sem histórico de tempo.</p>
  </section>;
}
