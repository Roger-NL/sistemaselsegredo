"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { firstDayVoiceRate, firstDayVoiceUrl } from "./narration";
import type { FirstDayVoiceClip } from "./narration";
import { createReadAlong } from "./ReadAlongText";
import { takeCoverAudio } from "./cover-entry";
import { voiceDurations } from "./first-day-voice-durations";

const scenePause = 1_200;
const clipStallLimit = 8_000;

export type FirstDayAudioGate = "playing" | "resume" | null;

type Playback = {
  clips: FirstDayVoiceClip[];
  waitForSpeech: boolean;
  scene: boolean;
  pauseMs: number;
  index: number;
  gapStart?: number;
  retry?: () => void;
};

function clipLength(clip: FirstDayVoiceClip) {
  return (voiceDurations[clip] ?? 0) / firstDayVoiceRate(clip) * 1000;
}

export function useFirstDayNarration() {
  const audio = useRef<HTMLAudioElement | null>(null);
  const playback = useRef<Playback | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const stallTimer = useRef<number | undefined>(undefined);
  const [readAlong] = useState(createReadAlong);
  const stopFollowing = useRef<(() => void) | undefined>(undefined);
  const [playing, setPlaying] = useState<FirstDayVoiceClip | null>(null);
  const [gate, setGate] = useState<FirstDayAudioGate>(null);

  function clearPlayer() {
    window.clearTimeout(timer.current);
    window.clearTimeout(stallTimer.current);
    stopFollowing.current?.();
    stopFollowing.current = undefined;
    if (audio.current) {
      audio.current.onended = null;
      audio.current.onerror = null;
      audio.current.ontimeupdate = null;
      audio.current.pause();
    }
  }

  function stop() {
    playback.current = null;
    clearPlayer();
    setPlaying(null);
    setGate(null);
  }

  function pause() {
    const current = playback.current;
    if (!current?.waitForSpeech) return stop();
    clearPlayer();
    setPlaying(null);
    setGate("resume");
  }

  function resume() {
    playback.current?.retry?.();
  }

  function start(clips: readonly FirstDayVoiceClip[], pauseMs: number, waitForSpeech: boolean,
    scene: boolean, adoptCover = false) {
    const existingCover = adoptCover ? takeCoverAudio() : null;
    stop();
    if (!clips.length || (document.hidden && !waitForSpeech)) { existingCover?.pause(); return; }
    const player = existingCover ?? audio.current ?? new Audio();
    audio.current = player;
    player.preservesPitch = true;
    const current: Playback = { clips: [...clips], index: 0, pauseMs, waitForSpeech, scene };
    playback.current = current;

    function next(index: number, adopted = false) {
      if (playback.current !== current) return;
      const clip = current.clips[index];
      if (!clip) { stop(); return; }
      current.retry = () => next(index);
      if (document.hidden) { pause(); return; }
      current.index = index;
      current.gapStart = undefined;
      const rate = firstDayVoiceRate(clip);
      if (!adopted) {
        player.defaultPlaybackRate = rate;
        player.src = firstDayVoiceUrl(clip);
        player.playbackRate = rate;
      }
      stopFollowing.current?.();
      stopFollowing.current = readAlong.follow(player, clip);
      const ended = () => {
        if (playback.current !== current || player.onended !== ended) return;
        if (index + 1 === current.clips.length) { stop(); return; }
        clearPlayer();
        if (!pauseMs) { next(index + 1); return; }
        current.gapStart = performance.now();
        current.retry = () => next(index + 1);
        timer.current = window.setTimeout(() => next(index + 1), pauseMs);
      };
      const failed = (reason?: unknown) => {
        if (playback.current !== current || player.onended !== ended) return;
        if (reason && typeof reason === "object" && "name" in reason && reason.name === "NotAllowedError") {
          pause();
          return;
        }
        // A media error can arrive both as an event and as a rejected play promise.
        ended();
      };
      player.onended = ended;
      player.onerror = () => failed();
      let previousTime = player.currentTime;
      let lastProgressAt = performance.now();
      function recordProgress() {
        if (player.currentTime === previousTime) return;
        previousTime = player.currentTime;
        lastProgressAt = performance.now();
      }
      function checkProgress() {
        if (playback.current !== current || player.onended !== ended) return;
        recordProgress();
        const remaining = clipStallLimit - (performance.now() - lastProgressAt);
        if (remaining > 0) stallTimer.current = window.setTimeout(checkProgress, Math.ceil(remaining));
        else failed();
      }
      // Some stalled streams emit neither `ended` nor `error`. Keep waiting as long as audio advances.
      player.ontimeupdate = recordProgress;
      stallTimer.current = window.setTimeout(checkProgress, clipStallLimit);
      setPlaying(clip);
      setGate(waitForSpeech ? "playing" : null);
      if (adopted && player.error) { failed(); return; }
      if (adopted && player.ended) { ended(); return; }
      if (!adopted || player.paused) {
        void player.play()?.catch(failed);
      }
    }
    next(0, Boolean(existingCover));
  }

  function play(clips: readonly FirstDayVoiceClip[], pauseMs = 0) {
    if (playback.current?.waitForSpeech) {
      if (gate === "resume") resume();
      return;
    }
    start(clips, pauseMs, false, false);
  }

  function playScene(clips: readonly FirstDayVoiceClip[], waitForSpeech: boolean, append = false, adoptCover = false) {
    if (!clips.length) return;
    const current = playback.current;
    if (append && current?.scene) {
      current.clips.push(...clips);
      return;
    }
    start(clips, scenePause, waitForSpeech, true, adoptCover);
  }

  const readProgress = useCallback(() => {
    const current = playback.current;
    if (!current || !audio.current) return 0;
    const total = current.clips.reduce((sum, clip) => sum + clipLength(clip), 0) + (current.clips.length - 1) * current.pauseMs;
    const before = current.clips.slice(0, current.index).reduce((sum, clip) => sum + clipLength(clip) + current.pauseMs, 0);
    const rate = firstDayVoiceRate(current.clips[current.index]);
    const within = current.gapStart === undefined ? Math.min(clipLength(current.clips[current.index]), audio.current.currentTime / rate * 1000)
      : clipLength(current.clips[current.index]) + Math.min(current.pauseMs, performance.now() - current.gapStart);
    return total > 0 ? Math.min(1, (before + within) / total) : 0;
  }, []);

  const onHide = useEffectEvent(() => { if (document.hidden) pause(); });
  useEffect(() => {
    const onVisibilityChange = () => onHide();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      const player = audio.current;
      playback.current = null;
      window.clearTimeout(timer.current);
      window.clearTimeout(stallTimer.current);
      stopFollowing.current?.();
      if (player) {
        player.onended = null;
        player.onerror = null;
        player.ontimeupdate = null;
        player.pause();
      }
    };
  }, []);

  return { playing, play, playScene, pause, stop, readAlong, gate, resume, readProgress };
}
