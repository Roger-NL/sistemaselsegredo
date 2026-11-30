"use client";

import { Menu, X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { Brand } from "@/components/ui/Brand";
import "./catalog-header.css";

interface CatalogHeaderProps {
  home: string;
  children: ReactNode;
  desktopLinks?: ReactNode;
}

export function CatalogHeader({ home, children, desktopLinks }: CatalogHeaderProps) {
  const menu = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);

  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      if (menu.current?.open && !menu.current.contains(event.target as Node)) menu.current.open = false;
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, []);

  function closeAndFocus() {
    if (!menu.current?.open) return;
    menu.current.open = false;
    trigger.current?.focus({ preventScroll: true });
  }

  return <header className="catalog-arc-header">
    <Brand href={home}/>
    {desktopLinks && <nav className="catalog-arc-tabs" aria-label="Seções do painel">{desktopLinks}</nav>}
    <details ref={menu} className="catalog-arc-menu"
      onBlur={event => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
      }}
      onKeyDown={event => {
        if (event.key === "Escape" && event.currentTarget.open) {
          event.preventDefault();
          closeAndFocus();
        }
      }}>
      <summary ref={trigger} aria-label="Menu de navegação">
        <Menu className="catalog-menu-open" size={16} aria-hidden="true"/>
        <X className="catalog-menu-close" size={16} aria-hidden="true"/><span>Menu</span>
      </summary>
      <nav className="catalog-arc-dropdown" aria-label="Menu do BasedSpeak" onClickCapture={event => {
        if (event.target instanceof Element && event.target.closest("a[href],button:enabled")) closeAndFocus();
      }}>
        {children}
      </nav>
    </details>
  </header>;
}
