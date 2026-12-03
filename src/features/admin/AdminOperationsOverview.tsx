import { ArrowRight, CalendarDays, CalendarCheck, Clock3, MessageSquare, UserCheck, Users } from "lucide-react";
import type { AdminState } from "@/contracts/management";
import { conversationNeedsReply } from "@/contracts/workspace";
import { canRequestLiveClass, liveClassDate } from "@/contracts/live-class";

export function AdminOperationsOverview({ state, onConversations, onRequests, onUnbooked, onApprovals, onUsers, onSchedule }: {
  state: AdminState;
  onConversations: () => void; onRequests: () => void; onUnbooked: () => void;
  onApprovals: () => void; onUsers: () => void; onSchedule: (uid?: string) => void;
}) {
  const { users, conversations, updatedAt } = state;
  const students = users.filter(user => user.role === "student");
  const pending = users.filter(user => user.status === "pending").length;
  const requests = students.filter(user => user.liveClass?.status === "pending").length;
  const conversationsToAnswer = conversations.filter(conversationNeedsReply).length;
  const ready = students.filter(user => canRequestLiveClass(user.canBookLiveClass, user.liveClass?.status)).length;
  const confirmed = students.flatMap(user => user.liveClass?.status === "confirmed" && user.liveClass.start >= updatedAt ? [user.liveClass] : [])
    .sort((a, b) => a.start.localeCompare(b.start));
  const next = confirmed[0];
  const actions = [
    { label: "Conversas sem resposta", value: conversationsToAnswer, Icon: MessageSquare, onClick: onConversations },
    { label: "Pedidos de aula", value: requests, Icon: Clock3, onClick: onRequests },
    { label: "Podem agendar", value: ready, Icon: CalendarDays, onClick: onUnbooked },
    { label: "Cadastros para revisar", value: pending, Icon: UserCheck, onClick: onApprovals },
  ];
  return <section className="admin-operations-grid" aria-label="Prioridades da gestão">
    <div className="admin-queue admin-card">
      <div className="admin-queue-heading"><h2>Fila de atendimento</h2><button type="button" className="admin-text-button" onClick={onUsers}><Users size={16} aria-hidden="true"/>{users.length} {users.length === 1 ? "conta" : "contas"}<ArrowRight size={14} aria-hidden="true"/></button></div>
      <div className="admin-queue-actions">{actions.map(({ label, value, Icon, onClick }) =>
        <button type="button" key={label} onClick={onClick}><Icon size={19} aria-hidden="true"/><span>{label}</span><strong>{value}</strong><ArrowRight size={16} aria-hidden="true"/></button>)}</div>
    </div>
    <div className="admin-next-lesson">
      <div className="admin-next-lesson-heading"><CalendarCheck size={24} aria-hidden="true"/><h2>Próxima aula</h2></div>
      {next ? <div><strong>{next.studentName}</strong><time dateTime={next.start}>{liveClassDate(next.start, next.timezone)}</time><span>{next.timezone}</span></div> : <p>Nenhuma aula futura confirmada.</p>}
      <button type="button" className="admin-next-lesson-link" onClick={() => onSchedule(next?.userId)}>Abrir agenda<ArrowRight size={16} aria-hidden="true"/></button>
    </div>
  </section>;
}
