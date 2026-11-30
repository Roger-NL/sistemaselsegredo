"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useFirstDayStore } from "@/features/first-day/first-day-account-store";
import type { FirstDayAccountReading } from "@/features/first-day/first-day-account";
import { resetFirstDayProgress } from "@/features/first-day/first-day-progress";

export function useFirstDayReading(account?: FirstDayAccountReading) {
  const store = useFirstDayStore(account);
  const progress = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);

  useEffect(() => {
    const refresh = () => store.refresh();
    window.addEventListener("pageshow", refresh);
    if (!account) {
      window.addEventListener("focus", refresh);
      window.addEventListener("storage", refresh);
    }
    return () => {
      window.removeEventListener("pageshow", refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [account, store]);

  return {
    progress,
    refresh: store.refresh,
    clear: () => store.update(current => resetFirstDayProgress(current, "all")),
  };
}
