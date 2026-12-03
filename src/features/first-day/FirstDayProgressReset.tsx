"use client";

import { useState, type RefObject } from "react";
import { LessonButton } from "../first-encounters/LessonButton";
import { pages } from "./content";
import type { FirstDayResetTarget } from "./first-day-progress";
import "./first-day-progress-reset.css";

const parts = [...new Map(pages.map(({ part, partTitle }) => [part, partTitle]))];

export function FirstDayProgressReset({ dialogRef, onReset, onReplayTutorial }: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  onReset: (target: FirstDayResetTarget) => void | Promise<void>;
  onReplayTutorial: () => void;
}) {
  const [target, setTarget] = useState<FirstDayResetTarget | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dismiss = () => dialogRef.current?.close();

  return <dialog ref={dialogRef} id="fd-progress-reset" className="fd-reset-dialog"
    aria-labelledby="fd-reset-title" aria-describedby="fd-reset-help"
    onCancel={event => { if (busy) event.preventDefault(); }}
    onClose={() => { setTarget(null); setError(""); }}>
    <h2 id="fd-reset-title">Reiniciar progresso</h2>
    <p id="fd-reset-help">Apague as respostas salvas para refazer uma parte ou a história inteira.</p>
    <form onSubmit={event => {
      event.preventDefault();
      if (target === null || busy) return;
      setError("");
      const request = onReset(target);
      if (!request) { dismiss(); return; }
      setBusy(true);
      void request.then(dismiss, failure => {
        setError(failure instanceof Error ? failure.message : "Não foi possível reiniciar o progresso. Tente novamente.");
      }).finally(() => setBusy(false));
    }}>
      <fieldset className="fd-reset-options" disabled={busy}>
        <legend className="sr-only">Progresso para reiniciar</legend>
        {parts.map(([part, partTitle]) => <label key={part} className="fd-reset-option">
          <input type="radio" name="fd-reset-target" checked={target === part} onChange={() => setTarget(part)} />
          <span><strong>Parte {part}</strong><small>{partTitle}</small></span>
        </label>)}
        <label className="fd-reset-option fd-reset-option-all">
          <input type="radio" name="fd-reset-target" checked={target === "all"} onChange={() => setTarget("all")} />
          <span><strong>Todas as partes</strong><small>Inclui o mini tutorial</small></span>
        </label>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <div className="fd-reset-actions">
        <button type="button" className="lo-secondary" onClick={dismiss} disabled={busy}>Cancelar</button>
        <LessonButton type="submit" disabled={target === null || busy}>{busy ? "Reiniciando…" : "Reiniciar"}</LessonButton>
      </div>
    </form>
    <button type="button" className="fd-reset-tutorial" disabled={busy} onClick={() => {
      dismiss();
      onReplayTutorial();
    }}>Rever mini tutorial</button>
  </dialog>;
}
