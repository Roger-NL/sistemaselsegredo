"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { Fragment, useContext, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { ArrowLeft, ArrowRight, Check, GripVertical, ArrowUp, ListMusic, Lock, LockOpen, MoreHorizontal, Pause, RotateCcw, Volume2, X } from "lucide-react";
import { Brand } from "@/components/ui/Brand";
import { FirstDayForwardButton } from "./FirstDayForwardButton";
import { COMIC_LESSON_STYLE } from "../first-encounters/lesson-comic-theme";
import { DragSource, DropTarget, LessonDragProvider } from "../first-encounters/LessonDrag";
import { createLessonSoundsEngine } from "../first-encounters/lesson-sounds";
import type { LessonSoundCue } from "../first-encounters/lesson-sounds";
import { useLessonSounds } from "../first-encounters/useLessonSounds";
import { art, cleanReadingMedia, partOnePortraitMedia, coverSources, firstDayPartCount, pages, usesCleanReading } from "./content";
import type { ChallengePage, CharacterReply, ExamplesPage, GuidedPage, ReactionPage, RulePage, WordSequence } from "./content";
import { prologue, prologueOrder, type PrologueStep } from "./prologue";
import { EnglishWords, MeaningContext, meaningOf } from "./WordMeaning";
import { PartTwoMoment, StudyArt } from "./PartTwoMoment";
import { SequelMoment } from "./SequelMoment";
import { getSequelSteps } from "./sequel-content";
import { ChapterOpening, LessonEnding } from "./PartTwoOpening";
import { FirstDayRouteMenu } from "./FirstDayRouteMenu";
import { activeFirstDayRouteId, firstDayFolio, firstDayTotalFolios, type FirstDayRouteState } from "./first-day-route";
import type { FirstDayAccountReading } from "./first-day-account";
import { useFirstDayStore } from "./first-day-account-store";
import { createFirstDayRoutePreview } from "./first-day-route-preview";
import { FirstDayAudioChoice } from "./FirstDayAudioChoice";
import { FirstDayProgressReset } from "./FirstDayProgressReset";
import { FirstDayReadingConflict } from "./FirstDayReadingConflict";
import { FirstDayIllustration } from "./FirstDayIllustration";
import { ChallengeControls } from "./ChallengeControls";
import { FirstDragTutorial, StoryPanel } from "./StoryPanel";
import { StoryTips } from "./StoryTips";
import { DubbedText, ReadAlongContext, ReadAlongText } from "./ReadAlongText";
import { createFirstDayArtCache } from "./first-day-art";
import { dubChapter, dubEnding, dubPage, dubTutorial, dubTutorialActions } from "./first-day-dub";
import { chapterOpeningAt, resetFirstDayProgress, type ChallengeAttempt, type ComicChapter, type FirstDayProgress, type FirstDayResetTarget } from "./first-day-progress";
import { capturePanel, curlPanel, getTurnPanel, type PanelCapture } from "./page-curl";
import { arrivalNarration, coverCopy, coverNarration, dialogue, FIRST_DAY_AUDIO_RATE, seatedNarration, narration, wordVoices } from "./narration";
import type { DialogueClip, FirstDayVoiceClip, NarrationClip, StudyDialogueClip } from "./narration";
import { useFirstDayNarration } from "./useFirstDayNarration";
import { useFirstDayPaperSound } from "./useFirstDayPaperSound";
import { useFirstDayPullToRefresh } from "./useFirstDayPullToRefresh";
import "../first-encounters/lesson-one.css";
import "../first-encounters/lesson-comic-theme.css";
import "./first-day.css";
import "./first-day-desktop.css";
import "./first-day-spacing.css";
import "./first-day-spread.css";
import "./first-day-clean-reading.css";
import "./first-day-clean-reactions.css";
import "./first-day-clean-examples.css";
import "./first-day-clean-rule.css";
import "./first-day-clean-challenge.css";
import "./first-day-mobile-cover.css";
import "./first-day-turn.css";
import "./first-day-part-one.css";
import "./first-day-part-one-study.css";
import "./first-day-part-one-story.css";
import "./first-day-tutorial.css";
import "./part-two.css";
import "./first-day-sequel.css";
import "./first-day-challenge-theme.css";
import "./first-day-frame.css";
import "./first-day-reading-palette.css";
import "./first-day-bookend-palette.css";

const previewSounds = createLessonSoundsEngine({ getStorage: () => undefined, playbackRate: FIRST_DAY_AUDIO_RATE });
const bubbleTarget = "first-day-bubble";
const artworkTurnWait = 1500;
type VoicePlayer = Pick<ReturnType<typeof useFirstDayNarration>, "playing" | "play" | "stop">;

function wordCount(text: string) {
  return text.match(/\S+/g)?.length ?? 0;
}

function shouldWaitForSpeech(progress: FirstDayProgress, pageId?: string) {
  return !progress.demoCompleted && (!pageId || !progress.readPages?.includes(pageId));
}

function pageNarration(page: (typeof pages)[number] | undefined): readonly NarrationClip[] {
  if (page?.part !== 1) return [];
  switch (page?.kind) {
    case "Ação": return page.scene === "intro" ? seatedNarration : arrivalNarration;
    case "Reação": return [page.narration];
    case "Tirinha":
    case "Explicação": return [page.narration];
    case "Desafio": return [page.instruction];
    default: return [];
  }
}

function sceneAudio(page: (typeof pages)[number] | undefined): readonly FirstDayVoiceClip[] {
  const clips = pageNarration(page);
  return page?.kind === "Reação" ? [...clips, page.reply.voice] : clips;
}

function dubbedSceneAudio(page: (typeof pages)[number] | undefined, count = 0, frame = 0,
  attempt?: ChallengeAttempt): readonly FirstDayVoiceClip[] {
  const dub = page && dubPage(page.id);
  if (!dub || !page) return sceneAudio(page);

  if (page.part === 1) {
    if (page.kind === "Ação" && count >= page.words.length) return [...pageNarration(page), page.voice];
    if (page.kind === "Desafio" && attempt?.result === "correct") return [...dub.intro, page.voice, page.reply.voice];
    return [...dub.intro, ...(dub.study ?? [])];
  }

  if (page.kind === "Desafio") {
    const sequel = "edition" in page;
    const round = sequel ? count : attempt?.round ?? 0;
    const solved = sequel ? round >= page.exercises.length : attempt?.result === "correct";
    if (solved) return sequel
      ? [...(dub.rounds?.[round - 1]?.answer ?? []), ...(dub.complete ?? [])]
      : [...(dub.rounds?.[0]?.answer ?? []), ...(dub.rounds?.[round]?.prompt?.slice(0, -1) ?? []),
        ...(dub.rounds?.[round]?.answer ?? []), ...(dub.complete ?? [])];
    return [...(round === 0 ? dub.intro : []), ...(dub.rounds?.[round]?.prompt ?? [])];
  }

  if (page.kind === "História") {
    const steps = getSequelSteps(page);
    const currentFrame = Math.min(frame, steps[count]?.panelIndex ?? page.panels.length - 1);
    const clip = dub.frames?.[currentFrame];
    const step = steps.findIndex(item => item.panelIndex === currentFrame);
    return [...(currentFrame === 0 ? dub.intro : []), ...(clip?.intro ?? []),
      ...(step < count ? [...(clip?.answer ?? []), ...(clip?.after ?? [])] : [])];
  }

  if (page.kind === "Ação") {
    const clip = dub.frames?.[0];
    return count >= page.words.length ? [...dub.intro.slice(0, 1), ...(clip?.answer ?? []), ...(clip?.after ?? [])]
      : [...dub.intro, ...(clip?.intro ?? [])];
  }

  return [...dub.intro, ...(dub.study ?? [])];
}

function readCleanReadingMedia() {
  return window.matchMedia(cleanReadingMedia).matches;
}

function subscribeToCleanReadingMedia(listener: () => void) {
  const media = window.matchMedia(cleanReadingMedia);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

function readPartOnePortrait() {
  return window.matchMedia(partOnePortraitMedia).matches;
}

function subscribeToPartOnePortrait(listener: () => void) {
  const media = window.matchMedia(partOnePortraitMedia);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

function NarrationButton({ clips, player, mode = "narration" }: {
  clips: readonly FirstDayVoiceClip[];
  player: VoicePlayer;
  mode?: "narration" | "page" | "examples";
}) {
  const playing = mode === "page" ? player.playing !== null : clips.some(clip => clip === player.playing);
  const label = mode === "page" ? (playing ? "Parar áudio" : "Ouvir esta página")
    : mode === "examples" ? (playing ? "Parar exemplos" : "Ouvir exemplos")
      : (playing ? "Parar narração" : "Ouvir narração em português");
  const Icon = playing ? Pause : mode === "examples" ? ListMusic : Volume2;
  return <button type="button" className="fd-narration-control" aria-label={label} aria-pressed={playing}
    title={label}
    onClick={() => playing ? player.stop() : player.play(clips)}>
    <Icon size={17} aria-hidden="true" />
  </button>;
}

function SpeakButton({ clip, player, className, children, descriptionId }: {
  clip: DialogueClip;
  player: VoicePlayer;
  className: string;
  children: ReactNode;
  descriptionId?: string;
}) {
  const playing = player.playing === clip;
  const label = playing ? "Parar fala" : "Ouvir fala";
  return <div className={className}>{children}<button type="button" className="fd-inline-listen" aria-pressed={playing}
    aria-label={`${label}: ${dialogue[clip].text}`} aria-describedby={descriptionId}
    title={label} onClick={() => playing ? player.stop() : player.play([clip])}>
    <span aria-hidden="true">
      {playing ? <Pause size={12} aria-hidden="true" /> : <Volume2 size={12} aria-hidden="true" />}
    </span>
  </button></div>;
}

function BilingualDialogue({ clip, translation }: { clip: DialogueClip; translation: string }) {
  const translationTrack = clip === "challenge-door" ? "door-answer-pt" : `${clip}-pt` as const;
  return <>
    <b className="fd1-spoken-line" lang="en"><ReadAlongText track={clip} text={dialogue[clip].text} glossary/></b>
    <span className="fd1-translation" lang="pt-BR"><ReadAlongText track={translationTrack} text={translation}/></span>
  </>;
}

function ReplyBalloon({ reply, player }: { reply: CharacterReply; player?: VoicePlayer }) {
  const line = <BilingualDialogue clip={reply.voice} translation={reply.translation}/>;
  return player ? <SpeakButton clip={reply.voice} player={player} className="fd1-bubble-body">{line}</SpeakButton>
    : <div className="fd1-bubble-body" role="group" aria-label={`Resposta de ${reply.speaker}`}>{line}</div>;
}

function ReactionMoment({ page, voice, cleanReading }: { page: ReactionPage; voice?: VoicePlayer; cleanReading: boolean }) {
  return <section className="fd1-story" data-kind="reaction" aria-label={page.title}>
    <StoryPanel page={page} portrait={cleanReading}><ReplyBalloon reply={page.reply} player={voice} /></StoryPanel>
    {page.tip && <StoryTips tip={page.tip}/>}
  </section>;
}

function WordStrip({ words, order, placed, nextWord }: WordSequence & {
  placed: readonly number[];
  nextWord?: number;
}) {
  const show = useContext(MeaningContext);
  return <div className="fd1-words" role="group" aria-label="Faixa de palavras" lang="en">
    {order.map(index => <DragSource key={index}
      item={{ id: `word-${index}`, kind: "word", value: String(index), label: words[index] }}
      onClick={() => show(words[index])} disabled={placed.includes(index)} className={index === nextWord ? "fd1-word fd1-word-next" : "fd1-word"}>
      <ReadAlongText track={wordVoices[words[index]]} text={words[index]}/>
    </DragSource>)}
  </div>;
}

function LearnerBalloon({ words, placed, translation, complete, locked = complete, clip, player }: {
  words: readonly string[];
  placed: readonly number[];
  translation?: string;
  complete: boolean;
  locked?: boolean;
  clip: DialogueClip;
  player?: VoicePlayer;
}) {
  const phrase = placed.map(index => words[index]).join(" ");
  if (complete) {
    const line = <BilingualDialogue clip={clip} translation={translation ?? ""}/>;
    return player ? <SpeakButton clip={clip} player={player} className="fd1-bubble-body">{line}</SpeakButton>
      : <div className="fd1-bubble-body" role="status">{line}</div>;
  }
  return <DropTarget id={bubbleTarget} accept={["word"]} disabled={locked} className="fd1-bubble-body"
    label={phrase ? `Seu balão. Colocar palavra. Montagem até agora: ${phrase}` : "Seu balão. Colocar palavra"}>
    <span className="fd1-slots" lang="en">{words.map((word, slot) =>
      slot < placed.length ? <b key={word}><EnglishWords text={words[placed[slot]]}/></b> : <i key={word} aria-hidden="true" />)}</span>
    {translation && <span className="fd1-translation" lang="pt-BR" aria-live="polite">{translation}</span>}
  </DropTarget>;
}

function GuidedMoment({ page, count, onPlace, cue, narrator, audioEnabled, cleanReading }: {
  page: GuidedPage;
  count: number;
  onPlace: (count: number) => void;
  cue: (sound: LessonSoundCue) => void;
  narrator: VoicePlayer;
  audioEnabled: boolean;
  cleanReading: boolean;
}) {
  const [mistake, setMistake] = useState(false);
  const placed = page.words.slice(0, count).map((_, index) => index);
  const done = count === page.words.length;
  const first = page.scene === "sit";

  function place(value: string) {
    if (done) return;
    if (Number(value) !== count) {
      setMistake(true);
      cue("retry");
      return;
    }
    const next = count + 1;
    setMistake(false);
    onPlace(next);
    if (!narrator.playing && !(audioEnabled && next === page.words.length)) {
      cue(next === page.words.length ? "success" : "place");
    }
  }

  return <LessonDragProvider onDrop={item => place(item.value)}
    onSelect={audioEnabled ? item => narrator.play([wordVoices[page.words[Number(item.value)]]]) : undefined}>
    <section className="fd1-story" data-kind="guided" data-complete={done} aria-label="Montagem guiada">
      <StoryPanel page={page} portrait={cleanReading} expanded={count > 0}>
        <LearnerBalloon words={page.words} placed={placed} translation={page.translations[count]} complete={done}
          clip={page.voice} player={audioEnabled ? narrator : undefined} />
      </StoryPanel>
      {done ? <div className="fd1-story-strip fd1-finished" role="status">Continue quando quiser.</div>
        : <div className="fd1-story-strip fd1-guided-controls">
          {(first || mistake) && <p className="fd1-guidance" aria-live="polite">{mistake
            ? "Tente a peça destacada." : "Arraste a peça destacada ou toque nela e depois no balão."}</p>}
          <WordStrip words={page.words} order={page.order} placed={placed} nextWord={count} />
        </div>}
      {first && count === 0 && !mistake && <FirstDragTutorial />}
    </section>
  </LessonDragProvider>;
}

function StudyCaption({ clip, translation, voice, children }: {
  clip: StudyDialogueClip; translation: string; voice?: VoicePlayer; children: ReactNode;
}) {
  const translationId = `fd-study-translation-${clip}`;
  const copy = <>
    <span className="fd1-study-line" lang="en">{children}</span>
    <span className="fd1-study-translation" id={translationId} lang="pt-BR">
      <ReadAlongText track={`${clip}-pt`} text={translation}/>
    </span>
  </>;
  return voice ? <SpeakButton className="fd1-study-caption" player={voice} clip={clip} descriptionId={translationId}>
    {copy}
  </SpeakButton> : <div className="fd1-study-caption">{copy}</div>;
}

function ExamplesMoment({ page, voice }: { page: ExamplesPage; voice?: VoicePlayer }) {
  return <section className="fd-examples fd1-strip" aria-label="Pedidos em três situações">
    {page.panels.map(panel => <figure className="fd1-study-panel" key={panel.voice}>
      <StudyArt image={panel.image} portraitImage={panel.portraitImage} />
      <figcaption>
        <span className="fd1-study-label">{panel.context}</span>
        <StudyCaption clip={panel.voice} voice={voice} translation={panel.translation}>
          <ReadAlongText track={panel.voice} text={panel.line} glossary/>
        </StudyCaption>
      </figcaption>
    </figure>)}
  </section>;
}

function RuleMoment({ page, voice }: { page: RulePage; voice?: VoicePlayer }) {
  return <section className="fd-rule fd1-rule" aria-label="Estrutura do pedido de permissão">
    <ul className="fd1-rule-formula" aria-label="Partes da frase">
      {page.pieces.map((piece, index) => <Fragment key={piece.line}>
        {index > 0 && <li className="fd1-rule-plus" aria-hidden="true">+</li>}
        <li className="fd1-rule-piece" data-tone={piece.tone}>
          {piece.tone === "verb" ? <b lang="pt-BR">{piece.line}</b>
            : <b lang="en"><EnglishWords text={piece.line}/></b>}
          <span lang="pt-BR">{piece.meaning}</span>
        </li>
      </Fragment>)}
    </ul>
    <ol className="fd1-rule-examples" aria-label="Estrutura em dois pedidos">
      {page.examples.map(example => <li key={example.voice} className="fd1-study-panel">
        <StudyArt image={example.image} portraitImage={example.portraitImage} />
        <StudyCaption clip={example.voice} voice={voice} translation={example.translation}>
          {example.tokens.map((token, index) => <Fragment key={token.line}>
            {index > 0 && " "}<strong data-tone={token.tone}>
              <ReadAlongText track={example.voice} text={token.line} offset={index} glossary/>
            </strong>
          </Fragment>)}
        </StudyCaption>
      </li>)}
    </ol>
  </section>;
}

const emptyAttempt: ChallengeAttempt = { placed: [] };

function ChallengeReply({ reply, player }: { reply: CharacterReply; player?: VoicePlayer }) {
  const line = <BilingualDialogue clip={reply.voice} translation={reply.translation}/>;

  return <section className="fd1-story-strip fd1-door-reply" aria-labelledby="fd-door-reply-speaker">
    <div className="fd1-door-reply-label">
      <strong id="fd-door-reply-speaker">{reply.speaker}</strong>
      <span role="status"><Check size={15} aria-hidden="true"/> Você acertou!</span>
    </div>
    {player ? <SpeakButton className="fd1-door-reply-line" player={player} clip={reply.voice}
      descriptionId="fd-door-reply-speaker">{line}</SpeakButton>
      : <div className="fd1-door-reply-line">{line}</div>}
  </section>;
}

function ChallengeMoment({ page, attempt, onAttempt, cue, voice, cleanReading }: {
  page: ChallengePage;
  attempt: ChallengeAttempt;
  onAttempt: (attempt: ChallengeAttempt) => void;
  cue: (sound: LessonSoundCue) => void;
  voice?: VoicePlayer;
  cleanReading: boolean;
}) {
  const { placed, result } = attempt;
  const full = placed.length === page.words.length;
  const solved = result === "correct";
  const firstMistake = placed.findIndex((index, slot) => index !== slot);
  const prefixLength = firstMistake < 0 ? placed.length : firstMistake;
  function place(value: string) {
    const index = Number(value);
    if (full || placed.includes(index)) return;
    onAttempt({ placed: [...placed, index] });
    cue("place");
  }

  function check() {
    if (!full) return;
    const correct = firstMistake < 0;
    onAttempt({ placed, result: correct ? "correct" : "incorrect" });
    if (!correct || !voice) cue(correct ? "success" : "retry");
  }

  return <LessonDragProvider onDrop={item => place(item.value)}
    onSelect={voice ? item => voice.play([wordVoices[page.words[Number(item.value)]]]) : undefined}>
    <section className="fd1-story" data-kind="challenge" data-complete={solved} aria-label="Pedido sem pistas">
      <StoryPanel page={page} portrait={cleanReading} expanded={placed.length > 0}>
        <LearnerBalloon words={page.words} placed={placed} complete={solved} locked={full}
          translation={page.translations[prefixLength]} clip={page.voice} player={voice} />
      </StoryPanel>
      {solved ? <ChallengeReply reply={page.reply} player={voice} />
        : <div className="fd1-story-strip fd1-challenge-controls">
          <p className="fd1-guidance" role="status" data-result={result}>{result === "incorrect"
            ? "Comece pelo pedido, depois a ação. Limpe e tente de novo." : "Monte a frase e toque em Conferir."}</p>
          <WordStrip words={page.words} order={page.order} placed={placed} />
          <ChallengeControls ready={full && !result} canEdit={placed.length > 0}
            hint={{ piece: !full ? `word-${placed.length}` : undefined, needsUndo: firstMistake >= 0 }}
            onUndo={() => onAttempt({ placed: placed.slice(0, -1) })}
            onClear={() => onAttempt(emptyAttempt)} onCheck={check}/>
        </div>}
    </section>
  </LessonDragProvider>;
}

export function FirstDay({ accountReading, canUseDevMode = false }: { accountReading?: FirstDayAccountReading; canUseDevMode?: boolean }) {
  const router = useRouter();
  const savedProgress = useFirstDayStore(accountReading);
  const [preview, setPreview] = useState<ReturnType<typeof createFirstDayRoutePreview> | null>(null);
  const progress = preview ?? savedProgress;
  const [routeVisit, setRouteVisit] = useState(0);
  const originalTutorial = useRef<{ step: PrologueStep | null; count: number; word: string }>({ step: null, count: 0, word: "" });
  const [imageCache] = useState(createFirstDayArtCache);
  const [artStatus, setArtStatus] = useState<"loading" | null>(null);
  const navigationRequest = useRef({ id: 0 });
  const reading = useSyncExternalStore(
    progress.subscribe, progress.getSnapshot, progress.getServerSnapshot,
  );
  const { position: savedPosition, chapterOpening, lessonFinished, counts, attempts, frames, sound } = reading;
  const [unlockingChallenge, setUnlockingChallenge] = useState(false);
  const position = Math.max(0, savedPosition);
  const page = pages[position - 1];
  const portraitReading = useSyncExternalStore(subscribeToCleanReadingMedia, readCleanReadingMedia, () => false);
  const menu = useRef<HTMLDialogElement>(null);
  const [devMode, setDevMode] = useState(false);
  const devModeEnabled = canUseDevMode && devMode;
  const [tutorial, setTutorial] = useState<PrologueStep | null>(null);
  const [lookedUp, setLookedUp] = useState("");
  const [practiceCount, setPracticeCount] = useState(0);
  const panel = tutorial ? prologue[tutorial] : null;
  const tutorialIndex = tutorial ? prologueOrder.indexOf(tutorial) : -1;
  const nextTutorialStep = prologueOrder[tutorialIndex + 1];
  const practicePieces = panel?.pieces ?? [];
  const practiced = practiceCount === practicePieces.length;
  const skippingTutorial = devModeEnabled && !practiced;
  const practiceMeaning = tutorial === "drag" && lookedUp === "there!" ? "Em “Hi there!”, o cumprimento inteiro quer dizer “Oi!”." : meaningOf(lookedUp);
  const tutorialAudio = tutorial ? dubTutorial[tutorial] ?? (panel?.audio ? [panel.audio] : []) : [];
  const replayLabel = tutorial === "language" || tutorial === "arrival" ? "Ouvir esta página" : "Ouvir instrução";
  const [changingAudio, setChangingAudio] = useState(false);
  const [resetNotice, setResetNotice] = useState<Exclude<FirstDayResetTarget, "all"> | null>(null);
  const editionPortrait = useSyncExternalStore(subscribeToPartOnePortrait, readPartOnePortrait, () => false);
  const audioMode = useRef<HTMLButtonElement>(null);
  const resetDialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const book = useRef<HTMLElement>(null);
  const turnSheet = useRef<HTMLCanvasElement>(null);
  const cancelTurn = useRef<(() => void) | null>(null);
  const nextTurn = useRef<{ direction: number; source: PanelCapture } | null>(null);
  const paperSound = useFirstDayPaperSound();
  useFirstDayPullToRefresh(book);
  const sounds = useLessonSounds(previewSounds);
  const speech = useFirstDayNarration();
  const narrator: VoicePlayer = { playing: speech.playing, stop: speech.pause, play(clips: readonly FirstDayVoiceClip[], pauseMs?: number) {
    paperSound.stop();
    speech.play(clips, pauseMs);
  } };
  const waitForPageSpeech = shouldWaitForSpeech(reading, tutorial || chapterOpening || lessonFinished ? undefined : page?.id);
  const speechNavigation = {
    gate: sound && waitForPageSpeech && !devModeEnabled ? speech.gate : null,
    resume: speech.resume,
    readProgress: speech.readProgress,
  };
  function playScene(clips: readonly FirstDayVoiceClip[], {
    append = false, adoptCover = false, waitForSpeech = waitForPageSpeech,
  } = {}) {
    if (!clips.length) return;
    paperSound.stop();
    speech.playScene(clips, waitForSpeech, append, adoptCover);
  }
  const initialSpeech = useEffectEvent(() => {
    const entry = progress.getSnapshot();
    if (!entry.sound || entry.position < 0) return;
    const currentPage = pages[entry.position - 1];
    const clips = entry.chapterOpening ? dubChapter[entry.chapterOpening] : entry.lessonFinished ? dubEnding
      : !currentPage ? coverNarration
      : dubbedSceneAudio(currentPage, entry.counts[currentPage.id], entry.frames?.[currentPage.id], entry.attempts[currentPage.id]);
    playScene(clips, {
      adoptCover: !currentPage,
      waitForSpeech: shouldWaitForSpeech(entry, entry.chapterOpening || entry.lessonFinished ? undefined : currentPage?.id),
    });
  });
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => { if (!cancelled) initialSpeech(); });
    return () => { cancelled = true; };
  }, []);

  const sequel = page && "edition" in page ? page : undefined;
  const challengePage = page?.kind === "Desafio";
  const activeChallenge = challengePage && !chapterOpening && !lessonFinished && !tutorial;
  const comic = page && page.part !== 1 && !("edition" in page) ? page : undefined;
  const readingComic = comic ?? sequel;
  const sequelCount = sequel ? counts[sequel.id] ?? 0 : 0;
  const folio = firstDayFolio(position, sequelCount);
  const sequelSteps = sequel ? getSequelSteps(sequel) : [];
  const sequelStep = sequelSteps[sequelCount];
  const sequelPanels = sequel?.kind === "História" ? sequel.panels : sequel?.kind === "Desafio" ? sequel.closing : undefined;
  const lastSequelFrame = Math.max(0, (sequelPanels?.length ?? 1) - 1);
  const sequelFrame = sequel ? Math.min(frames?.[sequel.id] ?? 0, sequelStep?.panelIndex ?? lastSequelFrame) : 0;
  const visibleSequelExercise = sequelStep && (sequelStep.panelIndex ?? 0) === sequelFrame ? sequelStep.exercise : undefined;
  const hasNextFrame = sequelFrame < lastSequelFrame;
  const edition = Boolean(page);
  const mobileHeader = edition ? editionPortrait : portraitReading;
  const cleanReading = editionPortrait && usesCleanReading(page);
  const readingPage = page?.part === 1 && (page.kind === "Tirinha" || page.kind === "Explicação") ? page : undefined;
  const studyPage = (page?.kind === "Tirinha" || page?.kind === "Explicação") && !chapterOpening && !tutorial && !lessonFinished;
  const explanation = studyPage && page.kind === "Explicação";
  const captionClips = pageNarration(page);
  const comicAttempt = comic && attempts[comic.id];
  const visibleAudio = page?.part === 1 ? captionClips
    : dubbedSceneAudio(page, page ? counts[page.id] ?? 0 : 0, sequelFrame, page && attempts[page.id]);
  const examplesAudio = page?.part === 1 ? dubPage(page.id)?.study : undefined;
  const openingAudio = chapterOpening ? dubChapter[chapterOpening] : lessonFinished ? dubEnding : [];
  const comicSolved = comic?.kind === "Desafio" && comicAttempt?.result === "correct"
    && (Boolean(comic.partialRequest) || comicAttempt.round === 1);
  const partTwoReplied = comic?.kind === "Ação" && counts[comic.id] === comic.words.length;
  const partTwoRevealed = comic?.kind === "Desafio" && (comicSolved || comicAttempt?.round === 1);
  const comicCaption = partTwoReplied ? comic.replyCaption
    : partTwoRevealed ? (comicSolved && comic.completeCaption) || comic.revealCaption
    : readingComic?.caption;
  const comicDub = readingComic && dubPage(readingComic.id);
  const comicCaptionTrack = partTwoReplied ? comicDub?.frames?.[0]?.answer?.[1]
    : partTwoRevealed ? comicDub?.rounds?.[1]?.prompt?.[0] : comicDub?.intro[0];
  const caption = comicCaption ?? (readingPage?.kind === "Tirinha" ? readingPage.description : "");
  const explanationLines = readingPage?.kind === "Explicação"
    ? [readingPage.lead, readingPage.detail] : caption.split("\n", 2);
  const readingTrack = readingPage?.narration;
  const chair = page?.part === 1 && page.kind === "Ação" ? page.detail : undefined;
  const forwardLocked = page?.kind === "Ação" ? (counts[page.id] ?? 0) < page.words.length
    : sequel ? Boolean(visibleSequelExercise)
    : page?.part === 1 && page.kind === "Desafio" ? attempts[page.id]?.result !== "correct"
    : comic?.kind === "Desafio" && !comicSolved;
  const skippingActivity = devModeEnabled && forwardLocked;
  const nextChallengeStep = sequel?.kind === "Desafio" ? sequelSteps[sequelCount + 1] : undefined;
  const hasNextChallengeRound = comic?.kind === "Desafio" && comic.rounds.length > 1 && (comicAttempt?.round ?? 0) === 0;
  const blocksForward = forwardLocked && !devModeEnabled;
  const finalChallenge = sequel?.kind === "Desafio" && position === pages.length && !hasNextFrame;
  const nextPart = pages[position]?.part !== page?.part ? pages[position]?.part : undefined;
  const skipLabel = !challengePage ? "Pular atividade" : nextChallengeStep || hasNextChallengeRound ? "Pular pergunta" : "Pular desafio";
  const forwardLabel = skippingActivity ? skipLabel
    : hasNextFrame ? "Próxima" : finalChallenge ? "Concluir aula" : nextPart ? `Ir para a Parte ${nextPart}`
    : challengePage && !cleanReading ? "Continuar a história" : position < pages.length ? "Próxima" : "Voltar à capa";
  const playingCover = narrator.playing === "cover";
  const activeRouteId = activeFirstDayRouteId({
    position, tutorialStep: tutorial, chapter: chapterOpening, finished: lessonFinished,
    count: page && counts[page.id], frame: sequelFrame,
    round: comicAttempt?.round, solved: page && attempts[page.id]?.result === "correct",
  });
  function openMenu() {
    navigationRequest.current.id++;
    setArtStatus(null);
    menu.current?.showModal();
  }
  const leaveLesson = () => { menu.current?.close(); speech.stop(); paperSound.stop(); };

  useLayoutEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("rever") !== "1") return;
    progress.update(current => ({ ...current, position: 0, chapterOpening: undefined, lessonFinished: undefined }));
    url.searchParams.delete("rever");
    window.history.replaceState(window.history.state, "", url);
  }, [progress]);

  useEffect(() => {
    const requests = navigationRequest.current;
    return () => { requests.id++; };
  }, []);
  const artWarmPosition = chapterOpening ? position - 1 : savedPosition;
  useEffect(() => imageCache.warm(artWarmPosition), [imageCache, artWarmPosition, portraitReading, editionPortrait]);
  const warmNextSequelExercise = !chapterOpening && !lessonFinished && !tutorial && Boolean(visibleSequelExercise?.scene);
  useEffect(() => {
    if (warmNextSequelExercise) return imageCache.warmSequelExercise(position, sequelCount + 1);
  }, [imageCache, warmNextSequelExercise, position, sequelCount, editionPortrait]);
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
  }, [savedPosition, chapterOpening, lessonFinished, tutorial, routeVisit]);
  useLayoutEffect(() => {
    for (let node = book.current; node; node = node.parentElement) node.scrollTo?.({ top: 0, behavior: "instant" });
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [position, chapterOpening, lessonFinished, tutorial, routeVisit]);
  useLayoutEffect(() => {
    const turn = nextTurn.current;
    nextTurn.current = null;
    const root = book.current;
    const sheet = turnSheet.current;
    if (!turn || !root || !sheet || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const panel = getTurnPanel(root);
    if (!panel) return;
    const bounds = panel.getBoundingClientRect();
    const origin = root.getBoundingClientRect();
    Object.assign(sheet.style, {
      left: `${bounds.left - origin.left}px`,
      top: `${bounds.top - origin.top}px`,
      width: `${bounds.width}px`,
      height: `${bounds.height}px`,
    });
    cancelTurn.current = curlPanel(sheet, turn.source, turn.direction);
  }, [position, chapterOpening, lessonFinished, sequelFrame]);
  useEffect(() => () => {
    cancelTurn.current?.();
  }, []);

  function exerciseFeedback(effect: LessonSoundCue) {
    if (sound && !narrator.playing) void sounds.play(effect);
  }

  function animateChallengeUnlock() {
    if (activeChallenge && blocksForward && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setUnlockingChallenge(true);
    }
  }

  function prepareTurn(direction: 1 | -1) {
    cancelTurn.current?.();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const source = capturePanel(getTurnPanel(book.current));
    if (source) nextTurn.current = { direction, source };
  }

  function go(next: number, opening?: ComicChapter, finished?: true) {
    navigationRequest.current.id++;
    setArtStatus(null);
    menu.current?.close();
    setLookedUp("");
    setTutorial(null);
    if (next === position && opening === chapterOpening && finished === lessonFinished && !tutorial) return;
    setUnlockingChallenge(false);
    setResetNotice(null);
    speech.stop();
    paperSound.stop();
    prepareTurn(next > position || (next === position && !opening && !lessonFinished) ? 1 : -1);
    const destination = pages[next - 1];
    const clips = opening ? dubChapter[opening] : finished ? dubEnding : next === 0 ? coverNarration
      : dubbedSceneAudio(destination, destination && counts[destination.id],
        next > position ? 0 : destination && frames?.[destination.id], destination && attempts[destination.id]);
    if (sound) playScene(clips, {
      waitForSpeech: shouldWaitForSpeech(progress.getSnapshot(), opening || finished ? undefined : destination?.id),
    });
    if (sound && !document.hidden) {
      paperSound.play(clips.length > 0);
    }
    progress.update(previous => ({
      ...previous, position: next, chapterOpening: opening, lessonFinished: finished,
      ...(tutorial === "arrival" && next === 1 && { tutorialSeen: true }),
      ...(finished && { demoCompleted: true }),
      ...(next > position && destination && "edition" in destination &&
        (destination.kind === "História" || destination.kind === "Desafio" && destination.closing) &&
        { frames: { ...previous.frames, [destination.id]: 0 } }),
    }));

  }

  function openAudioOptions() {
    navigationRequest.current.id++;
    setArtStatus(null);
    speech.stop();
    paperSound.stop();
    setChangingAudio(true);
  }

  function chooseAudio(enabled: boolean) {
    if (enabled) {
      void sounds.unlock();
      paperSound.prepare();
      playScene(coverNarration);
    } else {
      speech.stop();
      paperSound.stop();
    }
    progress.update(previous => ({ ...previous, position: Math.max(0, previous.position), sound: enabled }));
    setChangingAudio(false);
    if (changingAudio) audioMode.current?.focus({ preventScroll: true });
  }

  function openResetOptions(trigger: HTMLButtonElement) {
    navigationRequest.current.id++;
    setArtStatus(null);
    setResetNotice(null);
    trigger.focus({ preventScroll: true });
    resetDialog.current?.showModal();
  }

  function resetReading(target: FirstDayResetTarget) {
    navigationRequest.current.id++;
    speech.stop();
    paperSound.stop();
    function finishReset() {
      if (target === "all") {
        setPreview(null);
        router.replace("/dashboard");
        return;
      }
      if (preview) setPreview(createFirstDayRoutePreview(savedProgress.getSnapshot(), { kind: "cover", position: 0 }));
      setResetNotice(target);
    }
    if ("reset" in savedProgress) return savedProgress.reset(target).then(finishReset);
    savedProgress.update(previous => resetFirstDayProgress(previous, target));
    finishReset();
  }

  function continueAfterArtwork(loading: Promise<boolean[]> | null, request: number, commit: () => void) {
    if (!loading) return commit();
    setArtStatus("loading");
    let turned = false;
    const timeout = window.setTimeout(continueTurn, artworkTurnWait);
    // Let the image keep loading when the reader enters the next page.
    void loading.then(continueTurn, continueTurn);

    function continueTurn() {
      if (turned) return;
      turned = true;
      window.clearTimeout(timeout);
      if (request === navigationRequest.current.id) commit();
    }
  }

  function turnTo(next: number, showOpening = pages[next - 1]?.part !== page?.part) {
    const opening = showOpening ? chapterOpeningAt(next) : undefined;
    menu.current?.close();
    if (next === position && opening === chapterOpening && !lessonFinished && !tutorial) return;
    speech.stop();
    if (sound) paperSound.prepare();
    const request = ++navigationRequest.current.id;
    if (opening) return go(next, opening);
    const destination = pages[next - 1];
    let frame: number | undefined;
    let exercise: number | undefined;
    if (destination && "edition" in destination && (destination.kind === "História" || destination.kind === "Desafio")) {
      const panels = destination.kind === "História" ? destination.panels : destination.closing;
      const lastFrame = Math.max(0, (panels?.length ?? 1) - 1);
      frame = next > position ? 0 : Math.min(frames?.[destination.id] ?? 0, lastFrame);
      if (destination.kind === "Desafio") exercise = counts[destination.id] ?? 0;
    } else if (destination && destination.part !== 1 && !("edition" in destination)) {
      if (destination.kind === "Ação") frame = counts[destination.id] === destination.words.length ? 1 : 0;
      if (destination.kind === "Desafio") frame = attempts[destination.id]?.round ?? 0;
    }
    const loading = imageCache.prepare(next, frame, exercise);
    continueAfterArtwork(next === position && !chapterOpening ? null : loading, request, () => go(next, opening));
  }

  function visitRoute(target: FirstDayRouteState, source = savedProgress.getSnapshot()) {
    const request = ++navigationRequest.current.id;
    const destination = pages[target.position - 1];
    const trial = createFirstDayRoutePreview(source, target);
    const state = trial.getSnapshot();
    const current = destination && state.counts[destination.id];
    const frame = target.kind === "page" ? target.frame : undefined;
    const attempt = destination && state.attempts[destination.id];
    const step = target.kind === "tutorial" ? target.tutorialStep : null;
    menu.current?.close();
    speech.stop();
    paperSound.stop();

    function enter() {
      if (request !== navigationRequest.current.id) return;
      if (!preview) originalTutorial.current = { step: tutorial, count: practiceCount, word: lookedUp };
      cancelTurn.current?.();
      nextTurn.current = null;
      setArtStatus(null);
      setUnlockingChallenge(false);
      setResetNotice(null);
      setLookedUp("");
      setPracticeCount(0);
      setTutorial(step);
      setRouteVisit(visit => visit + 1);
      setPreview(trial);
      const clips = step ? dubTutorial[step] : target.kind === "cover" ? coverNarration
        : target.kind === "ending" ? dubEnding : target.kind === "opening" ? dubChapter[target.chapter]
        : dubbedSceneAudio(destination, current, frame, attempt);
      if (state.sound && clips?.length) playScene(clips, {
        waitForSpeech: shouldWaitForSpeech(state, target.kind === "page" ? destination?.id : undefined),
      });
    }

    let artFrame = frame;
    if (target.kind === "page" && destination?.part === 2) {
      if (destination.kind === "Ação") artFrame = current === destination.words.length ? 1 : 0;
      if (destination.kind === "Desafio") artFrame = destination.partialRequest && target.solved ? 1 : target.round ?? 0;
    }
    const loading = target.kind === "page"
      ? imageCache.prepare(target.position, artFrame, destination?.kind === "Desafio" ? current : undefined) : null;
    continueAfterArtwork(loading, request, enter);
  }

  function advancePage() {
    if (skippingActivity) {
      // Skips belong to the same in-memory preview as the Percurso shortcuts.
      if (nextChallengeStep) {
        visitRoute({ kind: "page", position, count: sequelCount + 1, frame: nextChallengeStep.panelIndex ?? 0 }, reading);
      } else if (hasNextChallengeRound) {
        visitRoute({ kind: "page", position, round: 1 }, reading);
      } else if (hasNextFrame) {
        visitRoute({ kind: "page", position, count: sequelCount + 1, frame: sequelFrame + 1 }, reading);
      } else if (position === pages.length) {
        visitRoute({ kind: "ending", position }, reading);
      } else {
        const next = position + 1;
        const chapter = chapterOpeningAt(next);
        visitRoute(chapter ? { kind: "opening", position: next, chapter } : { kind: "page", position: next }, reading);
      }
    } else if (hasNextFrame) {
      turnSequelFrame(sequelFrame + 1);
    } else if (finalChallenge) {
      go(position, undefined, true);
    } else {
      turnTo(position < pages.length ? position + 1 : 0);
    }
  }

  function resumeReading() {
    navigationRequest.current.id++;
    menu.current?.close();
    speech.stop();
    paperSound.stop();
    cancelTurn.current?.();
    nextTurn.current = null;
    setPreview(null);
    setRouteVisit(visit => visit + 1);
    setArtStatus(null);
    setResetNotice(null);
    setUnlockingChallenge(false);
    const { step, count, word } = originalTutorial.current;
    setLookedUp(word);
    setPracticeCount(count);
    setTutorial(step);
    const saved = savedProgress.getSnapshot();
    if (!saved.sound) return;
    const destination = pages[saved.position - 1];
    const clips = step ? dubTutorial[step] : saved.chapterOpening ? dubChapter[saved.chapterOpening]
      : saved.lessonFinished ? dubEnding : !destination ? coverNarration
      : dubbedSceneAudio(destination, saved.counts[destination.id], saved.frames?.[destination.id], saved.attempts[destination.id]);
    if (clips?.length) playScene(clips, {
      waitForSpeech: shouldWaitForSpeech(saved, step || saved.chapterOpening || saved.lessonFinished ? undefined : destination?.id),
    });
  }

  function turnSequelFrame(next: number) {
    if (!sequel || !sequelPanels?.[next]) return;
    const pageId = sequel.id;
    speech.stop();
    if (sound) paperSound.prepare();
    const request = ++navigationRequest.current.id;
    function commitFrame() {
      if (request !== navigationRequest.current.id) return;
      setArtStatus(null);
      setLookedUp("");
      setUnlockingChallenge(false);
      prepareTurn(next > sequelFrame ? 1 : -1);
      if (sound) {
        const clips = dubbedSceneAudio(sequel, sequelCount, next);
        playScene(clips);
        if (!document.hidden) paperSound.play(clips.length > 0);
      }
      progress.update(previous => ({ ...previous, frames: { ...previous.frames, [pageId]: next } }));
    }
    continueAfterArtwork(imageCache.prepare(position, next), request, commitFrame);
  }

  function turnBack() {
    if (sequelFrame > 0 && !chapterOpening) turnSequelFrame(sequelFrame - 1);
    else if (chapterOpeningAt(position) && !chapterOpening) turnTo(position, true);
    else turnTo(position - 1);
  }

  const readingControls = sound && visibleAudio.length > 0 && <div className="fd1-listen">
    <NarrationButton clips={visibleAudio} player={narrator} mode={page?.part === 1 ? "narration" : "page"}/>
    {examplesAudio && examplesAudio.length > 0 && <NarrationButton clips={examplesAudio} player={narrator} mode="examples"/>}
  </div>;

  function showTutorial(step: PrologueStep) {
    speech.stop();
    paperSound.stop();
    setPracticeCount(0);
    setLookedUp("");
    setTutorial(step);
    const original = prologue[step].audio;
    const clips = dubTutorial[step] ?? (original ? [original] : []);
    if (sound) playScene(clips);
  }

  function advanceTutorial() {
    if (skippingTutorial) {
      visitRoute(nextTutorialStep ? { kind: "tutorial", position: 0, tutorialStep: nextTutorialStep }
        : { kind: "page", position: 1 }, reading);
    } else if (nextTutorialStep) {
      showTutorial(nextTutorialStep);
    } else {
      turnTo(1);
    }
  }

  function renderMoment() {
    if (!page) return null;
    if ("edition" in page) return <SequelMoment key={page.id} page={page}
      portrait={editionPortrait} frame={sequelFrame} exercise={visibleSequelExercise}
      count={sequelCount} attempt={attempts[page.id]} cue={exerciseFeedback}
      onEdit={placed => progress.update(previous => ({
        ...previous,
        attempts: { ...previous.attempts, [page.id]: { placed, language: "en" } },
      }))}
      onSolve={() => {
        const nextStep = sequelSteps[sequelCount + 1];
        if (!nextStep || (nextStep.panelIndex ?? 0) !== sequelFrame) animateChallengeUnlock();
        progress.update(previous => {
          const attempts = { ...previous.attempts };
          delete attempts[page.id];
          return { ...previous, attempts, counts: { ...previous.counts, [page.id]: sequelCount + 1 } };
        });
        const dub = dubPage(page.id);
        const frame = dub?.frames?.[sequelFrame];
        const clips = page.kind === "Desafio"
          ? [...(dub?.rounds?.[sequelCount]?.answer ?? []),
            ...(nextStep ? dub?.rounds?.[sequelCount + 1]?.prompt ?? [] : dub?.complete ?? [])]
          : [...(frame?.answer ?? []), ...(frame?.after ?? [])];
        if (sound) playScene(clips, { append: true });
      }}/>;
    if (page.part !== 1) return <PartTwoMoment key={page.id} page={page} portrait={editionPortrait}
      count={counts[page.id] ?? 0} attempt={attempts[page.id] ?? emptyAttempt} cue={exerciseFeedback}
      onPlace={count => {
        progress.update(previous => ({ ...previous, counts: { ...previous.counts, [page.id]: count } }));
        if (!sound || page.kind !== "Ação" || count !== page.words.length) return;
        const frame = dubPage(page.id)?.frames?.[0];
        const clips = [...(frame?.answer ?? []), ...(frame?.after ?? [])];
        playScene(clips, { append: true });
      }}
      onAttempt={attempt => {
        if (attempt.result === "correct") animateChallengeUnlock();
        progress.update(previous => ({ ...previous, attempts: { ...previous.attempts, [page.id]: { ...attempt, language: "en" } } }));
        if (!sound) return;
        const dub = dubPage(page.id);
        const previousRound = comicAttempt ? comicAttempt.round ?? 0 : 0;
        const round = attempt.round ?? 0;
        const clips = round > previousRound
          ? [...(dub?.rounds?.[previousRound]?.answer ?? []), ...(dub?.rounds?.[round]?.prompt ?? [])]
          : attempt.result === "correct" && (!comicAttempt || comicAttempt.result !== "correct")
            ? [...(dub?.rounds?.[round]?.answer ?? []), ...(dub?.complete ?? [])]
            : attempt.result === "incorrect" ? dub?.rounds?.[round]?.hint ?? [] : [];
        if (attempt.result === "incorrect") narrator.play(clips);
        else playScene(clips, { append: true });
      }} />;
    switch (page.kind) {
      case "Ação":
        return <GuidedMoment key={page.id} page={page} count={counts[page.id] ?? 0} cue={exerciseFeedback} narrator={narrator} audioEnabled={sound} cleanReading={cleanReading}
          onPlace={count => {
            progress.update(previous => ({ ...previous, counts: { ...previous.counts, [page.id]: count } }));
            if (sound && count === page.words.length) {
              playScene([page.voice], { append: true });
            }
          }} />;
      case "Reação":
        return <ReactionMoment page={page} voice={sound ? narrator : undefined} cleanReading={cleanReading} />;
      case "Tirinha":
        return <ExamplesMoment page={page} voice={sound ? narrator : undefined} />;
      case "Explicação":
        return <RuleMoment page={page} voice={sound ? narrator : undefined}/>;
      case "Desafio":
        return <ChallengeMoment key={page.id} page={page} attempt={attempts[page.id] ?? emptyAttempt} cue={exerciseFeedback} voice={sound ? narrator : undefined}
          cleanReading={cleanReading}
          onAttempt={attempt => {
            if (attempt.result === "correct") animateChallengeUnlock();
            progress.update(previous => ({ ...previous, attempts: { ...previous.attempts, [page.id]: { ...attempt, language: "en" } } }));
            if (sound && attempt.result === "correct" && attempts[page.id]?.result !== "correct") {
              playScene([page.voice, page.reply.voice], { append: true });
            }
          }} />;
    }
  }

  return <MeaningContext.Provider value={setLookedUp}><ReadAlongContext.Provider value={speech.readAlong}>
    {"getConflict" in savedProgress && <FirstDayReadingConflict store={savedProgress}
      onOpen={() => { speech.stop(); paperSound.stop(); navigationRequest.current.id++; setArtStatus(null); }}
      onResolved={() => { setPreview(null); setTutorial(null); }} />}
    <main ref={book} className="lo-app fd" data-lesson-theme="comic" style={COMIC_LESSON_STYLE}
    data-fd-edition={edition || undefined} data-fd-comic={Boolean(comic) || sequel?.kind === "Tirinha" || undefined}
    data-fd-sequel={sequel && !chapterOpening && !lessonFinished ? "" : undefined}
    data-fd-challenge={comic?.kind === "Desafio" && !lessonFinished || undefined}
    data-fd-challenge-theme={activeChallenge ? "" : undefined}
    data-fd-explanation={explanation ? "" : undefined}
    data-fd-fit-study={studyPage && (explanation || page.part !== 1) ? "" : undefined}
    data-fd-study={studyPage ? "" : undefined} data-fd-mobile-header={mobileHeader || undefined}
    data-ui-sound-scope="local" data-first-day-part={page?.part}
    data-first-day-page={tutorial ? "tutorial" : lessonFinished ? "finished" : chapterOpening ? page?.id.replace(/-1$/, "-opening") : page?.id ?? "cover"}>
    {savedPosition >= 0 && <header className="lo-header fd-header">
      <div className="lo-brand-row">
        <Brand onMenu={openMenu} />
        <span className="lo-header-divider" aria-hidden="true" />
        <span className="lo-header-name" lang="en">First Day</span>
      </div>
      {sound && !tutorial && openingAudio.length > 0 && <div className="fd1-listen">
        <NarrationButton clips={openingAudio} player={narrator}/>
      </div>}
      <button type="button" className="lo-icon" aria-label="Abrir percurso da aula" aria-haspopup="dialog" onClick={openMenu}><MoreHorizontal size={24} aria-hidden="true" /></button>
    </header>}
    <FirstDayRouteMenu dialogRef={menu} activeId={activeRouteId} onSelect={visitRoute}
      onLeave={leaveLesson} onResume={preview ? resumeReading : undefined}
      devMode={canUseDevMode ? { enabled: devMode, toggle: () => setDevMode(enabled => !enabled) } : undefined}/>
    {changingAudio && <FirstDayAudioChoice
      required={false} shouldOpen={() => changingAudio}
      onChoose={chooseAudio} onDismiss={() => { setChangingAudio(false); audioMode.current?.focus({ preventScroll: true }); }}
    />}
    {savedPosition === 0 && <FirstDayProgressReset dialogRef={resetDialog} onReset={resetReading}
      onReplayTutorial={() => showTutorial("intro")} />}
    {tutorial && panel ? <LessonDragProvider animatePlacement key={tutorial} onDrop={item => {
      if (item.value !== String(practiceCount) || practiced) return;
      setPracticeCount(practiceCount + 1);
      setLookedUp("");
      if (sound) playScene(dubTutorialActions.drag?.[practiceCount] ?? [practicePieces[practiceCount].voice], { append: true });
    }}><section className="fd-tutorial" data-step={tutorial} aria-labelledby="fd-tutorial-title">
      <header className="fd-tutorial-heading">
        <div className="fd-tutorial-folio"><span>Prólogo · Mini tutorial</span><span>{String(tutorialIndex + 1).padStart(2, "0")} / {String(prologueOrder.length).padStart(2, "0")}</span></div>
        <div className="fd-tutorial-title-row">
          <h1 id="fd-tutorial-title" ref={title} tabIndex={-1}>{panel.title}</h1>
          {sound && tutorialAudio.length > 0 && <button type="button" className="fd-tutorial-audio" aria-label={replayLabel}
            onClick={() => narrator.play(tutorialAudio)}><Volume2 size={18}/></button>}
        </div>
      </header>
      <div className="fd-tutorial-panel">
        <div className="fd-tutorial-caption" lang="pt-BR">
          <DubbedText track={tutorialAudio[0]} text={panel.caption}/>
          {tutorial === "language" && <div className="fd-tutorial-example">
            <strong lang="en"><DubbedText track="tutorial-door-en" text={prologue.language.line} glossary/></strong>
            <small lang="pt-BR">{prologue.language.translation}</small>
          </div>}
        </div>
        <div className="fd-tutorial-art">
          <FirstDayIllustration key={panel.image} src={`/first-day-part-one/prologo/${panel.image}.webp`}
            width={1400} height={788} alt={panel.alt} priority />
        </div>
        {tutorial === "intro" && <div className="fd-tutorial-sample">
          <button type="button" lang="en" className="fd-tutorial-lookup"
            aria-expanded={practiceCount > 0} aria-controls="fd-tutorial-lookup-translation" onClick={() => {
            setPracticeCount(1);
            if (sound && practiceCount === 0) playScene(dubTutorialActions.intro ?? [prologue.intro.pieces[0].voice], { append: true });
          }}><DubbedText track="tutorial-yes" text={prologue.intro.pieces[0].word}/></button>
          <small id="fd-tutorial-lookup-translation" lang="pt-BR">{practiceCount > 0 ? prologue.intro.pieces[0].translation : null}</small>
        </div>}
        {tutorial === "drag" && <DropTarget id="tutorial-balloon" label="Seu balão" accept={["word"]} disabled={practiced} className="fd-tutorial-sample">
          <span className="fd-tutorial-line" lang="en">{practicePieces.slice(0, practiceCount).map(({ word }, index) => <span key={word}>
            {narrator.playing === "dub-prologue-hi-there"
              ? <DubbedText track="dub-prologue-hi-there" text={word} glossary/>
              : <DubbedText track={dubTutorialActions.drag[index]?.[0]} text={word} glossary/>}{" "}
          </span>)}
          {!practiced && <span className="fd-tutorial-slot" data-lesson-drop-anchor aria-hidden="true"/>}</span>
          {practiceCount > 0 && <small lang="pt-BR">{practicePieces[practiceCount - 1].translation}</small>}
        </DropTarget>}
        {tutorial === "arrival" && <div className="fd-tutorial-sample fd-tutorial-reply">
          <small>Rafael</small>
          <strong lang="en"><DubbedText track="dub-prologue-cafeteria" text={prologue.arrival.line} glossary/></strong>
          <small lang="pt-BR">{prologue.arrival.translation}</small>
        </div>}
      </div>
      <div className="fd-tutorial-copy">
        {tutorial === "intro" && <p><DubbedText track="tutorial-lookup" text="Toque na palavra em inglês para ver a tradução."/></p>}
        {tutorial === "drag" && <>
          <ArrowUp className="fd-tutorial-arrow" aria-hidden="true" size={21}/>
          <div className="fd-tutorial-tray">{practicePieces.map(({ word }, index) =>
            <DragSource key={word} item={{id: word, kind: "word", value: String(index), label: word}}
              disabled={index !== practiceCount} onClick={() => setLookedUp(word)} className="fd1-word fd-tutorial-word"><GripVertical size={14} aria-hidden="true"/>{word}</DragSource>)}</div>
          <p aria-live="polite">{lookedUp ? lookedUp + " · " + practiceMeaning : practiced ? "Você cumprimentou seu colega."
            : practiceCount ? <DubbedText track="dub-prologue-second-word" text="Agora arraste a segunda palavra."/>
            : <DubbedText track="tutorial-place" text="Clique e arraste a primeira palavra até o balão."/>}</p>
          <FirstDragTutorial prologue/>
        </>}
        {tutorial === "arrival" && <p><DubbedText track="dub-prologue-finish" text="Na história, você monta as falas do Rafael."/></p>}
      </div>
      <nav className="fd-tutorial-footer" aria-label="Passos do tutorial">
        <FirstDayForwardButton speech={speechNavigation} disabled={!practiced && !devModeEnabled} onClick={advanceTutorial}>
          {skippingTutorial ? "Pular atividade" : nextTutorialStep ? "Próximo passo" : "Começar a história"} <ArrowRight size={18}/>
        </FirstDayForwardButton>
      </nav>
    </section></LessonDragProvider> : chapterOpening ? <ChapterOpening
      chapter={chapterOpening} titleRef={title} speech={speechNavigation}
      onBack={turnBack} onOpen={() => turnTo(position, false)}/>
    : lessonFinished ? <LessonEnding titleRef={title}
      onBack={() => turnTo(1, false)} onLeave={leaveLesson}/>
    : !page ? <section className="fd-cover" aria-labelledby="fd-cover-title">
      <div className="fd-panels">
        <FirstDayIllustration {...art.cover} className="fd-room" loading="eager"
          sources={coverSources.map(({ media, src }) => <source key={src} media={media} srcSet={src} />)} />
      </div>
      <div className="fd-cover-copy">
        <h1 id="fd-cover-title" ref={title} tabIndex={-1} lang="en">
          <ReadAlongText track="cover" text={coverCopy.title}/>
        </h1>
        <p>{coverCopy.subtitle.map((line, index) => <span key={line}>
          <ReadAlongText track="cover" text={line}
            offset={wordCount(coverCopy.title) + wordCount(coverCopy.subtitle.slice(0, index).join(" "))}/>
        </span>)}</p>
        <output aria-live="polite">{resetNotice !== null && <span className="fd-reset-status">
          <Check size={16} aria-hidden="true" /> Parte {resetNotice} reiniciada.
        </span>}</output>
      </div>
      <div className="fd-cover-controls">
        {sound && <div className="fd-cover-audio">
          <button type="button" className="fd-cover-listen" aria-pressed={playingCover}
            onClick={() => playingCover ? narrator.stop() : narrator.play(coverNarration)}>
            {playingCover ? <Pause size={16} aria-hidden="true" /> : <Volume2 size={16} aria-hidden="true" />}
            {playingCover ? "Parar narração" : "Ouvir a capa"}
          </button>
        </div>}
        <div className="fd-start fd-cover-nav">
          <div className="fd-cover-tools">
            <button type="button" className="lo-secondary fd-cover-tool-audio" ref={audioMode} aria-label="Trocar modo de áudio"
              aria-haspopup="dialog" aria-controls="fd-audio-options" onClick={openAudioOptions}>
              <Volume2 size={16} aria-hidden="true" />
              <span><span className="fd-cover-label-detail">Modo de </span>áudio</span>
            </button>
            <button type="button" className="lo-secondary fd-cover-tool-reset" aria-label="Reiniciar progresso"
              aria-haspopup="dialog" aria-controls="fd-progress-reset" onClick={event => openResetOptions(event.currentTarget)}>
              <RotateCcw size={16} aria-hidden="true" />
              <span>Reiniciar<span className="fd-cover-label-detail"> progresso</span></span>
            </button>
            <a href="/dashboard" className="lo-secondary fd-cover-tool-menu" onClick={leaveLesson} aria-label="Voltar ao menu principal">
              <ArrowLeft size={16} aria-hidden="true" />
              <span>Menu principal</span>
            </a>
          </div>
          <FirstDayForwardButton speech={speechNavigation} onClick={() => progress.getSnapshot().tutorialSeen ? turnTo(1) : showTutorial("intro")}>
            <span><ReadAlongText track="cover" text={coverCopy.start}
              offset={wordCount(coverCopy.title) + wordCount(coverCopy.subtitle.join(" "))}/></span>
            <ArrowRight size={18} aria-hidden="true" />
          </FirstDayForwardButton>
        </div>
      </div>
    </section> : <section key={page.id + ":" + routeVisit} className={edition ? "fd1-page" : "fd-page"} aria-labelledby="fd-page-title">
      <div className={edition ? "fd1-progress" : "fd-progress"}>
        <span>Parte {page.part} de {firstDayPartCount} · {page.kind}</span><span>{folio} / {firstDayTotalFolios}</span>
        <progress aria-label="Etapa no percurso" value={folio} max={firstDayTotalFolios} />
        {edition && !editionPortrait && readingControls}
      </div>
      {edition ? <div className="fd1-heading">
        <div className="fd1-headline">
          <h1 id="fd-page-title" ref={title} tabIndex={-1} lang="pt-BR">
            {readingTrack ? <ReadAlongText track={readingTrack} text={page.title}/> : page.title}
          </h1>
          {editionPortrait && readingControls}
          {chair && !editionPortrait && <Image src={chair.src} width={chair.width} height={chair.height} className="fd1-chair" alt={chair.alt} unoptimized />}
        </div>
        {explanation ? <div className="fd1-caption fd1-caption-paper fd1-rule-intro" lang="pt-BR">
          {explanationLines.map((line, index) => line && <p key={index}>
            {readingTrack ? <ReadAlongText track={readingTrack} text={line}
              offset={wordCount(page.title) + (index ? wordCount(explanationLines[0]) : 0)}/>
              : <DubbedText track={comicCaptionTrack} text={line}/>}
          </p>)}
        </div> : <div className="fd1-caption fd1-caption-paper">
          <p lang="pt-BR">
            {readingComic ? <DubbedText track={comicCaptionTrack} text={caption}/>
              : readingPage ? <ReadAlongText track={readingPage.narration} text={caption} offset={wordCount(readingPage.title)}/>
              : captionClips.map((clip, index) => <Fragment key={clip}>
                {index > 0 && " "}
                <ReadAlongText track={clip} text={narration[clip].text}/>
              </Fragment>)}
          </p>
        </div>}
      </div> : <div className="fd-page-heading"><div className="fd-page-title">
        <h1 id="fd-page-title" ref={title} tabIndex={-1}>{page.title}</h1>
      </div></div>}
      <div key={page.id} className="fd-workspace">{renderMoment()}</div>
      <nav className={edition ? "fd1-nav" : "fd-nav"} aria-label="Navegação da página">
        <button type="button" className="lo-secondary" onClick={turnBack}><ArrowLeft size={19} aria-hidden="true" /> Anterior</button>
        <FirstDayForwardButton speech={speechNavigation} disabled={blocksForward} className={activeChallenge ? "fd1-challenge-next" : undefined}
          aria-label={forwardLabel}
          aria-describedby={blocksForward ? "fd1-challenge-next-hint" : undefined}
          onClick={advancePage}>
          {activeChallenge ? <span className="fd1-challenge-next-copy">{forwardLabel}</span> : forwardLabel}
          <ArrowRight size={19} aria-hidden="true" />
          {!speechNavigation.gate && (blocksForward || !skippingActivity && activeChallenge && unlockingChallenge) &&
            <span className="fd1-challenge-next-film" data-fd-unlocking={!blocksForward || undefined}
              onAnimationEnd={event => {
                if (event.target === event.currentTarget) setUnlockingChallenge(false);
              }}>
              {blocksForward ? <Lock strokeWidth={2.8} aria-hidden="true" />
                : <LockOpen className="fd1-challenge-next-unlock" strokeWidth={2.8} aria-hidden="true" />}
              <small id="fd1-challenge-next-hint" aria-hidden={!blocksForward}>
                {activeChallenge ? "Acerte o desafio" : "Complete o balão"}
              </small>
            </span>
          }
        </FirstDayForwardButton>
      </nav>
    </section>}
    {artStatus && <output className="fd-art-status" aria-live="polite">Carregando o quadro…</output>}
    {lookedUp && (!tutorial || tutorial === "language") && <aside className="fd-word-definition" aria-label="Tradução"><span role="status"><b lang="en">{lookedUp}</b> · {meaningOf(lookedUp)}</span><button type="button" aria-label="Fechar tradução" onClick={() => setLookedUp("")}><X size={16}/></button></aside>}
    <canvas ref={turnSheet} className="fd-turn-sheet" aria-hidden="true" />
  </main></ReadAlongContext.Provider></MeaningContext.Provider>;
}
