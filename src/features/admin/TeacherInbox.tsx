"use client";

import { useRef, useState, type FormEvent } from "react";
import { LoaderCircle, MessageSquare, Send } from "lucide-react";
import { BrowserText } from "@/components/i18n/BrowserText";
import { conversationNeedsReply, type TeacherConversation, type TeacherConversationPoll } from "@/contracts/workspace";
import { includeConversation, newestConversation, useConversationPolling, useConversationRead, useMessageIntent } from "@/features/dashboard/conversation-feed";
import "./teacher-inbox.css";

export type TeacherInboxFilter = "all" | "open" | "answered" | "closed" | "unread";
const statusLabel = { open: "Aguardando resposta", answered: "Respondida", closed: "Encerrada" };
const dateFormatter = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });
function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Data indisponível" : dateFormatter.format(date);
}

async function conversationPayload<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || "Não foi possível sincronizar a conversa.");
  return data;
}

export function TeacherInbox({ conversations, accountId, userId, initialFilter = "all", onUpdated }: {
  conversations: TeacherConversation[];
  accountId: string;
  userId?: string;
  initialFilter?: TeacherInboxFilter;
  onUpdated: () => Promise<void>;
}) {
  const [feed, setFeed] = useState<TeacherConversation[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState(initialFilter);
  const [body, setBody] = useState("");
  const [close, setClose] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [syncError, setSyncError] = useState("");
  const inFlight = useRef(false);
  const revision = useRef(0);
  const cursor = useRef("");
  const intent = useMessageIntent();
  const threads = feed ?? conversations;
  const selected = threads.find(item => item.id === selectedId);
  const visible = threads.filter(item => filter === "open" ? conversationNeedsReply(item)
    : filter === "unread" ? Boolean(item.unread) : filter === "all" || item.status === filter);
  const unread = threads.filter(item => item.unread).length;

  function receive(conversation: TeacherConversation) {
    revision.current++;
    setFeed(current => includeConversation(current ?? conversations, conversation));
  }

  async function refreshInbox() {
    const version = revision.current;
    try {
      const query = new URLSearchParams();
      if (userId) query.set("userId", userId);
      if (cursor.current) query.set("cursor", cursor.current);
      const response = await fetch(`/api/admin/conversations${query.size ? `?${query}` : ""}`, { cache: "no-store", credentials: "same-origin" });
      const result = await conversationPayload<TeacherConversationPoll>(response);
      if (result.accountId !== accountId) throw new Error("A conta conectada mudou. Atualize o painel.");
      if (version !== revision.current) return;
      cursor.current = result.cursor;
      const received = result.conversations;
      if (received) setFeed(current => {
        const prior = current ?? conversations;
        const byId = new Map(prior.map(item => [item.id, item]));
        const next = received.map(item => newestConversation(byId.get(item.id), item));
        return next.length === prior.length && next.every((item, index) => item === prior[index]) ? current : next;
      });
      setSyncError("");
    } catch (cause) {
      if (version === revision.current) setSyncError(cause instanceof Error ? cause.message : "Não foi possível atualizar as mensagens.");
    }
  }

  async function write(method: "POST" | "PATCH", id: string, data: Record<string, string>) {
    const response = await fetch(`/api/admin/conversations/${encodeURIComponent(id)}/messages`, {
      method, credentials: "same-origin", headers: { "Content-Type": "application/json", "X-Workspace-Uid": accountId },
      body: JSON.stringify(data),
    });
    const result = await conversationPayload<{ conversation: TeacherConversation }>(response);
    receive(result.conversation);
  }

  useConversationPolling(Boolean(accountId), refreshInbox);
  const messageList = useConversationRead(selected, "student", async (id, through, viewer) => {
    if (viewer === accountId) await write("PATCH", id, { through });
  }, accountId);

  async function send(event: FormEvent) {
    event.preventDefault();
    const text = body.trim();
    if (!selected || !text || inFlight.current || selected.messages.length >= 100) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const status = close ? "closed" : "answered";
      const requestId = intent.requestId([selected.id, text, status]);
      await write("POST", selected.id, { body: text, status, requestId });
      intent.clear();
      setBody("");
      setClose(false);
      setNotice("Resposta enviada ao painel do aluno.");
      void onUpdated().catch(() => {});
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível enviar a resposta.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return <section className="admin-inbox">
    <div className="admin-card admin-inbox-list">
      <header className="admin-card-heading"><div>
        <h2>Contato com o professor<span className="admin-inline-count"><BrowserText>{threads.length}</BrowserText></span></h2>
        <p>Perguntas e respostas dos alunos.</p>
      </div></header>
      <label className="admin-inbox-filter">
        <span className="admin-sr-only">Filtrar conversas</span>
        <select aria-label="Filtrar conversas" value={filter} onChange={event => setFilter(event.target.value as TeacherInboxFilter)}>
          <option value="all">Todas as conversas</option>
          <option value="unread">Não lidas{unread ? ` (${unread})` : ""}</option>
          <option value="open">Aguardando resposta</option>
          <option value="answered">Respondidas</option>
          <option value="closed">Encerradas</option>
        </select>
      </label>
      {syncError && <p className="admin-form-error admin-inbox-sync" role="status"><BrowserText>{syncError}</BrowserText></p>}
      {visible.length ? <ul>{visible.map(item => <li key={item.id}>
        <button type="button" disabled={busy} aria-pressed={selectedId === item.id} onClick={() => {
          if (selectedId === item.id) return;
          setSelectedId(item.id); setBody(""); setClose(false); setError(""); setNotice("");
        }}>
          <span className="admin-inbox-student"><BrowserText>{item.userName || item.userEmail}</BrowserText></span>
          <strong><BrowserText>{item.subject}</BrowserText></strong>
          {!!item.unread && <span className="admin-inbox-unread"><BrowserText>{item.unread === 1 ? "1 nova mensagem" : `${item.unread} novas mensagens`}</BrowserText></span>}
          <span><BrowserText>{statusLabel[item.status]}</BrowserText> · <BrowserText>{formatDate(item.updatedAt)}</BrowserText></span>
        </button>
      </li>)}</ul> : <div className="admin-empty"><MessageSquare size={25} aria-hidden="true" />
        <h3>Nenhuma conversa por aqui.</h3><p>As mensagens enviadas pelos alunos aparecerão nesta caixa.</p>
      </div>}
    </div>
    <div className="admin-card admin-inbox-thread">{selected ? <>
      <header className="admin-card-heading">
        <div><h2><BrowserText>{selected.subject}</BrowserText></h2><p><BrowserText>{selected.userName}</BrowserText> · <BrowserText>{selected.userEmail}</BrowserText></p></div>
        <span className="admin-status"><BrowserText>{statusLabel[selected.status]}</BrowserText></span>
      </header>
      <ol ref={messageList} className="admin-message-list" aria-label={`Mensagens: ${selected.subject}`} aria-live="polite" aria-relevant="additions">{selected.messages.map(message =>
        <li key={message.id} data-author={message.role}>
          <div><strong><BrowserText>{message.authorName || (message.role === "manager" ? "Professor" : "Aluno")}</BrowserText></strong>
            <time dateTime={message.at}><BrowserText>{formatDate(message.at)}</BrowserText></time></div>
          <p data-message-id={message.id}><BrowserText>{message.body}</BrowserText></p>
        </li>)}</ol>
      {selected.messages.length < 100 ? <form className="admin-reply-form" onSubmit={send}>
        <fieldset disabled={busy}>
          <label className="admin-reply-label">Sua resposta<textarea required maxLength={4000} rows={4} value={body}
            onChange={event => setBody(event.target.value)} placeholder="Escreva para o aluno…" /></label>
          <label className="admin-close-conversation"><input type="checkbox" checked={close} onChange={event => setClose(event.target.checked)}/>
            Encerrar conversa após responder
          </label>
          <button type="submit" className="admin-button admin-button-primary" disabled={!body.trim()}>
            {busy ? <LoaderCircle size={15} className="admin-spinner" aria-hidden="true" /> : <Send size={15} aria-hidden="true" />}
            <BrowserText>{busy ? "Enviando…" : "Enviar resposta"}</BrowserText>
          </button>
        </fieldset>
      </form> : <p>Esta conversa atingiu o limite de mensagens.</p>}
      {error && <p className="admin-form-error" role="alert"><BrowserText>{error}</BrowserText></p>}
      {notice && <p className="admin-dialog-note" role="status"><BrowserText>{notice}</BrowserText></p>}
    </> : <div className="admin-inbox-placeholder">
      <MessageSquare size={30} aria-hidden="true" /><h2>Selecione uma conversa</h2><p>Veja o histórico e responda ao aluno.</p>
    </div>}</div>
  </section>;
}
