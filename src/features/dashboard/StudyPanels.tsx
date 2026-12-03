"use client";

import { useEffect, useRef, type MouseEvent } from "react";
import { ArrowLeft, X } from "lucide-react";
import type { StudentWorkspace } from "@/contracts/workspace";
import { StudentLiveClass } from "@/features/live-class/StudentLiveClass";
import { TeacherContact } from "./TeacherContact";
import "./study-space.css";

type StudyLinkEvent = MouseEvent<HTMLAnchorElement>;
type PanelProps = {
  workspace?: StudentWorkspace | null;
  disabled: boolean;
  error?: string | null;
  onRetry: () => void;
};

function WorkspaceMessage({ error, onRetry }: Pick<PanelProps, "error" | "onRetry">) {
  return <div className="study-workspace-message"><p role={error ? "alert" : "status"}>{error || "Carregando os dados da sua conta…"}</p>
    {error && <button type="button" onClick={onRetry}>Tentar novamente</button>}</div>;
}

function AgendaLoading({ error, onRetry, onClose }: Pick<PanelProps, "error" | "onRetry"> & { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="live-class-dialog study-agenda" aria-labelledby="study-agenda-heading" onClose={onClose}>
    <header><h2 id="study-agenda-heading">Minha aula ao vivo</h2><button type="button" className="dashboard-icon-button" aria-label="Fechar agenda" onClick={() => dialog.current?.close()}><X size={18}/></button></header>
    <WorkspaceMessage error={error} onRetry={onRetry}/>
  </dialog>;
}

export function StudyAgenda({ workspace, disabled, error, onRetry, onClose }: PanelProps & { onClose: () => void }) {
  return workspace ? <StudentLiveClass key={workspace.account.id} workspace={workspace} disabled={disabled} onCloseDashboard={onClose}/>
    : <AgendaLoading error={error} onRetry={onRetry} onClose={onClose}/>;
}

export function StudyConversations({ workspace, disabled, error, onRetry, initialThreadId, onBack }: PanelProps & {
  initialThreadId?: string | null;
  onBack: (event: StudyLinkEvent) => void;
}) {
  const conversation = useRef<HTMLElement>(null);
  useEffect(() => {
    conversation.current?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
  }, []);
  return <section ref={conversation} className="study-conversations">
    <a href="#jornada" className="study-return" onClick={onBack}><ArrowLeft size={16} aria-hidden="true"/>Voltar à biblioteca</a>
    {workspace ? <TeacherContact key={workspace.account.id} accountId={workspace.account.id} conversations={workspace.conversations} disabled={disabled} initialThreadId={initialThreadId} dashboardView/>
      : <><h2 tabIndex={-1}>Falar com o professor</h2><WorkspaceMessage error={error} onRetry={onRetry}/></>}
  </section>;
}
