"use client";

import { useCallback, useState, type FormEvent } from "react";
import { MessageSquare, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TextInput } from "@/components/ui/form-field";
import { chatApi, type BackendChatMessageDto } from "@/lib/api/chat.api";
import { usePolling } from "@/features/runner/use-polling";

/** Order chat backed only by the server; a message shows as sent once the server accepts it. */
export function VendorOrderChatModal({ orderId, orderNumber, onClose, selfRole = "vendor" }: { orderId: string; orderNumber: string; onClose: () => void; selfRole?: "vendor" | "runner" }) {
  const [messages, setMessages] = useState<BackendChatMessageDto[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => setMessages(await chatApi.getMessages(orderId)), [orderId]);
  usePolling(load, { baseMs: 5000 });

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setError(null);
    try {
      await chatApi.sendMessage(orderId, text);
      setDraft("");
      await load();
    } catch {
      setError("Message not sent. Try again.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="vendor-chat-title">
      <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-card border border-border bg-surface shadow-card">
        <header className="flex items-center justify-between border-b border-border p-4">
          <h2 id="vendor-chat-title" className="flex items-center gap-2 text-sm font-medium"><MessageSquare className="size-4 text-action" />Order #{orderNumber}</h2>
          <button type="button" onClick={onClose} aria-label="Close chat" className="rounded-lg p-1.5 text-text-muted hover:bg-surface-subtle"><X className="size-4" /></button>
        </header>
        <ol className="flex-1 space-y-2 overflow-y-auto p-4" aria-live="polite">
          {messages.length === 0 && <li className="text-center text-xs text-text-muted">No messages yet.</li>}
          {messages.map((m) => (
            <li key={m.id} className={`max-w-[80%] rounded-xl px-3 py-2 text-sm ${m.senderRole === selfRole ? "ml-auto bg-surface-brand-soft" : "bg-surface-subtle"}`}>
              <p>{m.messageText}</p>
              <p className="mt-1 text-[11px] text-text-muted">{m.senderRole ?? "user"} · {new Date(m.createdAt).toLocaleTimeString("en-NG", { timeStyle: "short", timeZone: "Africa/Lagos" })}</p>
            </li>
          ))}
        </ol>
        <form onSubmit={send} className="flex gap-2 border-t border-border p-3">
          <label htmlFor="vendor-chat-draft" className="sr-only">Message</label>
          <TextInput id="vendor-chat-draft" value={draft} onChange={(e) => setDraft(e.target.value)} className="flex-1" placeholder="Write a message" />
          <Button type="submit" disabled={sending || !draft.trim()} aria-label="Send message"><Send className="size-4" />{sending ? "Sending…" : ""}</Button>
        </form>
        {error && <p role="alert" className="px-4 pb-3 text-xs text-danger">{error}</p>}
      </div>
    </div>
  );
}
