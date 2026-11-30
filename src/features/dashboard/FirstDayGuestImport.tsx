"use client";

import { useState } from "react";
import type { FirstDayAccountReading } from "@/features/first-day/first-day-account";
import { importGuestFirstDay } from "@/features/first-day/first-day-account-store";
import { useFirstDayReading } from "./use-first-day-reading";
import "./guest-progress.css";

export function FirstDayGuestImport({ account, email }: { account: FirstDayAccountReading; email: string }) {
  const guest = useFirstDayReading();
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const canImport = account.revision === 0 && account.snapshot === null;
  const hasGuestReading = guest.progress.position > 0 || guest.progress.tutorialSeen || guest.progress.demoCompleted;
  if (!hasGuestReading || !canImport) return notice ? <p role="status">{notice}</p> : null;

  async function save() {
    if (saving) return;
    setSaving(true);
    setNotice("");
    try {
      const saved = await importGuestFirstDay(account);
      setNotice(saved ? "Sua leitura de First Day foi salva na conta." : "O progresso da conta ou deste navegador mudou. Atualize o painel.");
      guest.refresh();
      setConfirming(false);
    } catch {
      setNotice("Não foi possível confirmar o salvamento. A leitura de visitante continua neste navegador.");
    } finally {
      setSaving(false);
    }
  }

  return <aside className="guest-progress-import" aria-label="Salvar leitura de visitante">
    <div>
      <strong>Leitura de visitante</strong>
      <p>{confirming ? `Salvar o avanço de First Day deste navegador na conta ${email}?`
        : "Você tem uma leitura de First Day iniciada como visitante neste navegador."}</p>
      {notice && <p role="status">{notice}</p>}
    </div>
    <div>
      <button type="button" disabled={saving} onClick={() => confirming ? void save() : setConfirming(true)}>
        {saving ? "Salvando…" : confirming ? "Confirmar e salvar" : "Salvar leitura na conta"}
      </button>
      {confirming && <button type="button" disabled={saving} onClick={() => setConfirming(false)}>Cancelar</button>}
    </div>
  </aside>;
}
