"use client";

import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { pages } from "./content";
import { firstDayStudy } from "./first-day-account";
import type { FirstDayAccountStore } from "./first-day-account-store";
import { decodeFirstDayProgress, type FirstDayProgress } from "./first-day-progress";

type ConflictProps = {
  store: FirstDayAccountStore;
  onOpen: () => void;
  onResolved: () => void;
};

export function FirstDayReadingConflict(props: ConflictProps) {
  const { store } = props;
  const conflict = useSyncExternalStore(store.subscribe, store.getConflict, () => null);
  return conflict && <ReadingConflictDialog {...props} conflict={conflict} />;
}

function describeReading(progress: FirstDayProgress) {
  const { completed, total } = firstDayStudy(progress);
  const scene = progress.lessonFinished ? "Fim da lição" : pages[progress.position - 1]?.title ?? "Capa";
  return `${scene} (${completed} de ${total} etapas concluídas)`;
}

function ReadingConflictDialog({ conflict, store, onOpen, onResolved }: ConflictProps & {
  conflict: NonNullable<ReturnType<FirstDayAccountStore["getConflict"]>>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pauseReading = useEffectEvent(onOpen);

  useEffect(() => {
    pauseReading();
    if (!dialog.current?.open) dialog.current?.showModal();
    title.current?.focus();
  }, []);

  async function choose(choice: "account" | "local") {
    setBusy(true);
    setError("");
    try { await store.resolveConflict(choice); onResolved(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Não foi possível salvar. Seu percurso nesta aba continua guardado."); }
    finally { setBusy(false); }
  }

  return <dialog ref={dialog} className="learning-conflict" aria-labelledby="fd-reading-conflict-title" onCancel={event => event.preventDefault()}>
    <h2 id="fd-reading-conflict-title" ref={title} tabIndex={-1}>A leitura mudou em outra aba</h2>
    <p>Seu percurso nesta aba continua guardado. Escolha qual versão quer usar no First Day.</p>
    <p>Nesta aba: {describeReading(conflict.local)}.<br />
      Na conta: {describeReading(decodeFirstDayProgress(conflict.remote.snapshot))}.</p>
    <p>Salvar o percurso desta aba substitui a versão que está na conta.</p>
    {error && <p role="alert">{error}</p>}
    {busy && <p role="status">Conferindo sua escolha…</p>}
    <div className="learning-conflict-actions">
      <button type="button" disabled={busy} onClick={() => void choose("account")}>Usar a versão da conta</button>
      <button type="button" disabled={busy} onClick={() => void choose("local")}>Salvar a versão desta aba</button>
    </div>
  </dialog>;
}
