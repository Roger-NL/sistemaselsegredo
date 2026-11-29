"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { useLessonDrag } from "../first-encounters/LessonDrag";

type Hint = {
  piece?: string;
  needsUndo?: boolean;
};

export function ChallengeHint({ piece, needsUndo }: Hint) {
  const [announcement, setAnnouncement] = useState("");
  const dismiss = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => { dismiss.current?.(); }, [piece, needsUndo]);

  function showHint(event: MouseEvent<HTMLButtonElement>) {
    dismiss.current?.();
    if (needsUndo) {
      setAnnouncement("Desfaça o último para seguir a dica.");
      return;
    }
    const target = event.currentTarget.closest(".fd1-story")?.querySelector<HTMLButtonElement>(
      `[data-lesson-drag-source="${piece}"], [data-fd-hint-choice="${piece}"]`,
    );
    if (!target || target.disabled) return;
    const tray = target.closest(".fd1-words");
    if (tray && tray.scrollHeight > tray.clientHeight) {
      const bounds = tray.getBoundingClientRect();
      const tile = target.getBoundingClientRect();
      if (tile.bottom > bounds.bottom) tray.scrollTop += tile.bottom - bounds.bottom;
      else if (tile.top < bounds.top) tray.scrollTop -= bounds.top - tile.top;
    }
    setAnnouncement(`Dica: ${target.getAttribute("aria-label") ?? target.textContent}`);
    target.dataset.fdHinted = "";
    const pulse = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? undefined
      : target.animate?.([{ opacity: 1 }, { opacity: .68 }, { opacity: 1 }, { opacity: .68 }, { opacity: 1 }],
        { duration: 280, easing: "ease-out" });
    const timer = window.setTimeout(() => { delete target.dataset.fdHinted; }, 1400);
    dismiss.current = () => {
      window.clearTimeout(timer);
      pulse?.cancel();
      delete target.dataset.fdHinted;
    };
  }

  return <>
    <button type="button" className="fd-challenge-hint" onClick={showHint} disabled={!piece && !needsUndo}>Dica</button>
    <span className={needsUndo && announcement.startsWith("Desfaça") ? "fd-hint-correction" : "sr-only"} role="status">
      {announcement}
    </span>
  </>;
}

export function ChallengeControls({ hint, ready, canEdit = false, onUndo, onClear, onCheck, className }: {
  hint: Hint;
  ready: boolean;
  canEdit?: boolean;
  onUndo?: () => void;
  onClear?: () => void;
  onCheck: () => void;
  className?: string;
}) {
  const { cancel } = useLessonDrag();
  return <div className={className ? `fd1-check-actions ${className}` : "fd1-check-actions"}>
    {onUndo && <button type="button" disabled={!canEdit} onClick={() => { cancel(); onUndo(); }}>Desfazer o último</button>}
    {onClear && <button type="button" disabled={!canEdit} onClick={() => { cancel(); onClear(); }}>Limpar tudo</button>}
    <ChallengeHint {...hint}/>
    <button type="button" disabled={!ready} onClick={() => { cancel(); onCheck(); }}>Conferir</button>
  </div>;
}
