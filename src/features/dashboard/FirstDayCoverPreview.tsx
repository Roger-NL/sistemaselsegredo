import { Pause, Play, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { flushSync } from "react-dom";

const previewUrl = "/dashboard/first-day-preview.mp4";
const minimumVisible = .6;
const settleDelay = 340;
const fadeFallbackDelay = 500;
const motionPreference = "(prefers-reduced-motion: reduce)";

type PreviewPhase = "idle" | "starting" | "playing" | "paused" | "fading" | "ended";

export function FirstDayCoverPreview() {
  const target = useRef<HTMLButtonElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const request = useRef(0);
  const attempted = useRef(false);
  const played = useRef(false);
  const hover = useRef(0);
  const [phase, setPhase] = useState<PreviewPhase>("idle");

  const restorePoster = useCallback((fade = true) => {
    ++request.current;
    const animate = fade && !window.matchMedia?.(motionPreference).matches;
    const fallbackPhase = played.current ? "ended" : "idle";
    setPhase(current => animate && (current === "playing" || current === "paused" || current === "fading")
      ? "fading" : fallbackPhase);
  }, []);

  const finishFade = useCallback(() => {
    setPhase(current => current === "fading" ? "ended" : current);
  }, []);

  useEffect(() => {
    if (phase !== "fading") return;
    // A hidden or unpainted video may never emit a transition event.
    const timer = window.setTimeout(finishFade, fadeFallbackDelay);
    return () => window.clearTimeout(timer);
  }, [finishFade, phase]);

  const play = useCallback((player: HTMLVideoElement) => {
    const attempt = ++request.current;
    const fallback = () => {
      if (video.current === player && request.current === attempt) restorePoster();
    };
    player.muted = true;
    try { void player.play()?.catch(fallback); } catch { fallback(); }
  }, [restorePoster]);

  const attach = useCallback((player: HTMLVideoElement | null) => {
    const previous = video.current;
    video.current = player;
    if (player) play(player);
    else if (previous && !previous.paused) previous.pause();
  }, [play]);

  useEffect(() => {
    const button = target.current;
    if (!button || typeof IntersectionObserver === "undefined") return;
    const preference = window.matchMedia?.(motionPreference);
    let visible = false;
    let timer = 0;
    function update() {
      window.clearTimeout(timer);
      if (document.hidden || !visible) {
        if (video.current) restorePoster(false);
        return;
      }
      if (attempted.current || preference?.matches) return;
      timer = window.setTimeout(() => {
        if (attempted.current || preference?.matches || document.hidden) return;
        attempted.current = true;
        setPhase("starting");
      }, settleDelay);
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = Boolean(entry?.isIntersecting && entry.intersectionRatio >= minimumVisible);
      update();
    }, { threshold: minimumVisible });
    observer.observe(button);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, [restorePoster]);

  useEffect(() => () => window.clearTimeout(hover.current), []);

  function hoverPreview(event: PointerEvent<HTMLButtonElement>) {
    if (event.pointerType !== "mouse" || (phase !== "idle" && phase !== "ended")) return;
    if (window.matchMedia?.(motionPreference).matches) return;
    hover.current = window.setTimeout(() => {
      if (document.hidden || window.matchMedia?.(motionPreference).matches) return;
      attempted.current = true;
      setPhase(current => current === "idle" || current === "ended" ? "starting" : current);
    }, settleDelay);
  }

  function activate() {
    window.clearTimeout(hover.current);
    attempted.current = true;
    const player = video.current;
    if (phase === "starting") restorePoster(false);
    else if (player && phase === "playing") {
      ++request.current;
      player.pause();
      setPhase("paused");
    } else if (player && phase === "paused") play(player);
    else {
      if (phase === "fading") flushSync(() => setPhase("ended"));
      // Mount before leaving the input event so Safari treats play() as user-initiated.
      flushSync(() => setPhase("starting"));
    }
  }

  const active = phase === "starting" || phase === "playing";
  const visible = phase === "playing" || phase === "paused";
  const replay = phase === "fading" || phase === "ended";
  const Icon = active ? Pause : replay ? RotateCcw : Play;
  const label = active ? "Pausar prévia de First Day" : phase === "paused" ? "Continuar prévia de First Day"
    : replay ? "Rever prévia de First Day" : "Reproduzir prévia de First Day";

  return <>
    {(active || visible || phase === "fading") && <video ref={attach} className="story-arc__art story-arc__preview"
      src={previewUrl} preload="none" muted playsInline aria-hidden="true" data-visible={visible || undefined}
      onPlaying={() => {
        played.current = true;
        setPhase(current => current === "starting" || current === "paused" ? "playing" : current);
      }}
      onPause={event => {
        if (!event.currentTarget.ended) setPhase(current => current === "playing" ? "paused" : current);
      }}
      onEnded={() => restorePoster()} onError={() => restorePoster()}
      onTransitionEnd={event => {
        if (event.target === event.currentTarget && event.propertyName === "opacity") finishFade();
      }}/>}
    <button type="button" ref={target} className="story-arc__cover-target story-arc__preview-target" aria-label={label}
      onClick={activate} onPointerEnter={hoverPreview} onPointerLeave={() => window.clearTimeout(hover.current)}>
      <span className="story-arc__preview-control" aria-hidden="true"><Icon size={16}/></span>
    </button>
  </>;
}
