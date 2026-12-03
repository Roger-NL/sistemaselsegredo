"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState, type FormEvent, type MouseEvent } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { Bell, BookOpen, LoaderCircle, LogOut, RefreshCw, Settings2, UserRound, X } from "lucide-react";
import { BrowserText } from "@/components/i18n/BrowserText";
import type { DashboardAccount } from "@/contracts/dashboard";
import type { TeacherConversation } from "@/contracts/workspace";
import { pages } from "@/features/first-day/content";
import { firstDayStudy, type FirstDayAccountReading } from "@/features/first-day/first-day-account";
import { flushFirstDayReading } from "@/features/first-day/first-day-account-store";
import { firstDayFolio } from "@/features/first-day/first-day-route";
import { useLessonSounds } from "@/features/first-encounters/useLessonSounds";
import { StoryArc } from "./StoryArc";
import { StudySpace } from "./StudySpace";
import { dashboardSections, isDashboardSection, type DashboardSection } from "./dashboard-navigation";
import { useFirstDayReading } from "./use-first-day-reading";
import { CatalogHeader } from "./CatalogHeader";
import { FirstDayGuestImport } from "./FirstDayGuestImport";
import { formatStudentDate } from "./TeacherContact";
import { useStudentWorkspace } from "./use-student-workspace";
import { studentWorkspace } from "./workspace-store";
import "./dashboard.css";
import "./comic-dashboard.css";
import "./dashboard-arc.css";

const StudyAgenda = dynamic(() => import("./StudyPanels").then(module => module.StudyAgenda));
const StudyConversations = dynamic(() => import("./StudyPanels").then(module => module.StudyConversations));

export function Dashboard({ account, accountReading }: { account: DashboardAccount; accountReading: FirstDayAccountReading }) {
  const reading = useFirstDayReading(accountReading);
  const workspaceState = useStudentWorkspace();
  const workspace = workspaceState.workspace;
  const accountUid = accountReading.uid;
  const connectedAccount = workspace?.account.id === accountUid ? workspace.account : undefined;
  const router = useRouter();
  const [name, setName] = useState(account.name);
  const [draftName, setDraftName] = useState(name);
  const [profileBusy, setProfileBusy] = useState<"save" | "logout" | null>(null);
  const [profileError, setProfileError] = useState("");
  const [profileNotice, setProfileNotice] = useState("");
  const [section, setSection] = useState<DashboardSection>("jornada");
  const [notice, setNotice] = useState("");
  const [refreshNotice, setRefreshNotice] = useState("");
  const settings = useRef<HTMLDialogElement>(null);
  const accountDialog = useRef<HTMLDialogElement>(null);
  const profileOwner = useRef<{ uid: string } | null>(null);
  const activePanel = useRef<HTMLDivElement>(null);
  const [threadId, setThreadId] = useState<string | null>(null);
  const sounds = useLessonSounds();
  const scene = pages[reading.progress.position - 1];
  const folio = firstDayFolio(reading.progress.position, scene && reading.progress.counts[scene.id]);
  const study = firstDayStudy(reading.progress);
  const currentBooking = workspace?.liveClass?.userId === workspace?.account.id ? workspace?.liveClass : null;
  const latestConversation = workspace?.conversations.reduce<TeacherConversation | undefined>(
    (latest, conversation) => {
      if (!latest) return conversation;
      if (Boolean(conversation.unread) !== Boolean(latest.unread)) return conversation.unread ? conversation : latest;
      return conversation.updatedAt > latest.updatedAt ? conversation : latest;
    }, undefined,
  );
  const openAccountFromLink = useEffectEvent(openAccount);

  useEffect(() => {
    let mounted = true;
    const readHash = () => {
      const hash = window.location.hash.slice(1);
      setSection(isDashboardSection(hash) ? hash : "jornada");
      const thread = window.history.state?.basedspeakConversation;
      setThreadId(hash === "contato" && typeof thread === "string" ? thread : null);
    };
    queueMicrotask(() => {
      if (!mounted) return;
      readHash();
      const panel = new URL(window.location.href).searchParams.get("painel");
      if (panel === "conta") openAccountFromLink();
      if (panel === "configuracoes") settings.current?.showModal();
    });
    window.addEventListener("hashchange", readHash);
    return () => {
      mounted = false;
      window.removeEventListener("hashchange", readHash);
    };
  }, []);

  const workspaceUid = workspace?.account.id;
  const invalidateAccount = useCallback(() => {
    profileOwner.current = null;
    accountDialog.current?.close();
    router.refresh();
  }, [router]);

  useEffect(() => {
    const owner = profileOwner.current;
    if (!owner) return;
    if (owner.uid !== accountUid || workspaceState.status === "unauthenticated" || (workspaceUid && workspaceUid !== owner.uid)) invalidateAccount();
  }, [accountUid, invalidateAccount, workspaceState.status, workspaceUid]);

  useEffect(() => {
    if (section === "avanco" || section === "atividades") {
      activePanel.current?.querySelector<HTMLElement>("h2[tabindex]")?.focus({ preventScroll: true });
    }
  }, [section]);

  function chooseSection(event: MouseEvent<HTMLAnchorElement>, next: DashboardSection) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (section !== next) {
      const conversation = next === "contato" ? event.currentTarget.dataset.conversationId ?? null : null;
      sounds.play("tap");
      setThreadId(conversation);
      setSection(next);
      window.history.pushState({
        basedspeakAgenda: next === "aula-ao-vivo",
        basedspeakConversation: conversation,
      }, "", `#${next}`);
    }
  }

  function closeAgenda() {
    if (window.history.state?.basedspeakAgenda === true) {
      window.history.back();
    } else {
      window.history.replaceState(null, "", "#jornada");
      setSection("jornada");
    }
  }

  function openSettings() {
    setNotice("");
    settings.current?.showModal();
  }

  function openAccount() {
    const dialog = accountDialog.current;
    if (!dialog || dialog.open) return;
    const current = studentWorkspace.getSnapshot();
    if (current.status === "unauthenticated" || (current.workspace && current.workspace.account.id !== accountUid)) {
      router.refresh();
      return;
    }
    profileOwner.current = { uid: accountUid };
    setProfileError("");
    setProfileNotice("");
    setDraftName(current.workspace?.account.name ?? name);
    dialog.showModal();
  }

  function clearAccountDraft() {
    if (accountDialog.current?.open) return;
    profileOwner.current = null;
    setDraftName("");
    setProfileError("");
    setProfileNotice("");
  }

  async function refreshDashboard() {
    reading.refresh();
    await workspaceState.refresh();
    setRefreshNotice("Painel atualizado.");
  }

  async function resetReading() {
    if (!window.confirm("Recomeçar First Day e apagar o avanço desta leitura na sua conta?")) return;
    reading.clear();
    try {
      await flushFirstDayReading(accountReading.uid);
      setNotice("Leitura reiniciada na sua conta.");
      sounds.play("advance");
    } catch {
      setNotice("Não foi possível confirmar a alteração na conta. Atualize o painel para tentar novamente.");
    }
  }

  async function saveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const owner = profileOwner.current;
    if (profileBusy || !owner) return;
    const current = studentWorkspace.getSnapshot();
    if (current.status !== "ready" || current.workspace?.account.id !== owner.uid) return;
    const isCurrentOwner = () => profileOwner.current === owner && studentWorkspace.getSnapshot().workspace?.account.id === owner.uid;
    setProfileBusy("save");
    setProfileError("");
    setProfileNotice("");
    try {
      const response = await fetch("/api/account/profile", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-Workspace-Uid": owner.uid },
        body: JSON.stringify({ name: draftName.trim() }),
      });
      const result = await response.json().catch(() => null) as { error?: unknown; name?: unknown } | null;
      if (!isCurrentOwner()) return;
      if (response.status === 401 || response.status === 409) {
        invalidateAccount();
        return;
      }
      if (!response.ok) throw new Error(typeof result?.error === "string" ? result.error : "Não foi possível salvar seu nome. Tente novamente.");
      if (typeof result?.name !== "string") throw new Error("Não foi possível confirmar seu nome. Tente novamente.");
      setName(result.name);
      setDraftName(result.name);
      setProfileNotice("Nome atualizado.");
      await workspaceState.refresh();
    } catch (cause) {
      if (isCurrentOwner()) setProfileError(cause instanceof Error ? cause.message : "Não foi possível conectar. Tente novamente.");
    } finally {
      setProfileBusy(null);
    }
  }

  async function signOut() {
    if (profileBusy) return;
    setProfileBusy("logout");
    setProfileError("");
    setProfileNotice("");
    try {
      await Promise.allSettled([studentWorkspace.flush(), flushFirstDayReading(accountUid)]);
      const response = await fetch("/api/auth/session", { method: "DELETE", credentials: "same-origin" });
      if (!response.ok) throw new Error("Não foi possível sair. Tente novamente.");
      studentWorkspace.reset();
      try { const { logout } = await import("@/client/auth/service"); await logout(); } catch { /* The server session has already ended. */ }
      accountDialog.current?.close();
      router.replace("/dashboard");
      router.refresh();
    } catch (cause) {
      setProfileError(cause instanceof Error ? cause.message : "Não foi possível sair. Tente novamente.");
      setProfileBusy(null);
    }
  }

  const libraryOpen = section === "jornada" || section === "aula-ao-vivo";
  const sectionLinks = dashboardSections.map(item => <a key={item.id} href={`#${item.id}`}
    aria-current={section === item.id ? "page" : undefined} onClick={event => chooseSection(event, item.id)}>{item.label}</a>);
  const panelProps = { workspace, disabled: workspaceState.status !== "ready", error: workspaceState.error, onRetry: refreshDashboard };

  return <div className="dashboard dashboard-catalog dashboard-catalog-account dashboard-arc" data-dashboard-section={section}>
    <a className="catalog-skip" href="#meu-painel">Pular para o conteúdo</a>
    <CatalogHeader home="/dashboard" desktopLinks={sectionLinks.slice(0, 3)}>
      {sectionLinks}
      <div className="app-menu-divider"/>
      <button type="button" className="app-menu-action" disabled={workspaceState.status === "loading"} onClick={() => void refreshDashboard()}><RefreshCw size={17} aria-hidden="true"/>Atualizar painel</button>
      <button type="button" className="app-menu-action" onClick={openSettings}><Settings2 size={17} aria-hidden="true"/>Configurações</button>
      <button type="button" className="app-menu-action" onClick={openAccount}><UserRound size={17} aria-hidden="true"/>Minha conta</button>
    </CatalogHeader>

    <main id="meu-painel" className="arc-main" aria-busy={workspaceState.status === "loading"}>
      {!libraryOpen && <h1 className="dashboard-sr-only">Meu painel</h1>}
      {workspaceState.error && <div className="student-status" role="alert"><span>{workspaceState.error}</span><button type="button" onClick={() => void refreshDashboard()}>Tentar novamente</button></div>}
      {(workspaceState.saving || workspaceState.notice) && <p className="student-status" role="status">{workspaceState.saving ? "Salvando seu avanço…" : workspaceState.notice}</p>}

      <div ref={activePanel} className={libraryOpen ? "arc-library" : undefined} id={section === "contato" || section === "aula-ao-vivo" ? `panel-${section}` : section}>
        {libraryOpen ? <>
          <StoryArc progress={reading.progress} primary/>
          <StudySpace study={study} booking={currentBooking} conversation={latestConversation} onNavigate={chooseSection}/>
          {section === "aula-ao-vivo" && <StudyAgenda {...panelProps} onClose={closeAgenda}/>}
        </> : section === "avanco" ? <section className="catalog-account-pane" aria-labelledby="catalog-progress-title">
          <div className="student-section-heading"><h2 id="catalog-progress-title" tabIndex={-1}>Meu avanço</h2></div>
          <article className="student-progress-card">
            <span lang="en">First Day</span>
            <p>{study.finished ? "Demo completa" : scene ? `Página ${folio} de ${study.total} · ${scene.title}` : "Você ainda não começou a ler."}</p>
            <progress value={study.completed} max={study.total} aria-label="Páginas concluídas de First Day"/>
            <p>{study.completed} de {study.total} páginas concluídas.</p>
          </article>
        </section> : section === "atividades" ? <section className="catalog-account-pane" aria-labelledby="catalog-activities-title">
          <div className="student-section-heading"><h2 id="catalog-activities-title" tabIndex={-1}>Minhas atividades</h2></div>
          {workspace?.activities.length ? <ol className="student-activities">{workspace.activities.map(activity => <li key={activity.id}><span className="student-activity-icon"><BookOpen size={17} aria-hidden="true"/></span><div><strong><BrowserText>{activity.title}</BrowserText></strong><time dateTime={activity.at}>{formatStudentDate(activity.at)}</time></div></li>)}</ol>
            : <div className="student-empty"><BookOpen size={24} aria-hidden="true"/><p>Ainda não há atividades registradas.</p></div>}
        </section> : <StudyConversations {...panelProps} initialThreadId={threadId} onBack={event => chooseSection(event, "jornada")}/>}
      </div>
      <p className="dashboard-sr-only" role="status">{refreshNotice}</p>
    </main>
    <dialog ref={settings} className="dashboard-dialog" aria-labelledby="lesson-dashboard-settings-title">
      <div className="dashboard-dialog-heading"><h2 id="lesson-dashboard-settings-title">Configurações</h2><button type="button" className="dashboard-icon-button" aria-label="Fechar configurações" onClick={() => settings.current?.close()}><X size={19} aria-hidden="true"/></button></div>
      <label className="dashboard-toggle"><span><Bell size={16} aria-hidden="true"/> Sons de confirmação do painel</span><input type="checkbox" checked={!sounds.muted} onChange={() => { const wasMuted = sounds.muted; sounds.toggleMuted(); if (wasMuted) sounds.play("tap"); }}/></label>
      <button type="button" className="dashboard-primary" disabled={!scene && !study.completed && !reading.progress.tutorialSeen} onClick={() => void resetReading()}>Recomeçar leitura</button>
      <p className="dashboard-dialog-note">Reinicia o First Day nesta conta em todos os dispositivos.</p>
      {notice && <p className="dashboard-dialog-note" role="status">{notice}</p>}
    </dialog>
    <dialog ref={accountDialog} className="dashboard-dialog" aria-labelledby="lesson-account-title" aria-busy={Boolean(profileBusy)} onClose={clearAccountDraft} onCancel={event => { if (profileBusy) event.preventDefault(); }}>
      <div className="dashboard-dialog-heading"><h2 id="lesson-account-title">Minha conta</h2><button type="button" className="dashboard-icon-button" disabled={Boolean(profileBusy)} aria-label="Fechar conta" onClick={() => accountDialog.current?.close()}><X size={19} aria-hidden="true"/></button></div>
      <form onSubmit={saveName}><fieldset disabled={Boolean(profileBusy) || !connectedAccount || workspaceState.status !== "ready"}>
        <legend className="dashboard-sr-only">Dados da conta</legend>
        <label className="dashboard-field">Como quer ser chamado?<input name="name" autoComplete="given-name" value={draftName} onChange={event => setDraftName(event.target.value)} maxLength={120} required/></label>
        <label className="dashboard-field">E-mail<input type="email" value={connectedAccount?.email ?? account.email} readOnly/></label>
        <button type="submit" className="dashboard-primary">{profileBusy === "save" ? <><LoaderCircle size={16} aria-hidden="true"/>Salvando…</> : "Salvar nome"}</button>
      </fieldset></form>
      {workspace?.account.id === accountReading.uid && workspaceState.status === "ready" &&
        (workspace.account.status === "active" || workspace.account.status === "pending") &&
        <FirstDayGuestImport account={accountReading} email={account.email || account.name}/>}
      <button type="button" className="dashboard-signout" disabled={Boolean(profileBusy)} onClick={() => void signOut()}><LogOut size={16} aria-hidden="true"/>{profileBusy === "logout" ? "Saindo…" : "Sair da conta"}</button>
      <p className="dashboard-dialog-note">Se houver um rascunho do First Day neste navegador, você poderá retomá-lo ao entrar nesta conta novamente.</p>
      {profileError && <p className="dashboard-form-error" role="alert">{profileError}</p>}
      {profileNotice && <p className="dashboard-dialog-note" role="status">{profileNotice}</p>}
    </dialog>
  </div>;
}
