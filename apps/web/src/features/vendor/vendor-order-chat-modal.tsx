"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { MessageSquare, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TextInput } from "@/components/ui/form-field";
import {
  chatApi,
  mergeAndDeduplicateMessages,
  type BackendChatMessageDto,
  type LocalOrderChatMessage,
} from "@/lib/api";
import type { VendorOrder } from "./vendor-types";

export function VendorOrderChatModal({
  order,
  onClose,
}: {
  order: VendorOrder;
  onClose: () => void;
}) {
  const [messages, setMessages] = useState<LocalOrderChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const orderId = order.id;
  const aliasOrderId = order.orderNumber ? `QE-${order.orderNumber}` : undefined;

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const loadAndSyncMessages = async () => {
    const localMsgs = chatApi.getLocalMessages(orderId, aliasOrderId);
    let backendMsgs: BackendChatMessageDto[] = [];

    const targetBackendId =
      orderId && orderId.includes("-") && orderId.length > 20
        ? orderId
        : aliasOrderId && aliasOrderId.includes("-") && aliasOrderId.length > 20
        ? aliasOrderId
        : null;

    if (targetBackendId) {
      try {
        backendMsgs = await chatApi.getMessages(targetBackendId);
      } catch {
        // quiet fallback
      }
    }

    const merged = mergeAndDeduplicateMessages(localMsgs, backendMsgs, "vendor");

    // Welcome placeholder if conversation is empty
    if (merged.length === 0) {
      setMessages([
        {
          id: `init-store-${orderId}`,
          sender: "vendor",
          body: `Hello ${order.buyerName}! We have received your order (#${order.orderNumber || order.id.slice(0, 8)}). Feel free to message us here if you have any questions or preparation notes.`,
          sentAt: order.placedAt || new Date().toISOString(),
        },
      ]);
      return;
    }

    setMessages(merged);
  };

  useEffect(() => {
    loadAndSyncMessages();
    const interval = setInterval(loadAndSyncMessages, 2500);

    const onChatUpdate = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (
        !detail ||
        detail.orderId === orderId ||
        detail.aliasOrderId === orderId ||
        (aliasOrderId &&
          (detail.orderId === aliasOrderId || detail.aliasOrderId === aliasOrderId))
      ) {
        loadAndSyncMessages();
      }
    };
    window.addEventListener("quickerrand_chat_updated", onChatUpdate);

    return () => {
      clearInterval(interval);
      window.removeEventListener("quickerrand_chat_updated", onChatUpdate);
    };
  }, [orderId, aliasOrderId]);

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSend = async (text: string) => {
    if (!text.trim()) return;
    const cleanText = text.trim();
    const newMsg: LocalOrderChatMessage = {
      id: `vendor-msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sender: "vendor",
      body: cleanText,
      sentAt: new Date().toISOString(),
    };

    chatApi.saveLocalMessage(orderId, newMsg, aliasOrderId);

    setMessages((prev) => {
      const filtered = prev.filter(
        (m) =>
          m.id !== newMsg.id &&
          !(
            m.sender === "vendor" &&
            m.body.trim().toLowerCase() === cleanText.toLowerCase()
          ),
      );
      return [...filtered, newMsg].sort(
        (a, b) => new Date(a.sentAt).getTime() - new Date(b.sentAt).getTime(),
      );
    });
    setDraft("");

    const targetBackendId =
      orderId && orderId.includes("-") && orderId.length > 20
        ? orderId
        : aliasOrderId && aliasOrderId.includes("-") && aliasOrderId.length > 20
        ? aliasOrderId
        : null;

    if (targetBackendId) {
      try {
        await chatApi.sendMessage(targetBackendId, cleanText);
      } catch (err) {
        console.warn("Backend chat send notice:", err);
      }
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    handleSend(draft);
  };

  const quickReplies = [
    "Order received and in preparation!",
    "Item packaged and ready for collection.",
    "Could you please clarify your preference?",
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vendor-chat-title"
    >
      <div className="flex h-[34rem] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-4 py-3 bg-surface-subtle">
          <div className="flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-full bg-surface-brand-soft text-action">
              <MessageSquare className="size-4" />
            </span>
            <div>
              <h2 id="vendor-chat-title" className="text-sm font-semibold text-text">
                Customer Chat · {order.buyerName}
              </h2>
              <p className="text-[11px] text-text-muted">
                Order #{order.orderNumber || order.id.slice(0, 8)} · {order.title}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close chat"
            className="rounded-lg p-1.5 text-text-muted hover:bg-surface hover:text-text"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Message stream */}
        <div className="flex-1 space-y-3 overflow-y-auto bg-canvas p-4 text-sm">
          {messages.map((m) => {
            const isVendor = m.sender === "vendor";
            const isRunner = m.sender === "runner";
            const senderLabel = isVendor
              ? "You (Store)"
              : isRunner
              ? `${order.runner?.name || "Runner"} (Delivery Runner)`
              : `${order.buyerName} (Customer)`;

            return (
              <div
                key={m.id}
                className={`flex flex-col ${isVendor ? "items-end" : "items-start"}`}
              >
                <span className="mb-0.5 text-[10px] font-medium text-text-muted">
                  {senderLabel}
                </span>
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs ${
                    isVendor
                      ? "bg-action text-on-action"
                      : isRunner
                      ? "border border-action/30 bg-surface-brand-soft text-text"
                      : "border border-border bg-surface text-text shadow-2xs"
                  }`}
                >
                  <p className="leading-relaxed">{m.body}</p>
                  <time
                    className={`mt-1 block text-[10px] ${
                      isVendor ? "text-white/80" : "text-text-muted"
                    }`}
                  >
                    {new Date(m.sentAt).toLocaleTimeString("en-NG", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </time>
                </div>
              </div>
            );
          })}
          <div ref={messagesEndRef} />
        </div>

        {/* Quick replies */}
        <div className="flex gap-1.5 overflow-x-auto border-t border-border bg-surface px-3 py-2">
          {quickReplies.map((qr) => (
            <button
              key={qr}
              type="button"
              onClick={() => handleSend(qr)}
              className="shrink-0 rounded-full border border-border bg-surface-subtle px-2.5 py-1 text-[11px] text-text-muted hover:border-action/40 hover:text-text transition-colors"
            >
              {qr}
            </button>
          ))}
        </div>

        {/* Reply form */}
        <form
          onSubmit={onSubmit}
          className="flex items-center gap-2 border-t border-border bg-surface p-3"
        >
          <label className="flex-1">
            <span className="sr-only">Reply to customer</span>
            <TextInput
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={`Message ${order.buyerName}...`}
              className="w-full text-xs"
            />
          </label>
          <Button
            type="submit"
            disabled={!draft.trim()}
            className="min-h-10 px-3.5 text-xs"
          >
            <Send className="size-3.5" />
            <span>Send</span>
          </Button>
        </form>
      </div>
    </div>
  );
}
