"use client";

import { ArrowLeft, BookOpen, ChevronDown, CodeXml, Search, X } from "lucide-react";
import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { firstDayRouteGroups, firstDayTotalFolios, type FirstDayRouteEntry, type FirstDayRouteState } from "./first-day-route";
import "./first-day-route-menu.css";

type RouteMenuProps = {
  dialogRef: RefObject<HTMLDialogElement | null>;
  activeId: string | undefined;
  onSelect: (state: FirstDayRouteState) => void;
  onLeave: () => void;
  onResume?: () => void;
  devMode?: { enabled: boolean; toggle: () => void };
};

function normalize(text: string) {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

const groups = firstDayRouteGroups.map(group => {
  const folios = group.entries.flatMap(entry => entry.folio ? [entry.folio] : []);
  const range = folios.length ? `Páginas ${folios[0]}–${folios.at(-1)}` : "";
  const items = group.entries.map(entry => ({
    entry, search: normalize([group.title, group.part ? `parte ${group.part}` : "", entry.title, entry.detail, entry.label].join(" ")),
  }));
  return { ...group, range, items };
});

function RouteEntries({ activeId, onSelect }: Pick<RouteMenuProps, "activeId" | "onSelect">) {
  const [query, setQuery] = useState("");
  const scrollArea = useRef<HTMLDivElement>(null);
  const current = useRef<HTMLButtonElement>(null);
  const search = normalize(query);
  const pageNumber = /^(?:p(?:ag(?:ina)?)?\.?\s*)?(\d+)$/.exec(search);
  const words = search.split(/\s+/);
  const visible = groups.map(group => ({
    ...group, items: group.items.filter(item => pageNumber
      ? item.entry.folio === Number(pageNumber[1]) : words.every(word => item.search.includes(word))),
  })).filter(group => group.items.length);

  useLayoutEffect(() => {
    current.current?.focus({ preventScroll: true });
    current.current?.scrollIntoView?.({ block: "nearest" });
  }, []);

  function renderEntry(entry: FirstDayRouteEntry) {
    const active = activeId === entry.id;
    return <li key={entry.id}>
      <button type="button" className="fd-route-entry" data-route-entry={entry.id} data-folio={entry.folio}
        ref={active ? current : undefined} aria-current={active ? "page" : undefined} onClick={() => onSelect(entry.state)}>
        <span className="fd-route-folio">
          {entry.folio !== undefined ? <><small>Pág.</small><strong>{String(entry.folio).padStart(2, "0")}</strong></>
            : <BookOpen size={18} aria-hidden="true"/>}
        </span>
        <span className="fd-route-copy">
          <span className="fd-route-label">{entry.label}{active && <span className="fd-route-current"> · Atual</span>}</span>
          <strong>{entry.title}</strong>
          <span className="fd-route-detail">{entry.detail}</span>
        </span>
      </button>
    </li>;
  }

  return <>
    <label className="fd-route-search">
      <Search size={18} aria-hidden="true"/>
      <span className="sr-only">Buscar no percurso</span>
      <input type="search" placeholder="Página, título ou personagem" value={query} autoComplete="off"
        onChange={event => {
          setQuery(event.target.value);
          scrollArea.current?.scrollTo?.({ top: 0 });
        }}/>
    </label>
    <div className="fd-route-list" ref={scrollArea}>
      {visible.map(group => <details key={group.id + (search ? "-search" : "")}
        open={Boolean(search) || group.items.some(({ entry }) => entry.id === activeId)}>
        <summary>
          <span className="fd-route-section-name">
            {group.part && <small>Parte {group.part}</small>}
            <strong>{group.title}</strong>
          </span>
          {group.range && <span className="fd-route-range">{group.range}</span>}
          <ChevronDown size={18} aria-hidden="true"/>
        </summary>
        <ul>{group.items.map(({ entry }) => renderEntry(entry))}</ul>
      </details>)}
      {visible.length === 0 && <p className="fd-route-empty" role="status">Nenhuma página encontrada.</p>}
    </div>
  </>;
}

export function FirstDayRouteMenu({ dialogRef, activeId, onSelect, onLeave, onResume, devMode }: RouteMenuProps) {
  // The same native dialog can be opened from either the brand or the header menu.
  const subscribe = useCallback((notify: () => void) => {
    const dialog = dialogRef.current;
    if (!dialog) return () => {};
    const observer = new MutationObserver(notify);
    observer.observe(dialog, { attributes: true, attributeFilter: ["open"] });
    return () => observer.disconnect();
  }, [dialogRef]);
  const open = useSyncExternalStore(subscribe, () => Boolean(dialogRef.current?.open), () => false);

  return <dialog ref={dialogRef} className="lo-dialog fd-menu fd-route-menu" aria-labelledby="fd-menu-title">
    <header className="fd-route-heading">
      <div><h2 id="fd-menu-title">Percurso</h2><p>{onResume ? "Leitura de teste" : "Atalhos de teste"} · {firstDayTotalFolios} páginas</p></div>
      <button type="button" className="fd-route-close" onClick={() => dialogRef.current?.close()} aria-label="Fechar menu">
        <X size={21} aria-hidden="true"/>
      </button>
    </header>
    {open && devMode && <button type="button" className="fd-route-dev" aria-pressed={devMode.enabled}
      aria-label="Modo dev" aria-describedby="fd-route-dev-description" onClick={devMode.toggle}>
      <CodeXml size={19} aria-hidden="true"/>
      <span><strong>Modo dev</strong><small id="fd-route-dev-description">Avançar sem esperar o áudio ou completar atividades</small></span>
      <span aria-hidden="true" className="fd-route-dev-state">{devMode.enabled ? "Ligado" : "Desligado"}</span>
    </button>}
    {open && <RouteEntries activeId={activeId} onSelect={onSelect}/>}
    <footer className="fd-route-footer">
      <a href="/dashboard" onClick={onLeave}><ArrowLeft size={16} aria-hidden="true"/>Voltar ao painel</a>
      {onResume && <button type="button" onClick={onResume}>Retomar minha leitura</button>}
    </footer>
  </dialog>;
}
