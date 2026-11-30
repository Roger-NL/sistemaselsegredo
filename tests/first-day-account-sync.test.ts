// @vitest-environment jsdom
import { act, createElement, useEffect, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { firstDayStudy, type FirstDayAccountReading } from "@/features/first-day/first-day-account";
import { flushFirstDayReading, importGuestFirstDay, useFirstDayStore } from "@/features/first-day/first-day-account-store";
import { decodeFirstDayProgress, encodeFirstDayProgress, firstDayGuestStorageKey, initialFirstDayProgress, recordFirstDayPageTurn, resetFirstDayProgress } from "@/features/first-day/first-day-progress";
import { pages } from "@/features/first-day/content";

let seq = 0;
const identity = (): FirstDayAccountReading => ({ uid: `reader-${++seq}`, revision: 0, snapshot: null });
const snapshot = (position: number) => encodeFirstDayProgress({ ...initialFirstDayProgress, position, tutorialSeen: true });
const result = (data: unknown, ok = true, status = ok ? 200 : 409) => ({ json: async () => data, ok, status });
beforeEach(() => { localStorage.clear(); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); });
afterEach(() => vi.unstubAllGlobals());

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
