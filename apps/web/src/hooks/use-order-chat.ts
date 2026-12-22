"use client";

import { useCallback, useEffect, useState } from "react";
import { usePolling } from "@/features/runner/use-polling";
import { chatApi, type BackendChatMessageDto } from "@/lib/api/chat.api";
import { subscribeToOrderChat } from "@/lib/api/tracking-socket";

const FALLBACK_POLL_MS = 60_000;

/** Merges by id (server copy wins) and keeps chronological order. */
export function mergeChatMessages(current: BackendChatMessageDto[], incoming: BackendChatMessageDto[]): BackendChatMessageDto[] {
  const byId = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}

/**
 * Order chat: one REST load, then live `chat:message` events on the tracking socket.
 * A slow REST poll runs only while the socket is disconnected.
 */
export function useOrderChat(orderId: string | null) {
  // Tagged with the order so a thread switch never shows the previous order's messages.
  const [state, setState] = useState<{ orderId: string; list: BackendChatMessageDto[] } | null>(null);
  const messages = state && state.orderId === orderId ? state.list : null;
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState(false);

  const refresh = useCallback(async () => {
    if (!orderId) return;
    try {
      const result = await chatApi.getMessages(orderId);
      setState((current) => ({ orderId, list: mergeChatMessages(current?.orderId === orderId ? current.list : [], result) }));
      setError(false);
    } catch (caught) {
      setError(true);
      throw caught;
    }
  }, [orderId]);

  useEffect(() => {
    if (!orderId) return;
    // State is set after the awaited fetch, not synchronously; the rule cannot see through the async call.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh().catch(() => undefined);
    return subscribeToOrderChat(
      orderId,
      (message) => setState((current) => ({ orderId, list: mergeChatMessages(current?.orderId === orderId ? current.list : [], [message]) })),
      (isConnected) => {
        setConnected(isConnected);
        // Catch up on anything sent while we were disconnected.
        if (isConnected) void refresh().catch(() => undefined);
      },
    );
  }, [orderId, refresh]);

  usePolling(refresh, { enabled: Boolean(orderId) && !connected, baseMs: FALLBACK_POLL_MS, maxMs: FALLBACK_POLL_MS * 2 });

  return { messages, connected, error, refresh };
}
