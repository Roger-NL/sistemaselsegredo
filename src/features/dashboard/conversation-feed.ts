"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import type { TeacherConversation, TeacherMessage } from "@/contracts/workspace";
import { subscribeWorkspaceRefresh } from "./workspace-refresh";

export function useConversationPolling(enabled: boolean, refresh: () => Promise<unknown>) {
  const update = useEffectEvent(refresh);
  useEffect(() => {
    if (!enabled) return;
    let pending = false;
    function poll() {
      if (pending || document.visibilityState === "hidden") return;
      pending = true;
      void update().catch(() => {}).finally(() => { pending = false; });
    }
    poll();
    return subscribeWorkspaceRefresh(poll, true, window, document, 5_000);
  }, [enabled]);
}

export function useConversationRead(conversation: TeacherConversation | undefined, incoming: TeacherMessage["role"],
  acknowledge: (id: string, through: string, viewer: string) => Promise<unknown>, viewer: string | undefined) {
  const list = useRef<HTMLOListElement>(null);
  const reading = useRef<{ id: string; viewer: string; seen: Set<string> } | null>(null);
  const mark = useEffectEvent(acknowledge);
  const id = conversation?.id;
  const messages = conversation?.messages;
  const unread = conversation?.unread;
  useEffect(() => {
    if (!viewer || !id || !unread || !messages || !list.current || typeof IntersectionObserver === "undefined") return;
    if (reading.current?.id !== id || reading.current.viewer !== viewer) reading.current = { id, viewer, seen: new Set() };
    const context = reading.current;
    const unreadIds = messages.filter(message => message.role === incoming).slice(-unread).map(message => message.id);
    const targets = [...list.current.querySelectorAll<HTMLElement>("[data-message-id]")]
      .filter(node => unreadIds.includes(node.dataset.messageId ?? ""));
    const minimumVisible = 0.01;
    let active = true;
    let pending = false;
    let acknowledged = -1;

    function markSeenMessages() {
      if (!active || pending || document.visibilityState === "hidden") return;
      // The server read marker is cumulative. Only advance through the visible prefix.
      let through = acknowledged;
      while (through + 1 < unreadIds.length && context.seen.has(unreadIds[through + 1])) through++;
      if (through === acknowledged) return;
      pending = true;
      void mark(context.id, unreadIds[through], context.viewer).then(() => {
        acknowledged = through;
        pending = false;
        markSeenMessages();
      }, () => { pending = false; });
    }

    // The viewport root clips the message through the scrollable thread and every ancestor.
    const observer = new IntersectionObserver(entries => {
      if (!active || document.visibilityState === "hidden") return;
      for (const entry of entries) {
        const messageId = (entry.target as HTMLElement).dataset.messageId;
        if (messageId && entry.isIntersecting && entry.intersectionRatio >= minimumVisible) context.seen.add(messageId);
      }
      markSeenMessages();
    }, { threshold: minimumVisible });
    targets.forEach(target => observer.observe(target));
    const unsubscribe = subscribeWorkspaceRefresh(() => {
      targets.forEach(target => { observer.unobserve(target); observer.observe(target); });
    }, false);
    return () => { active = false; observer.disconnect(); unsubscribe(); };
  }, [id, incoming, messages, unread, viewer]);
  return list;
}

export function useMessageIntent() {
  const previous = useRef<{ payload: string; id: string } | null>(null);
  return {
    requestId(values: readonly string[]) {
      const payload = JSON.stringify(values);
      if (previous.current?.payload !== payload) previous.current = { payload, id: crypto.randomUUID() };
      return previous.current.id;
    },
    clear() { previous.current = null; },
  };
}

/** At equal message count, a stale response can restore an old unread badge but cannot add a new message. */
export function newestConversation(current: TeacherConversation | undefined, next: TeacherConversation) {
  if (!current || current.messages.length < next.messages.length) return next;
  if (current.messages.length > next.messages.length || (current.unread !== undefined && (next.unread === undefined || current.unread < next.unread))) return current;
  if (current.unread === next.unread && current.updatedAt === next.updatedAt && current.status === next.status && current.userName === next.userName && current.userEmail === next.userEmail) return current;
  return next;
}

export function includeConversation(conversations: TeacherConversation[], next: TeacherConversation) {
  return [newestConversation(conversations.find(item => item.id === next.id), next), ...conversations.filter(item => item.id !== next.id)]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
