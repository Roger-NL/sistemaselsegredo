"use client";

import Link from "next/link";
import { CatalogHeader } from "./CatalogHeader";
import { dashboardSections } from "./dashboard-navigation";
import { useFirstDayReading } from "./use-first-day-reading";
import { StoryArc } from "./StoryArc";
import { StudySpace } from "./StudySpace";
import "./dashboard-arc.css";

export function GuestLibrary() {
  const { progress } = useFirstDayReading();
  const links = dashboardSections.map(({ id, label }) => <Link key={id} prefetch={false}
    href={id === "jornada" ? "/dashboard" : `/comecar?modo=entrar&retorno=${id}`}
    aria-current={id === "jornada" ? "page" : undefined}>{label}</Link>);

  return <div className="dashboard dashboard-catalog dashboard-arc" data-dashboard-section="jornada">
    <a className="catalog-skip" href="#meu-painel">Pular para o conteúdo</a>
    <CatalogHeader home="/dashboard" desktopLinks={links.slice(0, 3)}>
      {links}
      <div className="app-menu-divider"/>
      <Link href="/comecar?modo=entrar" prefetch={false}>Entrar na minha conta</Link>
      <Link href="/privacidade" prefetch={false}>Privacidade</Link>
      <Link href="/termos" prefetch={false}>Termos</Link>
    </CatalogHeader>
    <main id="meu-painel" className="arc-main">
      <div className="arc-library" id="jornada">
        <StoryArc progress={progress} primary/>
        <StudySpace/>
      </div>
    </main>
  </div>;
}
