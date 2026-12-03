"use client";

import { useEffect, useMemo } from "react";
import type { FirstDayAccountReading } from "./first-day-account";
import { createFirstDayProgressStore, decodeFirstDayProgress, encodeFirstDayProgress, firstDayGuestStorageKey, recordFirstDayPageTurn, resetFirstDayProgress, type FirstDayProgress, type FirstDayResetTarget } from "./first-day-progress";

type ReadingDraft = { revision: number; snapshot: string; importGuest?: true; conflict?: true };
type ReadingConflict = { local: FirstDayProgress; remote: FirstDayAccountReading };

function createAccountStore(initial: FirstDayAccountReading) {
  const key = `basedspeak:first-day:account:${initial.uid}`;
  const endpoint = "/api/student/first-day";
  const listeners = new Set<() => void>();
  const initialProgress = decodeFirstDayProgress(initial.snapshot);
  let revision = initial.revision;
  let resetRevision = initial.resetRevision ?? 0;
  let acknowledged = initial.snapshot;
  let current = initialProgress;
  let conflict: ReadingConflict | null = null;
  let pending: string | null = null;
  let ownedDraft: string | null = null;
  let importing = false;
  let testing = initial.testMode === true;
  let writing: Promise<void> | null = null;
  let resetWrite: Promise<void> | null = null;
  let timer: ReturnType<typeof setTimeout>;
  const notify = () => listeners.forEach(fn => fn());

  function readDraft(storage: () => Storage, storageKey = key) {
    try {
      const source = storage();
      const value = source.getItem(storageKey);
      const draft = JSON.parse(value || "null") as ReadingDraft | null;
      if (!draft || !Number.isSafeInteger(draft.revision) || typeof draft.snapshot !== "string" || draft.revision > revision) return;
      const stale = draft.revision < revision;
      if (draft.revision < resetRevision || (stale && (draft.importGuest || acknowledged === null)) || draft.snapshot === acknowledged) {
        source.removeItem(storageKey);
        return;
      }
      ownedDraft = storageKey === key ? value : null;
      pending = draft.snapshot;
      importing = draft.importGuest === true;
      current = decodeFirstDayProgress(pending);
      if (!importing && (stale || draft.conflict || storageKey !== key)) {
        conflict = { local: current, remote: initial };
        recordDraft();
        if (storageKey !== key && ownedDraft === source.getItem(key)) source.removeItem(storageKey);
      }
    } catch { /* The signed-in reading can still use the server. */ }
  }
  if (!testing && typeof window !== "undefined") {
    readDraft(() => sessionStorage);
    if (!pending) readDraft(() => localStorage);
    if (!pending) readDraft(() => localStorage, key + ":conflito");
  }

  function recordDraft() {
    const previous = ownedDraft;
    ownedDraft = pending ? JSON.stringify({ revision, snapshot: pending, ...(importing && { importGuest: true }), ...(conflict && { conflict: true }) }) : null;
    function save(storage: () => Storage, shared = false) {
      try {
        const target = storage(), stored = target.getItem(key);
        if (ownedDraft && (!shared || !conflict || !stored || stored === previous)) target.setItem(key, ownedDraft);
        else if (!ownedDraft && stored === previous) target.removeItem(key);
      } catch { /* In-memory updates remain available. */ }
    }
    // Keep this tab's work across refreshes as well as a shared draft for returning readers.
    save(() => sessionStorage);
    save(() => localStorage, true);
  }

  async function received(response: Response): Promise<FirstDayAccountReading> {
    const data = await response.json();
    if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "Não foi possível sincronizar o First Day.");
    if (data.uid !== initial.uid) throw new Error("A conta conectada mudou. Atualize o painel.");
    return data;
  }

  function adopt(fresh: FirstDayAccountReading, rejected = false) {
    if (fresh.uid !== initial.uid || fresh.revision < revision || (!rejected && fresh.revision === revision && testing === (fresh.testMode === true))) return;
    const nextReset = fresh.resetRevision ?? resetRevision;
    const reset = nextReset > resetRevision || (fresh.snapshot === null && fresh.revision > revision);
    const preserve = pending !== null && pending !== fresh.snapshot && !importing && !reset && !testing && !fresh.testMode;
    importing = false;
    testing = fresh.testMode === true;
    revision = fresh.revision;
    resetRevision = nextReset;
    acknowledged = fresh.snapshot;
    conflict = preserve ? { local: current, remote: fresh } : null;
    if (!preserve) {
      pending = null;
      current = decodeFirstDayProgress(acknowledged);
    }
    recordDraft();
    notify();
  }

  async function refreshRemote() {
    if (writing || resetWrite || (pending && !conflict)) return;
    const fresh = await received(await fetch(endpoint, {cache: "no-store"}));
    if (!writing && !resetWrite && (!pending || conflict)) adopt(fresh);
  }

  async function writeSnapshot(snapshot: string, options: { importGuest?: true; resetAll?: true } = {}) {
    const response = await fetch(endpoint, {
      method: "PUT", cache: "no-store", keepalive: true,
      headers: {"Content-Type": "application/json", "X-Workspace-Uid": initial.uid},
      body: JSON.stringify({ revision, snapshot, ...options }),
    });
    if (response.status === 409) {
      const fresh = await received(await fetch(endpoint, {cache: "no-store"}));
      adopt(fresh, true);
    }
    return received(response);
  }

  function flush(overwrite = false): Promise<void> {
    clearTimeout(timer);
    if (resetWrite) return resetWrite;
    if (writing) return writing;
    if (!pending) return Promise.resolve();
    if (conflict && !overwrite) return Promise.reject(new Error("Abra o First Day para escolher qual percurso deseja usar."));
    writing = (async () => {
      while (pending && (!conflict || overwrite)) {
        const sent: string = pending;
        const saved = await writeSnapshot(sent, importing ? { importGuest: true } : undefined);
        if (saved.revision < revision) continue;
        revision = saved.revision;
        resetRevision = saved.resetRevision ?? resetRevision;
        acknowledged = saved.snapshot;
        importing = false;
        if (pending === sent) {
          pending = null;
          if (conflict) { conflict = null; notify(); }
        }
        recordDraft();
      }
    })().finally(() => { writing = null; });
    return writing;
  }

  function reset(target: FirstDayResetTarget): Promise<void> {
    if (resetWrite) return resetWrite;
    clearTimeout(timer);
    resetWrite = (async () => {
      // The explicit reset can replace a pending write. Resolve its revision first.
      await writing?.catch(() => undefined);
      if (conflict && target !== "all") {
        throw new Error("Escolha qual percurso manter antes de reiniciar uma parte.");
      }
      const next = resetFirstDayProgress(current, target);
      if (testing) { current = next; notify(); return; }
      const saved = await writeSnapshot(encodeFirstDayProgress(next), target === "all" ? { resetAll: true } : undefined);
      if (saved.revision < revision) throw new Error("O percurso da conta mudou de novo. Confira antes de reiniciar.");
      pending = null;
      adopt(saved, true);
    })().finally(() => { resetWrite = null; });
    return resetWrite;
  }

  const retry = () => { void (pending && !conflict ? flush() : refreshRemote()).catch(() => {}); };

  return {
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    getSnapshot: () => current,
    getServerSnapshot: () => initialProgress,
    getConflict: () => conflict,
    hasPendingSave: () => pending !== null || writing !== null,
    update(fn: (old: FirstDayProgress) => FirstDayProgress) {
      if (conflict || resetWrite) return;
      current = recordFirstDayPageTurn(current, fn(current));
      if (testing) { notify(); return; }
      const next = encodeFirstDayProgress(current);
      pending = writing || next !== acknowledged ? next : null;
      recordDraft(); notify();
      clearTimeout(timer);
      timer = setTimeout(() => { void flush().catch(() => {}); }, 350);
    },
    reset,
    refresh: retry,
    start() {
      if (pending) retry();
      window.addEventListener("online", retry);
      window.addEventListener("focus", retry);
      const drain = () => { if (pending) void flush().catch(() => {}); };
      window.addEventListener("pagehide", drain);
      return () => {
        window.removeEventListener("online", retry);
        window.removeEventListener("focus", retry);
        window.removeEventListener("pagehide", drain);
        drain();
      };
    },
    flush: () => flush(), adopt,
    async resolveConflict(choice: "account" | "local") {
      const selected = conflict;
      if (!selected) return;
      const fresh = await received(await fetch(endpoint, {cache: "no-store"}));
      adopt(fresh);
      if (!conflict) return;
      if (choice === "local") {
        if (conflict !== selected) throw new Error("O percurso da conta mudou de novo. Confira os dados antes de escolher.");
        await flush(true);
        return;
      }
      pending = null;
      conflict = null;
      current = decodeFirstDayProgress(acknowledged);
      recordDraft();
      notify();
    },
    async importGuest(progress: FirstDayProgress) {
      if (testing || conflict || resetWrite) return false;
      const imported = encodeFirstDayProgress(progress);
      if (acknowledged === imported && !pending) return true;
      if (revision !== 0 || acknowledged || (pending && pending !== imported)) return false;
      if (!pending) {
        current = progress;
        importing = true;
        pending = imported;
        recordDraft();
        notify();
      }
      await flush();
      return acknowledged === imported && !pending;
    },
  };
}

const accounts = new Map<string, ReturnType<typeof createAccountStore>>();
export type FirstDayAccountStore = ReturnType<typeof createAccountStore>;
function accountStore(initial: FirstDayAccountReading) {
  if (typeof window === "undefined") return createAccountStore(initial);
  let store = accounts.get(initial.uid);
  if (!store) { store = createAccountStore(initial); accounts.set(initial.uid, store); }
  return store;
}

export function useFirstDayStore(initial?: FirstDayAccountReading): FirstDayAccountStore | ReturnType<typeof createFirstDayProgressStore> {
  const account = useMemo(() => initial ? accountStore(initial) : undefined, [initial]);
  const guest = useMemo(() => createFirstDayProgressStore(), []);
  useEffect(() => {
    if (initial && account) { account.adopt(initial); return account.start(); }
  }, [initial, account]);
  return account ?? guest;
}

export function flushFirstDayReading(uid: string) {
  return accounts.get(uid)?.flush() ?? Promise.resolve();
}

export function hasPendingFirstDayReading(uid: string) {
  return accounts.get(uid)?.hasPendingSave() ?? false;
}

export async function importGuestFirstDay(initial: FirstDayAccountReading) {
  const guest = localStorage.getItem(firstDayGuestStorageKey);
  const progress = decodeFirstDayProgress(guest);
  if (!progress.tutorialSeen && !progress.position && !progress.demoCompleted) return false;
  const store = accountStore(initial);
  store.adopt(initial);
  if (!await store.importGuest(progress)) return false;
  if (localStorage.getItem(firstDayGuestStorageKey) === guest) localStorage.removeItem(firstDayGuestStorageKey);
  return true;
}
