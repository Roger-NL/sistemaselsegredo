"use client";

import { useEffect, useRef } from "react";
import type { MouseEventHandler } from "react";
import { LessonButton, type LessonButtonProps } from "../first-encounters/LessonButton";
import type { FirstDayAudioGate } from "./useFirstDayNarration";

export type SpeechNavigation = {
  gate: FirstDayAudioGate;
  readProgress: () => number;
  resume: () => void;
};

function SpeechProgress({ gate, readProgress }: SpeechNavigation) {
  const bar = useRef<HTMLProgressElement>(null);
  useEffect(() => {
    const element = bar.current;
    if (!element) return;
    const update = () => { element.value = readProgress(); };
    update();
    if (gate !== "playing") return;
    const interval = window.setInterval(update, 125);
    return () => window.clearInterval(interval);
  }, [gate, readProgress]);

  return <span className="fd1-next-audio-film">
    <small id="fd1-next-audio-hint">{gate === "resume" ? "Toque para ouvir e continuar" : "Ouvindo a cena"}</small>
    <progress ref={bar} max={1} aria-label="Progresso das falas" />
  </span>;
}

export function FirstDayForwardButton({ speech, disabled, onClick, children, ...props }: LessonButtonProps & {
  speech: SpeechNavigation;
  onClick: MouseEventHandler<HTMLButtonElement>;
}) {
  const { gate, resume } = speech;
  return <LessonButton {...props} data-fd-next-audio={gate ?? undefined}
    disabled={gate === "playing" || (gate !== "resume" && disabled)}
    aria-label={gate === "resume" ? "Ouvir para continuar" : props["aria-label"]}
    aria-describedby={gate ? "fd1-next-audio-hint" : props["aria-describedby"]}
    onClick={gate === "resume" ? resume : onClick}>
    {children}
    {gate && <SpeechProgress {...speech}/>}
  </LessonButton>;
}
