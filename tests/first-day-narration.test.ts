// @vitest-environment jsdom
import { act, createElement, useLayoutEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useFirstDayNarration } from "@/features/first-day/useFirstDayNarration";

let player: HTMLAudioElement;
let root: Root;
let narration: ReturnType<typeof useFirstDayNarration>;
const play = vi.fn<() => Promise<void>>();

function Harness() {
  const value = useFirstDayNarration();
  useLayoutEffect(() => { narration = value; }, [value]);
  return null;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  play.mockReset().mockResolvedValue(undefined);
  player = document.createElement("audio");
  vi.spyOn(player, "play").mockImplementation(play);
  vi.spyOn(player, "pause").mockImplementation(() => {});
  vi.stubGlobal("Audio", function Audio() { return player; });
  root = createRoot(document.createElement("div"));
  act(() => root.render(createElement(Harness)));
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("queues the answer after the narration, waits 1.2 seconds between clips and unlocks after the final speech", () => {
  act(() => narration.playScene(["rafael-sits-pt"], true));
  expect(narration.gate).toBe("playing");
  expect(player.playbackRate).toBe(1.3);
  player.currentTime = 1;
  expect(narration.readProgress()).toBeGreaterThan(0);
  act(() => narration.playScene(["rafael-intro"], true, true));
  act(() => player.dispatchEvent(new Event("ended")));
  act(() => vi.advanceTimersByTime(1199));
  expect(narration.playing).toBe("rafael-sits-pt");
  expect(narration.gate).toBe("playing");
  act(() => vi.advanceTimersByTime(1));
  expect(narration.playing).toBe("rafael-intro");
  expect(player.playbackRate).toBe(1.3);
  expect(narration.gate).toBe("playing");
  act(() => player.dispatchEvent(new Event("ended")));
  expect(narration.gate).toBeNull();
});

it("plays the review sequence without gating navigation and cancels the pending speech when leaving", () => {
  act(() => narration.playScene(["rafael-sits-pt", "rafael-intro"], false));
  expect(narration.playing).toBe("rafael-sits-pt");
  expect(narration.gate).toBeNull();
  act(() => player.dispatchEvent(new Event("ended")));
  act(() => narration.stop());
  act(() => vi.advanceTimersByTime(1200));
  expect(play).toHaveBeenCalledTimes(1);
  expect(narration.playing).toBeNull();
});

it("offers a way to resume when the browser blocks autoplay", async () => {
  play.mockRejectedValueOnce(new DOMException("Interaction required", "NotAllowedError"));
  await act(async () => narration.playScene(["rafael-intro"], true));
  expect(narration.gate).toBe("resume");
  await act(async () => narration.resume());
  expect(narration.gate).toBe("playing");
  act(() => player.dispatchEvent(new Event("ended")));
  expect(narration.gate).toBeNull();
});

it("skips an unavailable clip and releases navigation after a terminal media failure", async () => {
  play.mockRejectedValueOnce(new DOMException("Codec not supported", "NotSupportedError"));
  await act(async () => narration.playScene(["rafael-sits-pt", "rafael-intro"], true));
  expect(narration.gate).not.toBe("resume");
  act(() => vi.advanceTimersByTime(1200));
  expect(play).toHaveBeenCalledTimes(2);
  expect(narration.playing).toBe("rafael-intro");
  act(() => player.dispatchEvent(new Event("error")));
  expect(narration.gate).toBeNull();
  expect(narration.playing).toBeNull();
});

it("stops a silent stall and advances through the remaining narration without unlocking early", () => {
  play.mockImplementationOnce(() => new Promise(() => {}));
  act(() => narration.playScene(["rafael-sits-pt", "rafael-intro"], true));
  act(() => player.dispatchEvent(new Event("stalled")));
  act(() => vi.advanceTimersByTime(7_999));
  expect(play).toHaveBeenCalledTimes(1);
  expect(narration.gate).toBe("playing");
  act(() => vi.advanceTimersByTime(1_201));
  expect(play).toHaveBeenCalledTimes(2);
  expect(narration.playing).toBe("rafael-intro");
  expect(narration.gate).toBe("playing");
  act(() => vi.advanceTimersByTime(8_000));
  expect(narration.gate).toBeNull();
});

it("extends the watchdog while audio advances and suspends it on deliberate pause", () => {
  act(() => narration.playScene(["rafael-sits-pt"], true));
  act(() => vi.advanceTimersByTime(7_000));
  player.currentTime = 2;
  act(() => player.dispatchEvent(new Event("timeupdate")));
  act(() => vi.advanceTimersByTime(7_999));
  expect(narration.gate).toBe("playing");
  act(() => narration.pause());
  act(() => vi.advanceTimersByTime(60_000));
  expect(narration.gate).toBe("resume");
  act(() => narration.resume());
  act(() => player.dispatchEvent(new Event("ended")));
  expect(narration.gate).toBeNull();
});
