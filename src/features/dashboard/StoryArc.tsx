"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowRight, BookOpen, ChevronLeft, ChevronRight, CircleCheck, LockKeyhole, RotateCcw } from "lucide-react";
import { useRef, useState, type PointerEvent } from "react";
import { pages } from "@/features/first-day/content";
import { FirstDayLink } from "@/features/first-day/cover-entry";
import { firstDayFolio, firstDayTotalFolios } from "@/features/first-day/first-day-route";
import { firstDayStudy } from "@/features/first-day/first-day-account";
import { firstDayReviewHref, type FirstDayProgress } from "@/features/first-day/first-day-progress";
import { FirstDayCoverPreview } from "./FirstDayCoverPreview";
import "./story-arc.css";

const stories = [
  { id: "first-day", title: "First Day", available: true },
  { id: "coffee", title: "Um café, por favor", available: false },
  { id: "city", title: "Do outro lado da rua", available: false },
  { id: "rain", title: "Um dia de chuva", available: false },
] as const;
const catalog = {
  all: { label: "Todas", entries: stories },
  available: { label: "Disponível", entries: stories.filter(story => story.available) },
  upcoming: { label: "Em breve", entries: stories.filter(story => !story.available) },
};
type CatalogFilter = keyof typeof catalog;
const filters: CatalogFilter[] = ["all", "available", "upcoming"];

function slotFor(offset: number, count: number) {
  if (offset === 0) return "front";
  if (offset === 1) return "right";
  return offset === count - 1 ? "left" : "rear";
}

function Dots({ count, selected }: { count: number; selected: number }) {
  return <span className="story-arc__dots" aria-hidden="true">
    {Array.from({ length: count }, (_, i) => <i key={i} data-current={i === selected || undefined}/>)}
  </span>;
}

export function StoryArc({ progress, primary = false }: {
  progress: FirstDayProgress;
  primary?: boolean;
}) {
  const [filter, setFilter] = useState<CatalogFilter>("all");
  const [index, setIndex] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const start = useRef<{ id: number; x: number; y: number; dragging: boolean } | null>(null);
  const suppressClick = useRef(false);
  const entries = catalog[filter].entries;
  const count = entries.length;
  const story = entries[index];
  const { position } = progress;
  const scene = pages[position - 1];
  const demoCompleted = firstDayStudy(progress).finished;
  const folio = firstDayFolio(position, scene && progress.counts[scene.id]);
  const firstStatus = demoCompleted ? "Demo completa" : scene ? `Página ${folio} de ${firstDayTotalFolios}` : "Disponível";
  const storyCount = `História ${index + 1} de ${count}`;
  const Heading = primary ? "h1" : "h2";
  const Title = primary ? "h2" : "h3";
  const StatusIcon = demoCompleted ? CircleCheck : BookOpen;
  const actionText = demoCompleted ? "Rever a aula" : scene ? "Continuar leitura" : "Começar a ler";
  const readAction = demoCompleted ? <><RotateCcw size={17}/>{actionText}</> : <>{actionText}<ArrowRight size={17}/></>;

  function step(direction: number) {
    setIndex(current => (current + direction + count) % count);
  }

  function selectFilter(next: CatalogFilter) {
    setFilter(next);
    const retained = catalog[next].entries.findIndex(entry => entry.id === story.id);
    setIndex(Math.max(0, retained));
  }

  function startSwipe(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClick.current = false;
    if (count < 2) return;
    start.current = { id: event.pointerId, x: event.clientX, y: event.clientY, dragging: false };
  }

  function moveSwipe(event: PointerEvent<HTMLDivElement>) {
    const gesture = start.current;
    if (!gesture || gesture.id !== event.pointerId || !track.current) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (!gesture.dragging) {
      if (Math.abs(dy) >= 8 && Math.abs(dy) > Math.abs(dx)) {
        start.current = null;
        return;
      }
      if (Math.abs(dx) < 8) return;
      gesture.dragging = true;
      suppressClick.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      track.current.dataset.dragging = "";
    }
    track.current.style.transform = `translateX(${Math.max(-100, Math.min(100, dx))}px)`;
  }

  function finishSwipe(event: PointerEvent<HTMLDivElement>, cancelled = false) {
    const gesture = start.current;
    if (!gesture || gesture.id !== event.pointerId) return;
    start.current = null;
    if (track.current) {
      delete track.current.dataset.dragging;
      track.current.style.removeProperty("transform");
    }
    const dx = event.clientX - gesture.x;
    if (!cancelled && gesture.dragging && Math.abs(dx) >= 36 && Math.abs(dx) > Math.abs(event.clientY - gesture.y)) {
      suppressClick.current = true;
      step(dx < 0 ? 1 : -1);
    }
  }

  return <section className="story-arc" aria-labelledby="story-arc-title"
    onKeyDown={event => {
      if (count < 2 || event.altKey || event.ctrlKey || event.metaKey || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      if (event.target instanceof Element && event.target.closest(".story-arc__filters")) return;
      event.preventDefault();
      if (event.target instanceof Element && event.target.closest(".story-arc__preview-target")) {
        event.target.closest<HTMLElement>(".story-arc__stage")?.focus({ preventScroll: true });
      }
      step(event.key === "ArrowRight" ? 1 : -1);
    }}>
    <div className="story-arc__bar">
      <Heading id="story-arc-title" className="story-arc__heading" tabIndex={-1}>Galeria de histórias</Heading>
      <div className="story-arc__mobile-index"><Dots count={count} selected={index}/></div>
      <div className="story-arc__filters" data-filtered={filter !== "all" || undefined} role="group" aria-label="Filtrar histórias">
        {filters.map(key => <button type="button" key={key} aria-pressed={key === filter} onClick={() => selectFilter(key)}>
          {catalog[key].label} <span>{catalog[key].entries.length}</span>
        </button>)}
      </div>
    </div>
    <div className="story-arc__frame">
      <div className="story-arc__stage" role="group"
        aria-roledescription="carrossel" aria-label={`Capas das histórias · ${storyCount}`} tabIndex={0}
        onPointerDown={startSwipe} onPointerMove={moveSwipe} onPointerUp={event => finishSwipe(event)}
        onPointerCancel={event => finishSwipe(event, true)}
        onLostPointerCapture={event => { if (event.target === event.currentTarget) finishSwipe(event, true); }}
        onPointerLeave={event => { if (!start.current?.dragging) finishSwipe(event, true); }}
        onClickCapture={event => {
          if (suppressClick.current && event.detail !== 0) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}>
        <div className="story-arc__track" ref={track}>
          {entries.map((entry, i) => {
            const slot = slotFor((i - index + count) % count, count);
            const selected = slot === "front";
            const label = entry.available ? firstStatus : "Em breve";
            return <div className="story-arc__book" data-slot={slot} data-story={entry.id} key={entry.id}>
              <Image className="story-arc__art" src={`/dashboard/${entry.id}-poster.webp`} alt="" fill
                sizes="(max-width: 767px) clamp(152px, 50.26vw, 224px), (max-width: 1200px) 30vw, 364px"
                loading={selected ? "eager" : "lazy"} fetchPriority={selected ? "high" : "low"} draggable={false}/>
              <span className="story-arc__spine" aria-hidden="true"><small>{label}</small><b>{entry.title}</b></span>
              {entry.available && <span className="story-arc__flag" aria-hidden="true"><StatusIcon size={13}/>{firstStatus}</span>}
              {selected && entry.available
                ? <FirstDayCoverPreview/>
                : !selected && <button type="button" className="story-arc__cover-target" aria-label={`Selecionar ${entry.title}`}
                    tabIndex={-1} onClick={event => {
                      event.currentTarget.closest<HTMLElement>(".story-arc__stage")?.focus({ preventScroll: true });
                      setIndex(i);
                    }}/>}
            </div>;
          })}
        </div>
      </div>
    </div>
    <div className="story-arc__details">
      <div className="story-arc__caption" aria-live="polite" aria-atomic="true" data-upcoming={!story.available || undefined}>
        <span className="dashboard-sr-only">{storyCount} · {story.available ? firstStatus : "Em breve"}</span>
        <span className="story-arc__eyebrow" aria-hidden="true">
          {story.available ? <><StatusIcon size={14}/><span>{firstStatus}</span></> : storyCount}
        </span>
        <Title className="story-arc__title" lang={story.available ? "en" : undefined}>{story.title}</Title>
        {story.available && <p className="story-arc__synopsis">{scene && !demoCompleted
          ? `Parte ${scene.part} · ${scene.title}` : "Uma cadeira livre. Uma primeira conversa em inglês."}</p>}
      </div>
      <div className="story-arc__controls">
        <button type="button" className="story-arc__arrow" aria-label="História anterior" disabled={count < 2} onClick={() => step(-1)}><ChevronLeft size={20}/></button>
        {story.available ? demoCompleted
          ? <Link className="story-arc__action" href={firstDayReviewHref} prefetch={false}>{readAction}</Link>
          : <FirstDayLink reading={progress} className="story-arc__action" prefetch={false}>{readAction}</FirstDayLink>
          : <span className="story-arc__soon"><LockKeyhole size={14}/>Em breve</span>}
        <button type="button" className="story-arc__arrow" aria-label="Próxima história" disabled={count < 2} onClick={() => step(1)}><ChevronRight size={20}/></button>
      </div>
      <div className="story-arc__page"><Dots count={count} selected={index}/><span>{storyCount}</span></div>
    </div>
  </section>;
}
