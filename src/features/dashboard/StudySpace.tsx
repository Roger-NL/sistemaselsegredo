"use client";

import type { MouseEvent } from "react";
import { ArrowRight, CalendarDays, ChevronRight, MessageCircleMore } from "lucide-react";
import { LIVE_CLASS_LABELS, liveClassDate, type LiveClassBooking } from "@/contracts/live-class";
import type { TeacherConversation } from "@/contracts/workspace";
import "./study-space.css";

type Destination = "aula-ao-vivo" | "contato";
type StudyLinkEvent = MouseEvent<HTMLAnchorElement>;
export function StudySpace({ booking, conversation, study, onNavigate }: {
  booking?: LiveClassBooking | null;
  study?: { completed: number; total: number; finished: boolean };
  conversation?: TeacherConversation;
  onNavigate?: (event: StudyLinkEvent, section: Destination) => void;
}) {
  const hasReply = conversation?.messages.at(-1)?.role === "manager";
  const awaitingReply = conversation?.status === "open" && !hasReply;
  const studySummary = study && !study.finished
    ? `First Day · ${study.completed} de ${study.total} páginas concluídas.`
    : "Escolha um horário para sua aula gratuita de uma hora.";
  const links = [
    { id: "aula-ao-vivo", title: "Aula ao vivo", description: booking ? liveClassDate(booking.start, booking.timezone) : studySummary,
      status: booking ? LIVE_CLASS_LABELS[booking.status] : "", action: booking && booking.status !== "cancelled" ? "Ver minha aula" : "Agendar minha aula", icon: CalendarDays },
    { id: "contato", title: "Conversas",
      description: awaitingReply ? "Mensagem enviada. Aguardando resposta do professor." : "Envie uma dúvida e acompanhe as respostas do professor.",
      status: hasReply ? conversation?.unread ? "Nova resposta do professor" : "Professor respondeu" : awaitingReply ? "Aguardando resposta" : "",
      action: hasReply ? "Ler resposta" : "Falar com o professor", icon: MessageCircleMore },
  ] as const;
  return <section className="study-space" aria-labelledby="study-space-title">
    <h2 id="study-space-title">Meu espaço de estudo</h2>
    <div className="study-space-links">{links.map(({ id, title, description, status, action, icon: Icon }) =>
      <a key={id} className="study-space-link" href={onNavigate ? `#${id}` : `/comecar?modo=entrar&retorno=${id}`}
        data-conversation-id={id === "contato" ? conversation?.id : undefined} onClick={event => onNavigate?.(event, id)}>
        <span className="study-space-icon"><Icon size={20} strokeWidth={1.7} aria-hidden="true"/></span>
        <div className="study-space-copy"><h3>{title}</h3>{status && <span className="study-space-status">{status}</span>}<p>{description}</p></div>
        <span className="study-space-action">{action}<ArrowRight size={14} aria-hidden="true"/></span>
        <ChevronRight className="study-space-chevron" size={14} aria-hidden="true"/>
      </a>)}</div>
  </section>;
}
