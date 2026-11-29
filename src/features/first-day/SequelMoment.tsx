"use client";

import { useState } from "react";
import { DragSource, DropTarget, LessonDragProvider, useLessonDrag } from "../first-encounters/LessonDrag";
import type { LessonSoundCue } from "../first-encounters/lesson-sounds";
import type { ChallengeAttempt } from "./first-day-progress";
import { dubPage } from "./first-day-dub";
import type { FirstDayVoiceClip } from "./narration";
import { ComicStrip, RuleFormula, StudyArt, StudyWords } from "./PartTwoMoment";
import type { PartTwoArt } from "./part-two-content";
import { StoryPanel, type BalloonPrint } from "./StoryPanel";
import { StoryTips } from "./StoryTips";
import type { SequelExercise, SequelPage, SequelPanel } from "./sequel-content";
import { sequelBalloonPrints, sequelSpeechBeats, sequelSpeechSplit } from "./sequel-balloon-layout";
import { sequelHintSlots, sequelPlacementWithHints, sequelWordBank } from "./sequel-word-bank";
import { sequelWordTranslation } from "./sequel-word-translations";
import { DubbedText } from "./ReadAlongText";

const balloonId = "first-day-sequel-balloon";

const balloonPrints = {
  left: {
    desktop: { mouth: [.29, .33], headTop: .025, oval: [.53, .115, 482, 104] },
    portrait: { mouth: [.23, .43], headTop: .075, oval: [.62, .113, 238, 64] },
  },
  center: {
    desktop: { mouth: [.50, .31], headTop: .025, oval: [.65, .115, 482, 104] },
    portrait: { mouth: [.49, .39], headTop: .075, oval: [.50, .133, 260, 64] },
  },
  right: {
    desktop: { mouth: [.75, .31], headTop: .025, oval: [.76, .115, 482, 104] },
    portrait: { mouth: [.77, .39], headTop: .075, oval: [.36, .113, 238, 64] },
  },
} satisfies Record<string, BalloonPrint>;

function artId(art: PartTwoArt) {
  return art.image.src.split("/").at(-1)?.replace(/\.webp$/, "") ?? "";
}

function printFor(art: PartTwoArt, speaker: string | undefined, portraitFocus?: SequelPanel["portraitFocus"]) {
  const focus = portraitFocus ?? (speaker === "Rafael" ? "right" : speaker === "Ana" ? "left" : "center");
  return sequelBalloonPrints[artId(art)] ?? balloonPrints[focus];
}

function SpokenLine({ panel, tracks }: { panel: SequelPanel; tracks?: readonly FirstDayVoiceClip[] }) {
  const { line } = panel;
  if (!line) return null;
  const id = artId(panel.art);
  const parts = sequelSpeechBeats[id];
  return (parts ?? [line]).map((part, index) => <div key={part.en} data-fd-dialogue-beat=""
    className="fd1-bubble-body fd-sequel-spoken">
    {index === 0 && <small className={parts ? "sr-only" : undefined}>{line.speaker}</small>}
    <b className="fd1-spoken-line" lang="en"><DubbedText track={tracks?.[index]} text={part.en} glossary/></b>
    <span className="fd1-translation" lang="pt-BR">{part.pt}</span>
  </div>);
}

function ArtOnly({ art }: { art: PartTwoArt }) {
  return <div className="fd-scene fd1-scene fd-sequel-art-only"><StudyArt {...art}/></div>;
}

function CheckActions({ canUndo, ready, onUndo, onCheck }: {
  canUndo: boolean;
  ready: boolean;
  onUndo: () => void;
  onCheck: () => void;
}) {
  const { cancel } = useLessonDrag();
  return <div className="fd1-check-actions">
    <button type="button" disabled={!canUndo} onClick={() => { cancel(); onUndo(); }}>Desfazer</button>
    <button type="button" disabled={!ready} onClick={() => { cancel(); onCheck(); }}>
      Conferir
    </button>
  </div>;
}

function Exercise({ panel, exercise, portrait, placed: savedWords, guided, prompt, onEdit, onSolve, cue }: {
  panel: SequelPanel;
  exercise: SequelExercise;
  portrait: boolean;
  placed: readonly number[];
  guided: boolean;
  prompt?: FirstDayVoiceClip;
  onEdit: (placed: readonly number[]) => void;
  onSolve: () => void;
  cue: (sound: LessonSoundCue) => void;
}) {
  const choose = exercise.mode === "choose";
  const { cloze, scene: exerciseScene, pictureFirst } = exercise;
  const [wrong, setWrong] = useState(() => choose && savedWords.length > 0 && savedWords[0] !== exercise.solution.en[0]);
  const { words, order: answer } = choose ? { words: exercise.bank.en, order: exercise.solution.en }
    : sequelWordBank(exercise.bank.en, exercise.solution.en);
  const art = exerciseScene?.art ?? panel.art;
  const speaker = exerciseScene?.speaker ?? panel.line?.speaker ?? "Rafael";
  const placement = printFor(art, speaker, exerciseScene ? undefined : panel.portraitFocus);
  const instruction = exercise.instruction;
  const spokenWords = answer.map(index => words[index]);
  const original = spokenWords.join(" ");
  const splitAt = sequelSpeechSplit(artId(art), "en", exerciseScene ? undefined : panel.line?.en, spokenWords);
  const split = splitAt > 0 && splitAt < answer.length;
  const speechEnds = split ? [splitAt, answer.length] : [answer.length];
  const hints = exercise.prefilled ? new Set(exercise.prefilled.en) : sequelHintSlots(speechEnds);
  const placed = sequelPlacementWithHints(savedWords, answer, hints);
  let lastEnteredSlot = placed.length - 1;
  while (hints.has(lastEnteredSlot)) lastEnteredSlot--;
  const hasEnteredWords = lastEnteredSlot >= 0;
  const activeBeat = split && placed.length >= splitAt ? 1 : 0;
  const activeStart = speechEnds[activeBeat - 1] ?? 0;
  const activeWords = !choose && !guided && !split
    ? words.flatMap((_, index) => answer.some((word, slot) => word === index && hints.has(slot)) ? [] : [index])
    : answer.slice(activeStart, speechEnds[activeBeat]).filter((_, slot) => !hints.has(activeStart + slot));
  const pieces = words.flatMap((word, index) => choose || activeWords.includes(index) ? [{ word, index }] : []);
  const mistakeAt = placed.findIndex((index, slot) => words[index] !== words[answer[slot]]);
  const correctCount = mistakeAt < 0 ? placed.length : mistakeAt;

  function edit(next: readonly number[]) {
    setWrong(false);
    onEdit(next);
  }

  function check(indices: readonly number[]) {
    const correct = indices.length === answer.length && indices.every((index, slot) => words[index] === words[answer[slot]]);
    setWrong(!correct);
    cue(correct ? "success" : "retry");
    if (correct) onSolve();
  }

  function select(index: number) {
    onEdit([index]);
    check([index]);
  }

  function place(value: string) {
    const index = Number(value);
    if (!activeWords.includes(index) || placed.includes(index) || placed.length === answer.length) return;
    if (guided && words[index] !== words[answer[placed.length]]) {
      setWrong(true);
      cue("retry");
      return;
    }
    const next = sequelPlacementWithHints([...placed, index], answer, hints);
    if (guided && next.length === answer.length) {
      check(next);
    } else {
      edit(next);
      cue("place");
    }
  }

  const guidance = wrong ? "Tente outra opção." : choose ? "" : "Arraste as palavras para o balão.";

  const scene = <section className="fd1-story fd-sequel-story" data-exercise="" data-picture-first={pictureFirst || undefined} aria-label={instruction}>
      {choose ? (!pictureFirst && (cloze || exerciseScene)
        ? <StoryPanel page={{ id: art.image.src, ...art }} portrait={portrait} placement={placement} variant="exercise">
          <div className="fd1-bubble-body fd-sequel-spoken">
            <small>{speaker}</small>
            <span className="fd1-slots fd-sequel-cloze" lang="en">
              {cloze?.before && <b>{cloze.before}</b>}
              <i aria-hidden="true"/>
              <span className="sr-only" lang="pt-BR">lacuna</span>
              {cloze && <b>{cloze.after}</b>}
            </span>
          </div>
        </StoryPanel>
        : <ArtOnly art={art}/>) : <StoryPanel page={{ id: art.image.src, ...art }} portrait={portrait} placement={placement}
        variant="exercise" expanded={hasEnteredWords}>
        {speechEnds.map((end, beat) => {
          const start = speechEnds[beat - 1] ?? 0;
          const active = activeBeat === beat && placed.length < answer.length;
          const phrase = placed.slice(start, end).map(index => words[index]).join(" ");
          const translation = hasEnteredWords ? sequelWordTranslation(original, "en", Math.min(end, correctCount), start) : "";
          const label = `Balão de ${speaker}${split ? `. Parte ${beat + 1} de 2` : ""}${phrase ? `. ${phrase}` : ""}`;
          const slots = <>
            {!split && <small>{speaker}</small>}
            <span className="fd1-slots" lang="en">
              {answer.slice(start, end).map((_, index) => {
                const slot = start + index;
                if (hints.has(slot)) return <b className="fd-sequel-prefilled" key={slot}>{words[answer[slot]]}</b>;
                return slot < placed.length ? <b key={slot}>{words[placed[slot]]}</b>
                  : <i key={slot} data-lesson-drop-anchor={slot === placed.length ? "" : undefined} aria-hidden="true"/>;
              })}
            </span>
            {translation && <span className="fd1-translation" lang="pt-BR" aria-live="polite">{translation}</span>}
          </>;
          return <div key={start} data-fd-dialogue-beat="" data-fd-active-beat={split && active ? "" : undefined}>
            {active ? <DropTarget id={balloonId} accept={["word"]} className="fd1-bubble-body fd-sequel-spoken"
              label={label}>{slots}</DropTarget>
              : <div className="fd1-bubble-body fd-sequel-spoken">{slots}</div>}
          </div>;
        })}
      </StoryPanel>}
      <fieldset className="fd-sequel-exercise">
        <legend lang="pt-BR"><DubbedText track={prompt} text={instruction}/></legend>
        <div className="fd1-words fd-sequel-choices" data-choice={choose || undefined} data-cloze={cloze ? "" : undefined} lang="en">
          {pieces.map(({ word, index }) => choose
            ? <button key={index} className="fd1-word" type="button" onClick={() => select(index)}>{word}</button>
            : <DragSource key={index} className={guided && index === answer[placed.length]
            ? "fd1-word fd1-word-next" : "fd1-word"}
            item={{ id: `sequel-word-${index}`, kind: "word", value: String(index), label: word }}
            disabled={placed.includes(index) || placed.length === answer.length}>{word}</DragSource>)}
        </div>
        <div className="fd-sequel-feedback" lang="pt-BR">
          <span role="status">{guidance}</span>
          {!choose && !guided && <CheckActions canUndo={hasEnteredWords} ready={placed.length === answer.length}
            onUndo={() => edit(placed.slice(0, lastEnteredSlot))} onCheck={() => check(placed)}/>}
        </div>
      </fieldset>
    </section>;

  return choose ? scene : <LessonDragProvider onDrop={item => place(item.value)} animatePlacement>{scene}</LessonDragProvider>;
}

export function SequelMoment({ page, portrait, frame, exercise, count, attempt, onEdit, onSolve, cue }: {
  page: SequelPage;
  portrait: boolean;
  frame: number;
  exercise: SequelExercise | undefined;
  count: number;
  attempt: ChallengeAttempt | undefined;
  onEdit: (placed: readonly number[]) => void;
  onSolve: () => void;
  cue: (sound: LessonSoundCue) => void;
}) {
  const audio = dubPage(page.id);
  if (page.kind === "Tirinha") return <ComicStrip page={page}/>;
  if (page.kind === "Explicação") return <section className="fd-rule fd1-rule" aria-label={page.title}>
    {page.pieces && <RuleFormula pieces={page.pieces} vocabularyLabel={page.vocabularyLabel}/>}
    <div className="fd1-rule-examples" data-panel-count={page.examples.length}>
      {page.examples.map((example, index) => <figure className="fd1-study-panel" key={example.line.en}>
        <StudyArt {...example.art} strip/>
        <figcaption className="fd1-study-caption">
          {example.context && <small className="fd1-rule-context" lang="pt-BR">{example.context}</small>}
          <b className="fd1-study-line" lang="en"><StudyWords text={example.line.en} focus={example.focus} track={audio?.study?.[index * 2]}/></b>
          <span className="fd1-study-translation" lang="pt-BR">{example.line.pt}</span>
          {example.explanation && <p className="fd1-rule-note" lang="pt-BR">
            <DubbedText track={audio?.study?.[index * 2 + 1]} text={example.explanation}/>
          </p>}
        </figcaption>
      </figure>)}
    </div>
  </section>;

  const panel: SequelPanel = page.kind === "História" ? page.panels[frame] : page.closing?.[frame] ?? { art: page.art };
  const frameAudio = audio?.frames?.[frame];
  if (exercise) return <Exercise key={count} panel={panel} portrait={portrait} exercise={exercise}
    guided={page.kind === "História"}
    prompt={page.kind === "Desafio" ? audio?.rounds?.[count]?.prompt?.[0] : frameAudio?.intro?.[0]}
    placed={attempt?.language === "en" ? attempt.placed : []} onEdit={onEdit} onSolve={onSolve} cue={cue}/>;

  const tip = page.kind === "História" ? page.tip : undefined;
  return <section className="fd1-story fd-sequel-story" data-story-tip={tip ? "" : undefined} aria-label={page.title}>
    {panel.line ? <StoryPanel page={{ id: panel.art.image.src, ...panel.art }} portrait={portrait}
      placement={printFor(panel.art, panel.line.speaker, panel.portraitFocus)} variant="dialogue">
      <SpokenLine panel={panel} tracks={frameAudio?.answer ?? frameAudio?.intro ?? audio?.intro.slice(1)}/>
    </StoryPanel> : <ArtOnly art={panel.art}/>}
    {tip && <StoryTips tip={tip} tracks={frameAudio?.after}/>}
    {page.kind === "Desafio" && (!page.closing || frame === page.closing.length - 1) &&
      <output className="fd-sequel-confirmation" role="status" lang="pt-BR">
        <DubbedText track={audio?.complete?.[0]} text={page.confirmation}/>
      </output>}
  </section>;
}
