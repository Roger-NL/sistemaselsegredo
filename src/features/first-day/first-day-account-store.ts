"use client";

import { useEffect, useMemo } from "react";
import type { FirstDayAccountReading } from "./first-day-account";
import { createFirstDayProgressStore, decodeFirstDayProgress, encodeFirstDayProgress, firstDayGuestStorageKey, recordFirstDayPageTurn, type FirstDayProgress } from "./first-day-progress";

function createAccountStore(initial: FirstDayAccountReading) {
  const key = `basedspeak:first-day:account:${initial.uid}`;
  const endpoint = "/api/student/first-day";
  const listeners = new Set<() => void>();
  const initialProgress = decodeFirstDayProgress(initial.snapshot);
  let revision = initial.revision;
  let acknowledged = initial.snapshot;
  let current = initialProgress;
  let pending: string | null = null;
  let ownedDraft: string | null = null;
  let importing = false;
  let testing = initial.testMode === true;
  let writing: Promise<void> | null = null;
  let timer: ReturnType<typeof setTimeout>;
  const notify = () => listeners.forEach(fn => fn());

  function readDraft() {
    try {
      const value = localStorage.getItem(key);
      const draft = JSON.parse(value || "null");
      if (draft?.revision === revision && typeof draft.snapshot === "string") {
        ownedDraft = value;
        pending = draft.snapshot;
        importing = draft.importGuest === true;
        current = decodeFirstDayProgress(pending);
      }
    } catch { /* The signed-in reading can still use the server. */ }
  }
  if (!testing && typeof window !== "undefined") readDraft();

  function recordDraft() {
    try {
      const stored = localStorage.getItem(key);
      if (pending) {
        if (stored && stored !== ownedDraft) localStorage.setItem(key + ":conflito", stored);
        ownedDraft = JSON.stringify({ revision, snapshot: pending, ...(importing && { importGuest: true }) });
        localStorage.setItem(key, ownedDraft);
      } else if (stored === ownedDraft) {
        localStorage.removeItem(key);
        ownedDraft = null;
      }
    } catch { /* In-memory updates remain available. */ }
  }

  async function received(response: Response): Promise<FirstDayAccountReading> {
    const data = await response.json();
    if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "Não foi possível sincronizar o First Day.");
    if (data.uid !== initial.uid) throw new Error("A conta conectada mudou. Atualize o painel.");
    return data;
  }

  function adopt(fresh: FirstDayAccountReading, conflict = false) {
    if (fresh.uid !== initial.uid || fresh.revision < revision || (!conflict && fresh.revision === revision && testing === (fresh.testMode === true))) return;
    // A write from another device wins only after its revision has been verified.
    if (pending && pending !== fresh.snapshot) {
      try { localStorage.setItem(key + ":conflito", JSON.stringify({ revision, snapshot: pending })); } catch { /* best effort */ }
    }
    pending = null;
    importing = false;
    testing = fresh.testMode === true;
    revision = fresh.revision;
    acknowledged = fresh.snapshot;
    current = decodeFirstDayProgress(acknowledged);
    recordDraft();
    notify();
  }

  async function refreshRemote() {
    if (writing || pending) return;
    const fresh = await received(await fetch(endpoint, {cache: "no-store"}));
    if (!writing && !pending) adopt(fresh);
  }

  function flush(): Promise<void> {
    clearTimeout(timer);
    if (writing) return writing;
    if (!pending) return Promise.resolve();
    writing = (async () => {
      while (pending) {
        const sent: string = pending;
        const response = await fetch(endpoint, {
          method: "PUT", cache: "no-store", keepalive: true,
          headers: {"Content-Type": "application/json", "X-Workspace-Uid": initial.uid},
          body: JSON.stringify({ revision, snapshot: sent, ...(importing && { importGuest: true }) }),
        });
        if (response.status === 409) {
          const fresh = await received(await fetch(endpoint, {cache: "no-store"}));
          adopt(fresh, true);
        }
        const saved = await received(response);
        revision = saved.revision;
        acknowledged = saved.snapshot;
        importing = false;
        if (pending === sent) pending = null;
        recordDraft();
      }
    })().finally(() => { writing = null; });
    return writing;
  }
  const retry = () => { void (pending ? flush() : refreshRemote()).catch(() => {}); };

  return {
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    getSnapshot: () => current,
    getServerSnapshot: () => initialProgress,
    update(fn: (old: FirstDayProgress) => FirstDayProgress) {
      current = recordFirstDayPageTurn(current, fn(current));
      if (testing) { notify(); return; }
      const next = encodeFirstDayProgress(current);
      pending = writing || next !== acknowledged ? next : null;
      recordDraft(); notify();
      clearTimeout(timer);
      timer = setTimeout(() => { void flush().catch(() => {}); }, 350);
    },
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
    flush, adopt,
    async importGuest(progress: FirstDayProgress) {
      if (testing) return false;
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
function accountStore(initial: FirstDayAccountReading) {
  if (typeof window === "undefined") return createAccountStore(initial);
  let store = accounts.get(initial.uid);
  if (!store) { store = createAccountStore(initial); accounts.set(initial.uid, store); }
  return store;
}

export function useFirstDayStore(initial?: FirstDayAccountReading) {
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
