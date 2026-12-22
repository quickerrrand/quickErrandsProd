"use client";

import Link from "next/link";
import { ArrowLeft, Send, ShoppingCart } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { BuyerPage } from "@/components/layout/buyer-page";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/async-states";
import { Button } from "@/components/ui/button";
import { FormField, SelectInput, TextArea, TextInput } from "@/components/ui/form-field";
import { useBuyerDemo } from "@/features/buyer-state/buyer-demo-provider";
import { useSession } from "@/features/session/session-provider";
import { useOrderChat } from "@/hooks/use-order-chat";
import { useResource } from "@/hooks/use-resource";
import { chatApi } from "@/lib/api/chat.api";
import { apiErrorMessage } from "@/lib/api/error-message";
import { inquiryApi, type SharedVendorInquiry } from "@/lib/api/inquiry.api";
import { mapBackendOrderToDemoOrder, orderApi } from "@/lib/api/order.api";
import { supportApi, type SupportTicketCategory } from "@/lib/api/support.api";
import { formatLagosDate, formatNaira } from "@/lib/buyer/format";
import { routes } from "@/lib/routes";

type Thread =
  | { kind: "order"; id: string; orderId: string; title: string; subtitle: string }
  | { kind: "inquiry"; id: string; conversationId: string; vendorId: string; vendorName: string; title: string; subtitle: string }
  | { kind: "support"; id: "support"; title: string; subtitle: string };

interface ViewMessage {
  id: string;
  mine: boolean;
  author: string;
  body: string;
  at: string;
  state: "sent" | "sending" | "failed";
}

const POLL_BASE_MS = 5_000;
const POLL_MAX_MS = 60_000;
const noopSubscribe = () => () => undefined;
const readParam = (name: string) => () => new URLSearchParams(window.location.search).get(name) ?? "";
const loadOrders = async () => (await orderApi.listMyOrders()).map(mapBackendOrderToDemoOrder);

/**
 * Order threads are live over the tracking socket (useOrderChat). Store inquiries have no socket
 * channel, so they poll with exponential backoff and pause while the tab is hidden.
 */
function useThreadMessages(thread: Thread | null, viewerId: string | undefined) {
  const orderChat = useOrderChat(thread?.kind === "order" ? thread.orderId : null);
  const [inquiryMessages, setInquiryMessages] = useState<ViewMessage[] | null>(null);
  const [inquiry, setInquiry] = useState<SharedVendorInquiry | null>(null);
  const [inquiryError, setInquiryError] = useState(false);

  const fetchInquiry = useCallback(async () => {
    if (thread?.kind !== "inquiry") return;
    const result = await inquiryApi.getByConversation(thread.conversationId);
    setInquiry(result);
    setInquiryMessages(
      (result?.messages ?? []).map((message) => ({
        id: message.id,
        mine: message.author === "buyer",
        author: message.author === "buyer" ? "You" : thread.vendorName,
        body: message.body,
        at: message.createdAt,
        state: "sent",
      })),
    );
  }, [thread]);

  useEffect(() => {
    if (thread?.kind !== "inquiry") return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let delay = POLL_BASE_MS;
    const tick = async () => {
      if (stopped) return;
      if (!document.hidden) {
        try {
          await fetchInquiry();
          setInquiryError(false);
          delay = POLL_BASE_MS;
        } catch {
          setInquiryError(true);
          delay = Math.min(delay * 2, POLL_MAX_MS);
        }
      }
      if (!stopped) timer = setTimeout(tick, delay);
    };
    const onVisible = () => {
      if (!document.hidden) {
        clearTimeout(timer);
        void tick();
      }
    };
    void tick();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [fetchInquiry, thread]);

  if (thread?.kind === "order") {
    const messages =
      orderChat.messages?.map((message) => ({
        id: message.id,
        mine: message.senderId === viewerId,
        author: message.senderId === viewerId ? "You" : (message.sender?.fullName ?? message.senderRole ?? "Participant"),
        body: message.messageText,
        at: message.createdAt,
        state: "sent" as const,
      })) ?? null;
    return { messages, inquiry: null, setInquiry, error: orderChat.error && !orderChat.connected, refresh: orderChat.refresh };
  }
  return { messages: inquiryMessages, inquiry, setInquiry, error: inquiryError, refresh: fetchInquiry };
}

export function MessagesScreen() {
  const { user } = useSession();
  const { state, addCartItem } = useBuyerDemo();
  const params = {
    conversation: useSyncExternalStore(noopSubscribe, readParam("conversation"), () => ""),
    orderId: useSyncExternalStore(noopSubscribe, readParam("orderId"), () => ""),
    vendorId: useSyncExternalStore(noopSubscribe, readParam("vendorId"), () => ""),
    vendorName: useSyncExternalStore(noopSubscribe, readParam("vendorName"), () => ""),
  };
  const orders = useResource(loadOrders);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState("");

  const threads: Thread[] = [
    ...(params.conversation.startsWith("inquiry-") && params.vendorId
      ? [
          {
            kind: "inquiry" as const,
            id: params.conversation,
            conversationId: params.conversation,
            vendorId: params.vendorId,
            vendorName: params.vendorName || "Store",
            title: params.vendorName || "Store",
            subtitle: "Question to the store",
          },
        ]
      : []),
    ...(orders.data ?? [])
      .filter((order) => order.status === "active" || order.status === "scheduled")
      .map((order) => ({
        kind: "order" as const,
        id: `order-${order.id}`,
        orderId: order.id,
        title: order.title,
        subtitle: order.orderNumber ? `Order #${order.orderNumber}` : "Order chat",
      })),
    { kind: "support", id: "support", title: "QuickErrand support", subtitle: "Report a problem" },
  ];
  const requestedId = params.orderId
    ? `order-${params.orderId}`
    : params.conversation === "support"
      ? "support"
      : params.conversation;
  const active = threads.find((thread) => thread.id === (selectedId ?? requestedId)) ?? null;
  const { messages: serverMessages, inquiry, setInquiry, error, refresh } = useThreadMessages(active, user?.id);
  // Unacknowledged messages live apart from the server list so a refetch never drops them.
  const [outbox, setOutbox] = useState<Array<ViewMessage & { threadId: string }>>([]);
  const pendingRef = useRef(0);
  const messages =
    serverMessages === null ? null : [...serverMessages, ...outbox.filter((message) => message.threadId === active?.id)];
  const setOutboxState = (id: string, state: ViewMessage["state"]) =>
    setOutbox((current) => current.map((message) => (message.id === id ? { ...message, state } : message)));

  async function deliver(text: string, tempId: string) {
    if (!active || active.kind === "support") return;
    setOutboxState(tempId, "sending");
    try {
      if (active.kind === "order") {
        await chatApi.sendMessage(active.orderId, text);
      } else {
        setInquiry(
          await inquiryApi.sendBuyerMessage({
            conversationId: active.conversationId,
            businessId: active.vendorId,
            vendorName: active.vendorName,
            text,
          }),
        );
      }
      // Only the server's copy counts as sent; refetch, then drop the pending bubble.
      await refresh().catch(() => undefined);
      setOutbox((current) => current.filter((message) => message.id !== tempId));
    } catch {
      setOutboxState(tempId, "failed");
    }
  }

  function send(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || !active) return;
    const tempId = `pending-${(pendingRef.current += 1)}`;
    setOutbox((current) => [
      ...current,
      { id: tempId, threadId: active.id, mine: true, author: "You", body: text, at: new Date().toISOString(), state: "sending" },
    ]);
    setDraft("");
    void deliver(text, tempId);
  }

  async function approveQuote() {
    if (!inquiry?.quote || active?.kind !== "inquiry") return;
    if (state.cart.some((item) => item.vendorId !== active.vendorId) && !window.confirm("Replace your cart? It has items from another store.")) {
      return;
    }
    try {
      const approved = await inquiryApi.approveQuote(inquiry.id);
      const quote = approved.quote;
      if (!quote) throw new Error("Quote missing");
      setInquiry(approved);
      addCartItem({
        id: `inquiry-${approved.id}`,
        productId: `inquiry-${approved.id}`,
        inquiryId: approved.id,
        vendorId: active.vendorId,
        vendorName: active.vendorName,
        name: quote.item,
        image: "",
        unitPriceMinor: Math.round(quote.priceMinor / Math.max(quote.quantity, 1)),
        quantity: quote.quantity,
        options: [],
      });
      setNotice("Quote approved and added to your cart. The final total is confirmed at checkout.");
    } catch (caught) {
      setNotice(apiErrorMessage(caught, { 409: "This quote has expired or changed. Ask the store for a new one." }));
    }
  }

  const quote = inquiry?.quote;
  const quoteExpired = quote ? new Date(quote.expiresAt).getTime() <= new Date(inquiry.updatedAt).getTime() && quote.status !== "approved" : false;

  return (
    <BuyerPage eyebrow="Inbox" title="Messages" description="Chat about active orders, ask stores questions, or contact support.">
      <p className="sr-only" role="status" aria-live="polite">{notice}</p>
      <div className="grid gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <nav aria-label="Conversations" className={`${active ? "hidden lg:block" : ""} rounded-card border border-border bg-surface p-2`}>
          {orders.loading ? (
            <div className="grid gap-2 p-2" role="status" aria-label="Loading conversations">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : orders.error ? (
            <ErrorState title="We couldn’t load your chats" retry={orders.retry} />
          ) : (
            <ul className="grid gap-1">
              {threads.map((thread) => (
                <li key={thread.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(thread.id)}
                    aria-current={active?.id === thread.id ? "true" : undefined}
                    className="w-full rounded-xl px-3 py-2.5 text-left hover:bg-surface-subtle aria-[current=true]:bg-surface-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                  >
                    <span className="block truncate text-sm font-medium">{thread.title}</span>
                    <span className="block truncate text-xs text-text-muted">{thread.subtitle}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </nav>

        <section aria-labelledby="chat-title" className={`${active ? "" : "hidden lg:block"} rounded-card border border-border bg-surface p-4`}>
          {!active ? (
            <EmptyState title="Choose a conversation" description="Order chats appear while an order is active." />
          ) : (
            <>
              <header className="flex items-center gap-2 border-b border-border pb-3">
                <button type="button" className="rounded-lg p-1 lg:hidden" aria-label="Back to conversations" onClick={() => setSelectedId("")}>
                  <ArrowLeft className="size-4" aria-hidden="true" />
                </button>
                <div className="min-w-0">
                  <h2 id="chat-title" className="truncate font-semibold">{active.title}</h2>
                  <p className="truncate text-xs text-text-muted">{active.subtitle}</p>
                </div>
                {active.kind === "order" && (
                  <Link className="ml-auto text-xs text-action" href={routes.order(active.orderId)}>View order</Link>
                )}
              </header>

              {active.kind === "support" ? (
                <SupportForm orderId={params.orderId || undefined} />
              ) : (
                <>
                  {error && (
                    <p role="status" className="mt-3 rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning">
                      Reconnecting… new messages may be delayed.
                    </p>
                  )}
                  <ol className="mt-3 grid max-h-[50vh] gap-2 overflow-y-auto" aria-live="polite">
                    {messages === null ? (
                      <li><Skeleton className="h-10 w-2/3" /></li>
                    ) : messages.length === 0 ? (
                      <li className="text-sm text-text-muted">No messages yet. Say hello.</li>
                    ) : (
                      messages.map((message) => (
                        <li key={message.id} className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${message.mine ? "ml-auto bg-surface-brand-soft" : "bg-surface-subtle"}`}>
                          <p className="text-xs font-medium text-text-muted">{message.author}</p>
                          <p className="whitespace-pre-wrap">{message.body}</p>
                          <p className="mt-1 text-[11px] text-text-muted">
                            {formatLagosDate(message.at)}
                            {message.mine && message.state === "sent" && " · Sent"}
                            {message.state === "sending" && " · Sending…"}
                          </p>
                          {message.state === "failed" && (
                            <button
                              type="button"
                              className="mt-1 text-xs font-medium text-danger underline"
                              onClick={() => void deliver(message.body, message.id)}
                            >
                              Not sent · Retry
                            </button>
                          )}
                        </li>
                      ))
                    )}
                  </ol>

                  {quote && (
                    <aside className="mt-3 rounded-xl border border-border-strong bg-surface-brand-soft p-3 text-sm">
                      <p className="font-medium">Quote: {quote.quantity} × {quote.item}</p>
                      <p className="mt-1">{formatNaira(quote.priceMinor)} · valid until {formatLagosDate(quote.expiresAt)}</p>
                      {quote.status === "approved" ? (
                        <p className="mt-2 text-xs text-success">Approved and in your cart.</p>
                      ) : quoteExpired ? (
                        <p className="mt-2 text-xs text-text-muted">This quote has expired. Ask the store for a new one.</p>
                      ) : (
                        <Button type="button" className="mt-2 min-h-9 text-xs" onClick={() => void approveQuote()}>
                          <ShoppingCart className="size-4" aria-hidden="true" /> Approve and add to cart
                        </Button>
                      )}
                    </aside>
                  )}

                  <form onSubmit={send} className="mt-3 flex gap-2">
                    <label className="sr-only" htmlFor="chat-draft">Message</label>
                    <TextInput id="chat-draft" className="flex-1" value={draft} maxLength={1000} onChange={(event) => setDraft(event.target.value)} placeholder="Write a message" />
                    <Button type="submit" aria-label="Send message" disabled={!draft.trim()}>
                      <Send className="size-4" aria-hidden="true" />
                    </Button>
                  </form>
                </>
              )}
            </>
          )}
        </section>
      </div>
    </BuyerPage>
  );
}

function SupportForm({ orderId }: { orderId?: string }) {
  const [category, setCategory] = useState<SupportTicketCategory>(orderId ? "order" : "other");
  const [subject, setSubject] = useState("");
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    if (!subject.trim() || details.trim().length < 10) {
      setError("Add a subject and enough detail for our support team to help.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      await supportApi.createTicket({ category, subject: subject.trim(), description: details.trim(), orderId });
      setSubmitted(true);
    } catch (caught) {
      setError(apiErrorMessage(caught));
    } finally {
      setSubmitting(false);
    }
  }

  if (submitted) {
    return <p role="status" className="mt-3 rounded-xl bg-success-soft p-3 text-sm text-success">Thanks — your request was sent. We’ll reply by notification.</p>;
  }
  return (
    <form onSubmit={submit} className="mt-3 grid gap-3" noValidate>
      <FormField label="Category">
        <SelectInput value={category} onChange={(event) => setCategory(event.target.value as SupportTicketCategory)}>
          {(["order", "payment", "delivery", "safety", "account", "feedback", "other"] as const).map((value) => (
            <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>
          ))}
        </SelectInput>
      </FormField>
      <FormField label="Subject">
        <TextInput value={subject} maxLength={120} onChange={(event) => setSubject(event.target.value)} />
      </FormField>
      <FormField label="Details" error={error || undefined}>
        <TextArea value={details} maxLength={2000} onChange={(event) => setDetails(event.target.value)} />
      </FormField>
      <Button type="submit" disabled={submitting} aria-busy={submitting}>{submitting ? "Sending…" : "Send to support"}</Button>
    </form>
  );
}
