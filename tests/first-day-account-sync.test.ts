// @vitest-environment jsdom
import { act, createElement, useEffect, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { firstDayStudy, type FirstDayAccountReading } from "@/features/first-day/first-day-account";
import { flushFirstDayReading, importGuestFirstDay, useFirstDayStore, type FirstDayAccountStore } from "@/features/first-day/first-day-account-store";
import { decodeFirstDayProgress, encodeFirstDayProgress, firstDayGuestStorageKey, initialFirstDayProgress, recordFirstDayPageTurn, resetFirstDayProgress } from "@/features/first-day/first-day-progress";
import { pages } from "@/features/first-day/content";

let seq = 0;
const identity = (): FirstDayAccountReading => ({ uid: `reader-${++seq}`, revision: 0, snapshot: null });
const snapshot = (position: number) => encodeFirstDayProgress({ ...initialFirstDayProgress, position, tutorialSeen: true });
const result = (data: unknown, ok = true, status = ok ? 200 : 409) => ({ json: async () => data, ok, status });
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); });
afterEach(() => vi.unstubAllGlobals());

async function mountReading(account: FirstDayAccountReading) {
  let store!: FirstDayAccountStore;
  function Reader() {
    const reading = useFirstDayStore(account);
    useEffect(() => { if ("getConflict" in reading) store = reading; }, [reading]);
    return null;
  }
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(createElement(Reader)));
  return { store, close: () => act(async () => root.unmount()) };
}

it("keeps a read page across going backwards and reload, until its chapter is reset", () => {
  const left = { ...initialFirstDayProgress, position: 2 };
  const read = recordFirstDayPageTurn(left, { ...left, position: 3 });
  expect(read.readPages).toEqual([pages[1].id]);
  expect(firstDayStudy(read).completed).toBe(1);
  const back = decodeFirstDayProgress(encodeFirstDayProgress({ ...read, position: 0 }));
  expect(firstDayStudy(back).completed).toBe(1);
  expect(firstDayStudy(resetFirstDayProgress(back, 3)).completed).toBe(1);
  expect(firstDayStudy(resetFirstDayProgress(back, 1)).completed).toBe(0);
});

it("retries an interrupted anonymous import for the same UID and cleans guest storage only after acknowledgment", async () => {
  const account = identity(), guest = snapshot(2);
  localStorage.setItem(firstDayGuestStorageKey, guest);
  const fetcher = vi.fn().mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(result({ ...account, revision: 1, snapshot: guest }));
  vi.stubGlobal("fetch", fetcher);
  await expect(importGuestFirstDay(account)).rejects.toThrow("offline");
  expect(localStorage.getItem(firstDayGuestStorageKey)).toBe(guest);
  expect(await importGuestFirstDay(account)).toBe(true);
  expect(JSON.parse(fetcher.mock.calls[1][1].body)).toMatchObject({ importGuest: true, revision: 0 });
  expect(fetcher.mock.calls[1][1].headers["X-Workspace-Uid"]).toBe(account.uid);
  expect(localStorage.getItem(firstDayGuestStorageKey)).toBeNull();
});

it("keeps the guest copy when another device or identity wins the import", async () => {
  const account = identity(), guest = snapshot(2);
  localStorage.setItem(firstDayGuestStorageKey, guest);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(result({ error: "Conflito" }, false))
    .mockResolvedValueOnce(result({ ...account, revision: 1, snapshot: snapshot(6) })));
  await expect(importGuestFirstDay(account)).rejects.toThrow("Conflito");
  expect(localStorage.getItem(firstDayGuestStorageKey)).toBe(guest);
  expect(await importGuestFirstDay(account)).toBe(false);

  const other = identity();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(result({ ...account,revision:1,snapshot:guest })));
  await expect(importGuestFirstDay(other)).rejects.toThrow("A conta conectada mudou");
  expect(localStorage.getItem(firstDayGuestStorageKey)).toBe(guest);
});

it("preserves a different tab's draft during an in-flight save", async () => {
  const account = identity();
  let respond: (response: unknown) => void = () => {};
  const fetcher = vi.fn().mockImplementation(() => new Promise(res => { respond = res; }));
  vi.stubGlobal("fetch", fetcher);
  let store!: ReturnType<typeof useFirstDayStore>;
  function Reader() {
    const reading = useFirstDayStore(account);
    useEffect(() => { store = reading; }, [reading]);
    const current = useSyncExternalStore(reading.subscribe, reading.getSnapshot, reading.getServerSnapshot);
    return createElement("span", null, current.position);
  }
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(createElement(Reader)));
  act(() => store.update(p => ({ ...p, position: 1 })));
  const write = flushFirstDayReading(account.uid);
  const otherTab = JSON.stringify({ revision: 0, snapshot: snapshot(8) });
  const key = `basedspeak:first-day:account:${account.uid}`;
  localStorage.setItem(key, otherTab);
  respond(result({ ...account, revision: 1, snapshot: JSON.parse(fetcher.mock.calls[0][1].body).snapshot }));
  await write;
  expect(localStorage.getItem(key)).toBe(otherTab);
  await act(async () => root.unmount());
});

it("isolates a write after owner test mode starts in another tab and never replays simulated turns", async () => {
  const account = identity();
  const fetcher = vi.fn().mockResolvedValueOnce(result({ error: "Modo de teste" }, false))
    .mockResolvedValueOnce(result({ ...account, testMode: true }))
    .mockResolvedValueOnce(result({ ...account, revision: 1 }));
  vi.stubGlobal("fetch", fetcher);
  let store!: ReturnType<typeof useFirstDayStore>;
  function Reader() {
    const reading = useFirstDayStore(account);
    useEffect(() => { store = reading; }, [reading]);
    return null;
  }
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(createElement(Reader)));
  const key = `basedspeak:first-day:account:${account.uid}`;
  store.update(p => ({ ...p, position: 1 }));
  await expect(flushFirstDayReading(account.uid)).rejects.toThrow("Modo de teste");
  expect(localStorage.getItem(key)).toBeNull();
  store.update(p => ({ ...p, position: 7 }));
  await flushFirstDayReading(account.uid);
  expect(store.getSnapshot().position).toBe(7);
  expect(fetcher).toHaveBeenCalledTimes(2);
  await act(async () => window.dispatchEvent(new Event("focus")));
  expect(store.getSnapshot().position).toBe(0);
  expect(fetcher.mock.calls.filter(([, init]) => init.method === "PUT")).toHaveLength(1);
  await act(async () => root.unmount());
});

it("keeps this tab's progress on a write conflict until the reader chooses to overwrite the account", async () => {
  const account = identity();
  const remote = { ...account, revision: 1, snapshot: snapshot(1) };
  const fetcher = vi.fn().mockResolvedValueOnce(result({ error: "Conflito" }, false))
    .mockResolvedValueOnce(result(remote)).mockResolvedValueOnce(result(remote))
    .mockImplementationOnce(async (_url, init) => result({ ...remote, revision: 2, snapshot: JSON.parse(init.body).snapshot }));
  vi.stubGlobal("fetch", fetcher);
  const { store, close } = await mountReading(account);
  const key = `basedspeak:first-day:account:${account.uid}`;
  try {
    store.update(progress => ({ ...progress, position: 4 }));
    await expect(store.flush()).rejects.toThrow("Conflito");
    expect(store.getSnapshot().position).toBe(4);
    expect(store.getConflict()).toMatchObject({ local: { position: 4 }, remote });
    expect(JSON.parse(sessionStorage.getItem(key)!)).toMatchObject({ revision: 1, conflict: true });
    await expect(store.flush()).rejects.toThrow("escolher qual percurso");
    expect(fetcher).toHaveBeenCalledTimes(2);
    await store.resolveConflict("local");
    expect(JSON.parse(fetcher.mock.calls[3][1].body).revision).toBe(1);
    expect(store.getConflict()).toBeNull();
    expect(store.getSnapshot().position).toBe(4);
    expect(sessionStorage.getItem(key)).toBeNull();
  } finally { await close(); }
});

it("recovers a stale browser draft and lets the reader explicitly keep the account version", async () => {
  const account = { ...identity(), revision: 2, snapshot: snapshot(1) };
  const key = `basedspeak:first-day:account:${account.uid}`;
  localStorage.setItem(key, JSON.stringify({ revision: 1, snapshot: snapshot(4) }));
  const fetcher = vi.fn().mockResolvedValue(result(account));
  vi.stubGlobal("fetch", fetcher);
  const { store, close } = await mountReading(account);
  try {
    expect(store.getSnapshot().position).toBe(4);
    expect(store.getConflict()?.remote.revision).toBe(2);
    await store.resolveConflict("account");
    expect(store.getSnapshot().position).toBe(1);
    expect(store.getConflict()).toBeNull();
    expect(fetcher.mock.calls.every(([, options]) => options?.method !== "PUT")).toBe(true);
  } finally { await close(); }
});

it("never restores a draft that predates a manager reset followed by a newer save", async () => {
  const account = { ...identity(), revision: 2, snapshot: snapshot(4) };
  const newer = { ...account, revision: 5, resetRevision: 4, snapshot: snapshot(1) };
  const fetcher = vi.fn().mockResolvedValueOnce(result({ error: "Conflito" }, false)).mockResolvedValueOnce(result(newer));
  vi.stubGlobal("fetch", fetcher);
  const { store, close } = await mountReading(account);
  try {
    store.update(progress => ({ ...progress, position: 7 }));
    await expect(store.flush()).rejects.toThrow("Conflito");
    expect(store.getSnapshot().position).toBe(1);
    expect(store.getConflict()).toBeNull();
    await store.resolveConflict("local");
    expect(fetcher).toHaveBeenCalledTimes(2);
    const key = `basedspeak:first-day:account:${account.uid}`;
    expect(sessionStorage.getItem(key)).toBeNull();
    expect(localStorage.getItem(key)).toBeNull();
  } finally { await close(); }
});

it("rechecks the remote revision before replacing it with this tab's saved draft", async () => {
  const account = identity();
  const remote = { ...account, revision: 1, snapshot: snapshot(1) };
  const later = { ...remote, revision: 2, snapshot: snapshot(2) };
  const fetcher = vi.fn().mockResolvedValueOnce(result({ error: "Conflito" }, false))
    .mockResolvedValueOnce(result(remote)).mockResolvedValueOnce(result(later));
  vi.stubGlobal("fetch", fetcher);
  const { store, close } = await mountReading(account);
  try {
    store.update(progress => ({ ...progress, position: 4 }));
    await expect(store.flush()).rejects.toThrow("Conflito");
    await expect(store.resolveConflict("local")).rejects.toThrow("mudou de novo");
    expect(store.getConflict()).toMatchObject({ local: { position: 4 }, remote: later });
    expect(fetcher.mock.calls.filter(([, options]) => options?.method === "PUT")).toHaveLength(1);
  } finally { await close(); }
});

it("keeps an unresolved partial reset intact and clears it only when the full reset is acknowledged", async () => {
  const account = { ...identity(), revision: 2, snapshot: snapshot(1) };
  const key = `basedspeak:first-day:account:${account.uid}`;
  const local = encodeFirstDayProgress({ ...initialFirstDayProgress, position: 4, tutorialSeen: true, sound: false });
  localStorage.setItem(key, JSON.stringify({ revision: 1, snapshot: local }));
  const response = Promise.withResolvers<ReturnType<typeof result>>();
  const fetcher = vi.fn(async (_url, init) => init?.method === "PUT" ? response.promise : result(account));
  vi.stubGlobal("fetch", fetcher);
  const { store, close } = await mountReading(account);
  try {
    expect(store.getConflict()).toMatchObject({ local: { position: 4 }, remote: account });
    await expect(store.reset(1)).rejects.toThrow("Escolha qual percurso");
    expect(store.getSnapshot().position).toBe(4);
    expect(fetcher.mock.calls.some(([, init]) => init?.method === "PUT")).toBe(false);

    const reset = store.reset("all");
    await Promise.resolve();
    const [, options] = fetcher.mock.calls.find(([, init]) => init?.method === "PUT")!;
    const sent = JSON.parse(options.body) as { revision: number; snapshot: string; resetAll: boolean };
    expect(options.headers["X-Workspace-Uid"]).toBe(account.uid);
    expect(sent).toMatchObject({ revision: 2, resetAll: true });
    expect(decodeFirstDayProgress(sent.snapshot)).toMatchObject({ position: 0, counts: {}, sound: false });
    expect(store.getSnapshot().position).toBe(4);
    response.resolve(result({ ...account, revision: 3, resetRevision: 3, snapshot: sent.snapshot }));
    await reset;
    expect(store.getSnapshot()).toMatchObject({ position: 0, attempts: {}, sound: false });
    expect(store.getConflict()).toBeNull();
    expect(sessionStorage.getItem(key)).toBeNull();
    expect(localStorage.getItem(key)).toBeNull();
  } finally { await close(); }
});

it("preserves the account reading when a confirmed reset is rejected", async () => {
  const account = { ...identity(), revision: 2, snapshot: snapshot(4) };
  const fetcher = vi.fn().mockResolvedValue(result({ error: "Servidor indisponível" }, false, 503));
  vi.stubGlobal("fetch", fetcher);
  const { store, close } = await mountReading(account);
  try {
    await expect(store.reset("all")).rejects.toThrow("Servidor indisponível");
    expect(store.getSnapshot()).toMatchObject({ position: 4, tutorialSeen: true });
  } finally { await close(); }
});
