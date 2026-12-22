"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { MessageSquare, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TextInput } from "@/components/ui/form-field";
import { mergeChatMessages, useOrderChat } from "@/hooks/use-order-chat";
import { chatApi } from "@/lib/api/chat.api";

/** Runner ↔ buyer order chat: live over the tracking socket; a message shows once the server accepts it. */
export function RunnerOrderChat({ orderId, orderNumber, onClose }: { orderId: string; orderNumber: string; onClose: () => void }) {
  const { messages, connected, refresh } = useOrderChat(orderId);
  const [sent, setSent] = useState<NonNullable<typeof messages>>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const shown = mergeChatMessages(messages ?? [], sent);

  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    inputRef.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onCloseRef.current();
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
  }, []);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setError(null);
    try {
      const saved = await chatApi.sendMessage(orderId, text);
      setSent((current) => mergeChatMessages(current, [saved]));
      setDraft("");
    } catch {
      setError("Message not sent. Try again.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="runner-chat-title">
      <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-card border border-border bg-surface shadow-card">
        <header className="flex items-center justify-between border-b border-border p-4">
          <h2 id="runner-chat-title" className="flex items-center gap-2 text-sm font-medium"><MessageSquare className="size-4 text-action" aria-hidden="true" />Order #{orderNumber}</h2>
          <button type="button" onClick={onClose} aria-label="Close chat" className="rounded-lg p-1.5 text-text-muted hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"><X className="size-4" aria-hidden="true" /></button>
        </header>
        {!connected && (
          <p role="status" className="bg-warning-soft px-4 py-2 text-xs text-warning">
            Reconnecting… new messages may be delayed. <button type="button" className="underline" onClick={() => void refresh().catch(() => undefined)}>Refresh</button>
          </p>
        )}
        <ol className="flex-1 space-y-2 overflow-y-auto p-4" aria-live="polite">
          {messages === null && <li className="text-center text-xs text-text-muted">Loading…</li>}
          {messages !== null && shown.length === 0 && <li className="text-center text-xs text-text-muted">No messages yet.</li>}
          {shown.map((m) => (
            <li key={m.id} className={`max-w-[80%] rounded-xl px-3 py-2 text-sm ${m.senderRole === "runner" ? "ml-auto bg-surface-brand-soft" : "bg-surface-subtle"}`}>
              <p>{m.messageText}</p>
              <p className="mt-1 text-[11px] text-text-muted">{m.senderRole ?? "user"} · {new Date(m.createdAt).toLocaleTimeString("en-NG", { timeStyle: "short", timeZone: "Africa/Lagos" })}</p>
            </li>
          ))}
        </ol>
        <form onSubmit={send} className="flex gap-2 border-t border-border p-3">
          <label htmlFor="runner-chat-draft" className="sr-only">Message</label>
          <TextInput ref={inputRef} id="runner-chat-draft" value={draft} maxLength={1000} onChange={(e) => setDraft(e.target.value)} className="flex-1" placeholder="Write a message" />
          <Button type="submit" disabled={sending || !draft.trim()} aria-label="Send message"><Send className="size-4" aria-hidden="true" />{sending ? "Sending…" : ""}</Button>
        </form>
        {error && <p role="alert" className="px-4 pb-3 text-xs text-danger">{error}</p>}
      </div>
    </div>
  );
}
