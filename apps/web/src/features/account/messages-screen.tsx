"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, Search, Send, ShoppingCart } from "lucide-react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { BuyerPage } from "@/components/layout/buyer-page";
import { Button } from "@/components/ui/button";
import { TextInput } from "@/components/ui/form-field";
import { StatusPill } from "@/components/ui/status-pill";
import { useBuyerDemo } from "@/features/buyer-state/buyer-demo-provider";
import { formatNaira } from "@/lib/buyer/format";
import type { Conversation, ChatMessage } from "@/lib/buyer/types";
import { routes } from "@/lib/routes";
import {
  chatApi,
  inquiryApi,
  mergeAndDeduplicateMessages,
  supportApi,
  type BackendChatMessageDto,
  type LocalOrderChatMessage,
} from "@/lib/api";
import type { SupportTicketCategory } from "@/lib/api";

type ChatFilter = "all" | Conversation["type"];
export function MessagesScreen() {
  const { state, dispatch, sendMessage } = useBuyerDemo();
  const requestedConversation = useSyncExternalStore(
    () => () => undefined,
    () => new URLSearchParams(window.location.search).get("conversation") ?? "",
    () => "",
  );
  const requestedOrderId = useSyncExternalStore(
    () => () => undefined,
    () => new URLSearchParams(window.location.search).get("orderId") ?? "",
    () => "",
  );
  const requestedVendorId = useSyncExternalStore(
    () => () => undefined,
    () => new URLSearchParams(window.location.search).get("vendorId") ?? "",
    () => "",
  );
  const requestedVendorName = useSyncExternalStore(
    () => () => undefined,
    () => new URLSearchParams(window.location.search).get("vendorName") ?? "",
    () => "",
  );
  const requestedVendorKind = useSyncExternalStore(
    () => () => undefined,
    () => new URLSearchParams(window.location.search).get("vendorKind") ?? "",
    () => "",
  );
  const requestedNewTicket = useSyncExternalStore(
    () => () => undefined,
    () => new URLSearchParams(window.location.search).get("newTicket") === "1",
    () => false,
  );
  const normalizedRequest =
    requestedConversation === "support"
      ? "conversation-support"
      : requestedConversation;
  const validRequest = state.conversations.some(
    (item) => item.id === normalizedRequest,
  )
    ? normalizedRequest
    : "";
  const [selectedId, setSelectedId] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ChatFilter>("all");
  const [draft, setDraft] = useState("");
  const [mobileChat, setMobileChat] = useState(false);
  const [dismissedDeepLink, setDismissedDeepLink] = useState(false);
  const [notice, setNotice] = useState("");
  const [supportCategory, setSupportCategory] = useState<SupportTicketCategory>("other");
  const [supportSubject, setSupportSubject] = useState("");
  const [supportDetails, setSupportDetails] = useState("");
  const [supportSubmitting, setSupportSubmitting] = useState(false);
  const [supportError, setSupportError] = useState("");
  const [supportSubmitted, setSupportSubmitted] = useState(false);
  const chatHeadingRef = useRef<HTMLHeadingElement>(null);
  const lastConversationTrigger = useRef<HTMLButtonElement>(null);

  // Auto-register runner / order / vendor inquiry conversation if not present in initial demo state
  useEffect(() => {
    if (!normalizedRequest) return;
    const exists = state.conversations.some((item) => item.id === normalizedRequest);
    if (!exists) {
      const isRunner = normalizedRequest.startsWith("runner-");
      const isInquiry = normalizedRequest.startsWith("inquiry-");
      const order = state.orders.find(
        (o) => o.id === requestedOrderId || normalizedRequest.includes(o.id),
      );

      const title = isInquiry
        ? requestedVendorName || "Store Partner"
        : isRunner
        ? order?.runner?.name || "Assigned Runner"
        : order?.vendor || "Vendor Partner";

      const subtitle = isInquiry
        ? requestedVendorKind === "food"
          ? "Menu & dish inquiry"
          : "Store & product inquiry"
        : order
        ? `Order #${order.id.slice(0, 10)} · Direct communication`
        : isRunner
        ? "Assigned campus delivery runner"
        : "Store partner communication";

      const runnerIntro = order?.runner?.name
        ? `Hello! I'm ${order.runner.name}, your assigned QuickErrand runner. I'm handling your order delivery.`
        : "Hello! I'm your assigned QuickErrand runner for this order. Feel free to send any delivery instructions here.";

      const inquiryIntro =
        requestedVendorKind === "food"
          ? "Hello! Ask us about menu availability, custom dishes, or unlisted meals. We can send you a structured quote right here."
          : "Hello! Ask us about product availability or unlisted items. We can send you a structured quote right here.";

      const existingInquiry = isInquiry
        ? inquiryApi.getInquiryByConversation(normalizedRequest)
        : null;

      const initialMessages: ChatMessage[] = existingInquiry?.messages?.length
        ? existingInquiry.messages.map((m) => ({
            id: m.id,
            sender: m.author,
            body: m.body,
            sentAt: m.createdAt,
          }))
        : [
            {
              id: `welcome-${normalizedRequest}`,
              sender: isRunner ? "runner" : "vendor",
              body: isInquiry ? inquiryIntro : isRunner ? runnerIntro : `Hello! We are processing order #${order?.id.slice(0, 8) || ""}. Feel free to message us with any questions.`,
              sentAt: new Date().toISOString(),
            },
          ];

      const initialQuote = existingInquiry?.quote
        ? {
            id: existingInquiry.id,
            itemName: existingInquiry.quote.item,
            vendorId: existingInquiry.businessId,
            vendorName: existingInquiry.vendorName || title,
            quantity: existingInquiry.quote.quantity,
            unitPriceMinor: existingInquiry.quote.priceMinor,
            image: "/images/catalog/mamat-jollof.webp",
            expiresAt: existingInquiry.quote.expiresAt,
            status: (existingInquiry.quote.status || "pending") as "pending" | "approved",
          }
        : undefined;

      const newConversation: Conversation = {
        id: normalizedRequest,
        type: isRunner ? "runner" : "vendor",
        title,
        subtitle,
        unread: false,
        orderId: order?.id || requestedOrderId || undefined,
        messages: initialMessages,
        quote: initialQuote,
      };
      dispatch({ type: "ENSURE_CONVERSATION", conversation: newConversation });
      setSelectedId(normalizedRequest);
    } else if (!selectedId) {
      setSelectedId(normalizedRequest);
    }
  }, [
    normalizedRequest,
    requestedOrderId,
    requestedVendorId,
    requestedVendorName,
    requestedVendorKind,
    state.conversations,
    state.orders,
    dispatch,
    selectedId,
  ]);

  const conversations = useMemo(
    () =>
      state.conversations.filter(
        (item) =>
          (filter === "all" || item.type === filter) &&
          `${item.title} ${item.subtitle}`
            .toLowerCase()
            .includes(query.toLowerCase()),
      ),
    [state.conversations, filter, query],
  );
  const active =
    state.conversations.find(
      (item) => item.id === (selectedId || normalizedRequest || validRequest),
    ) ?? conversations[0];
  const showMobileChat =
    mobileChat || (Boolean(validRequest || normalizedRequest) && !dismissedDeepLink);

  const { effectiveOrderId, effectiveAliasId } = useMemo(() => {
    let orderId = active?.orderId;
    if (!orderId && active?.id.startsWith("runner-order-")) {
      orderId = active.id.replace("runner-order-", "");
    }
    if (!orderId && active?.id === "conversation-runner") {
      const orderWithRunner = state.orders.find(
        (o) => o.runner || o.service === "package" || o.status === "active",
      );
      orderId = orderWithRunner?.id;
    }

    const orderObj = state.orders.find(
      (o) => o.id === orderId || o.vendorConversationId === active?.id,
    );
    const aliasId = orderObj?.id !== orderId ? orderObj?.id : undefined;

    return {
      effectiveOrderId: orderId || orderObj?.id,
      effectiveAliasId: aliasId,
    };
  }, [active?.orderId, active?.id, state.orders]);

  const activeId = active?.id;
  const activeMessagesRef = useRef(active?.messages);
  activeMessagesRef.current = active?.messages;
  const activeQuoteRef = useRef(active?.quote);
  activeQuoteRef.current = active?.quote;

  // Sync with local storage, real-time events and backend API
  useEffect(() => {
    if (!effectiveOrderId || !activeId) return;

    let isMounted = true;
    const sync = async () => {
      // 1. Sync from local storage
      const localMsgs = chatApi.getLocalMessages(effectiveOrderId, effectiveAliasId);

      // 2. Sync from backend if UUID order
      let backendMsgs: BackendChatMessageDto[] = [];
      const targetBackendId =
        effectiveOrderId && effectiveOrderId.includes("-") && effectiveOrderId.length > 20
          ? effectiveOrderId
          : effectiveAliasId && effectiveAliasId.includes("-") && effectiveAliasId.length > 20
          ? effectiveAliasId
          : null;

      if (targetBackendId) {
        try {
          backendMsgs = await chatApi.getMessages(targetBackendId);
        } catch {
          // quiet fallback
        }
      }

      if (!isMounted) return;

      const currentActiveMsgs: LocalOrderChatMessage[] = (
        activeMessagesRef.current || []
      ).map((m) => ({
        id: m.id,
        sender: m.sender === "runner" ? "runner" : "buyer",
        body: m.body,
        sentAt: m.sentAt,
      }));

      const combinedLocal = [...currentActiveMsgs, ...localMsgs];
      const merged = mergeAndDeduplicateMessages(combinedLocal, backendMsgs, "buyer");

      const existing = activeMessagesRef.current || [];
      const hasChanged =
        merged.length !== existing.length ||
        merged.some(
          (m, idx) =>
            m.id !== existing[idx]?.id ||
            m.body !== existing[idx]?.body ||
            m.sender !== existing[idx]?.sender,
        );

      if (hasChanged && isMounted) {
        dispatch({
          type: "SYNC_CONVERSATION_MESSAGES",
          conversationId: activeId,
          messages: merged,
        });
      }
    };

    sync();
    const interval = setInterval(sync, 2500);

    const onChatUpdate = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (
        !detail ||
        detail.orderId === effectiveOrderId ||
        detail.aliasOrderId === effectiveOrderId ||
        (effectiveAliasId &&
          (detail.orderId === effectiveAliasId || detail.aliasOrderId === effectiveAliasId))
      ) {
        sync();
      }
    };
    window.addEventListener("quickerrand_chat_updated", onChatUpdate);

    return () => {
      isMounted = false;
      clearInterval(interval);
      window.removeEventListener("quickerrand_chat_updated", onChatUpdate);
    };
  }, [effectiveOrderId, effectiveAliasId, activeId, dispatch]);

  // Two-way real-time synchronization for storefront inquiries and structured quotes
  useEffect(() => {
    if (!activeId) return;
    const isVendorInquiry =
      activeId.startsWith("inquiry-") ||
      activeId === "conversation-store" ||
      activeId === "conversation-mamat";

    if (!isVendorInquiry) return;

    let isMounted = true;
    let isFetching = false;

    const syncFromLocal = () => {
      if (!isMounted) return;
      const inq = inquiryApi.getInquiryByConversation(activeId);
      if (!inq) return;

      const existingMessages = activeMessagesRef.current;
      const mappedMessages: ChatMessage[] = (inq.messages || []).map((m) => ({
        id: m.id,
        sender: m.author,
        body: m.body,
        sentAt: m.createdAt,
      }));

      // Preserve welcome message if present
      const firstWelcome = existingMessages.find((m) => m.id.startsWith("welcome-"));
      const combined =
        firstWelcome && !mappedMessages.some((m) => m.id === firstWelcome.id)
          ? [firstWelcome, ...mappedMessages]
          : mappedMessages;

      const activeQuote = inq.quote
        ? {
            id: inq.id,
            itemName: inq.quote.item,
            vendorId: inq.businessId,
            vendorName: inq.vendorName || "Store Partner",
            quantity: inq.quote.quantity,
            unitPriceMinor: inq.quote.priceMinor,
            image: "/images/catalog/mamat-jollof.webp",
            expiresAt: inq.quote.expiresAt,
            status: (inq.quote.status || "pending") as "pending" | "approved",
          }
        : undefined;

      const existingQuote = activeQuoteRef.current;
      const quoteChanged =
        Boolean(activeQuote) !== Boolean(existingQuote) ||
        (activeQuote &&
          existingQuote &&
          (activeQuote.itemName !== existingQuote.itemName ||
            activeQuote.quantity !== existingQuote.quantity ||
            activeQuote.unitPriceMinor !== existingQuote.unitPriceMinor ||
            activeQuote.expiresAt !== existingQuote.expiresAt ||
            activeQuote.status !== existingQuote.status));

      const hasChanged =
        combined.length !== existingMessages.length ||
        quoteChanged ||
        combined.some(
          (m, idx) =>
            m.id !== existingMessages[idx]?.id ||
            m.body !== existingMessages[idx]?.body ||
            m.sender !== existingMessages[idx]?.sender,
        );

      if (hasChanged && isMounted) {
        dispatch({
          type: "SYNC_CONVERSATION_MESSAGES",
          conversationId: activeId,
          messages: combined,
          quote: activeQuote,
        });
      }
    };

    const fetchFromNetwork = async () => {
      if (!isMounted || isFetching) return;
      isFetching = true;
      try {
        await inquiryApi.syncConversationInquiry(activeId);
      } catch {
        // silent
      } finally {
        isFetching = false;
      }
    };

    syncFromLocal();
    fetchFromNetwork();
    window.addEventListener("quickerrand_inquiry_updated", syncFromLocal);
    const interval = setInterval(fetchFromNetwork, 5000);

    return () => {
      isMounted = false;
      clearInterval(interval);
      window.removeEventListener("quickerrand_inquiry_updated", syncFromLocal);
    };
  }, [activeId, dispatch]);

  useEffect(() => {
    if (showMobileChat) chatHeadingRef.current?.focus();
  }, [showMobileChat, selectedId, validRequest]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!active || !draft.trim()) return;
    const text = draft.trim();
    const msgId = `buyer-msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const sentAt = new Date().toISOString();

    sendMessage(active.id, text);
    setNotice("Message sent.");
    setDraft("");

    if (
      active.type === "vendor" ||
      active.id.startsWith("inquiry-") ||
      active.id.startsWith("conversation-")
    ) {
      const vendorId =
        requestedVendorId ||
        active.id.replace("inquiry-", "").replace("conversation-", "");
      const buyerName =
        `${state.profile?.firstName || ""} ${state.profile?.lastName || ""}`.trim() ||
        "Campus Student";
      inquiryApi.recordBuyerMessage({
        conversationId: active.id,
        businessId: vendorId,
        vendorName: active.title,
        buyerName,
        buyerEmail: state.profile?.email,
        text,
      });
    }

    if (effectiveOrderId) {
      chatApi.saveLocalMessage(
        effectiveOrderId,
        {
          id: msgId,
          sender: "buyer",
          body: text,
          sentAt,
        },
        effectiveAliasId,
      );

      const targetBackendId =
        effectiveOrderId.includes("-") && effectiveOrderId.length > 20
          ? effectiveOrderId
          : effectiveAliasId && effectiveAliasId.includes("-") && effectiveAliasId.length > 20
          ? effectiveAliasId
          : null;

      if (targetBackendId) {
        try {
          await chatApi.sendMessage(targetBackendId, text);
        } catch (err) {
          console.warn("Backend chat error:", err);
        }
      }
    }
  }
  function approve() {
    if (!active?.quote) return;
    dispatch({
      type: "APPROVE_QUOTE",
      conversationId: active.id,
      cartItem: {
        id: `quote-${active.quote.id}`,
        productId: active.quote.id,
        vendorId: active.quote.vendorId,
        vendorName: active.quote.vendorName,
        name: active.quote.itemName,
        image: active.quote.image,
        unitPriceMinor: active.quote.unitPriceMinor,
        quantity: active.quote.quantity,
        options: ["Vendor quote"],
      },
    });
    inquiryApi.markQuoteApproved(active.id);
    setNotice(`${active.quote.itemName} quote approved and added to cart.`);
  }

  async function submitSupportTicket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supportSubject.trim() || !supportDetails.trim()) {
      setSupportError("Add a subject and enough detail for our support team to help.");
      return;
    }
    setSupportSubmitting(true);
    setSupportError("");
    try {
      await supportApi.createTicket({
        category: supportCategory,
        subject: supportSubject.trim(),
        description: supportDetails.trim(),
        orderId: requestedOrderId || active?.orderId,
      });
      setSupportSubmitted(true);
      setSupportSubject("");
      setSupportDetails("");
      setNotice("Support request submitted.");
    } catch {
      setSupportError("We could not submit your request. Please try again.");
    } finally {
      setSupportSubmitting(false);
    }
  }
  return (
    <BuyerPage
      eyebrow="Conversations"
      title="Messages"
      description="Speak with stores, assigned runners and QuickErrand Support."
    >
      <p className="sr-only" role="status" aria-live="polite">
        {notice}
      </p>
      <div className="grid min-h-[620px] overflow-hidden rounded-card border border-border bg-surface shadow-card md:grid-cols-[340px_minmax(0,1fr)]">
        <aside
          className={`${showMobileChat ? "hidden" : "flex"} min-h-0 flex-col border-r border-border md:flex`}
        >
          <div className="border-b border-border p-4">
            <label className="relative block">
              <span className="sr-only">Search conversations</span>
              <Search
                className="absolute top-3 left-3 text-text-muted"
                size={18}
              />
              <TextInput
                className="w-full pl-10"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search conversations"
              />
            </label>
            <div className="mt-3 flex gap-1 overflow-x-auto">
              {(["all", "vendor", "runner", "support"] as const).map((item) => (
                <button
                  key={item}
                  onClick={() => setFilter(item)}
                  className={`rounded-lg px-3 py-2 text-xs font-medium ${filter === item ? "bg-surface-brand-soft text-action" : "text-text-muted hover:bg-surface-subtle"}`}
                >
                  {item[0].toUpperCase() + item.slice(1)}
                </button>
              ))}
            </div>
          </div>
          <div className="overflow-y-auto">
            {conversations.map((conversation) => (
              <button
                key={conversation.id}
                className={`flex w-full items-start gap-3 border-b border-border p-4 text-left hover:bg-surface-subtle ${active?.id === conversation.id ? "bg-surface-brand-soft" : ""}`}
                onClick={(event) => {
                  lastConversationTrigger.current = event.currentTarget;
                  setSelectedId(conversation.id);
                  setDismissedDeepLink(false);
                  setMobileChat(true);
                }}
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-surface-subtle text-sm font-semibold text-action">
                  {conversation.title[0]}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium">
                      {conversation.title}
                    </span>
                    {conversation.unread && (
                      <span
                        className="size-2 rounded-full bg-action"
                        aria-label="Unread"
                      />
                    )}
                  </span>
                  <span className="mt-1 block truncate text-xs text-text-muted">
                    {conversation.subtitle}
                  </span>
                </span>
              </button>
            ))}
            {!conversations.length && (
              <p className="p-8 text-center text-sm text-text-muted">
                No conversations found.
              </p>
            )}
          </div>
        </aside>
        {active ? (
          <section
            className={`${showMobileChat ? "flex" : "hidden"} min-w-0 flex-col md:flex`}
            aria-label={`Conversation with ${active.title}`}
          >
            <header className="flex items-center gap-3 border-b border-border p-4">
              <button
                className="grid size-10 place-items-center rounded-xl hover:bg-surface-subtle md:hidden"
                onClick={() => {
                  setMobileChat(false);
                  setDismissedDeepLink(true);
                  requestAnimationFrame(() =>
                    lastConversationTrigger.current?.focus(),
                  );
                }}
                aria-label="Back to conversations"
              >
                <ArrowLeft size={19} />
              </button>
              <div>
                <h2
                  ref={chatHeadingRef}
                  tabIndex={-1}
                  className="text-sm font-semibold"
                >
                  {active.title}
                </h2>
                <p className="text-xs text-text-muted">{active.subtitle}</p>
              </div>
              {active.type === "support" && (
                <StatusPill tone="success">Official support</StatusPill>
              )}
            </header>
            <div className="flex-1 space-y-4 overflow-y-auto bg-canvas p-4 sm:p-6">
              {active.messages.map((message) => (
                <div
                  key={message.id}
                  className={`flex ${message.sender === "buyer" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm ${message.sender === "buyer" ? "bg-action text-on-action" : "border border-border bg-surface text-text"}`}
                  >
                    <p>{message.body}</p>
                    <time
                      className={`mt-1 block text-[11px] ${message.sender === "buyer" ? "text-white/80" : "text-text-muted"}`}
                    >
                      {new Date(message.sentAt).toLocaleTimeString("en-NG", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </time>
                  </div>
                </div>
              ))}
              {active.quote && (
                <article className="max-w-sm rounded-card border border-border bg-surface p-4 shadow-card">
                  <div className="flex gap-3">
                    <Image
                      className="size-16 rounded-xl object-cover"
                      src={active.quote.image}
                      width={64}
                      height={64}
                      alt=""
                    />
                    <div>
                      <p className="text-xs font-medium text-action">
                        Structured quote
                      </p>
                      <h3 className="mt-1 text-sm font-semibold">
                        {active.quote.itemName}
                      </h3>
                      <p className="mt-1 text-sm">
                        {formatNaira(active.quote.unitPriceMinor)} · Qty{" "}
                        {active.quote.quantity}
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 flex items-center gap-3">
                    {active.quote.status === "pending" ? (
                      <Button onClick={approve} className="flex-1">
                        <ShoppingCart size={16} /> Approve & add
                      </Button>
                    ) : (
                      <StatusPill tone="success">Quote approved</StatusPill>
                    )}
                    <Link className="text-sm text-action" href={routes.cart}>
                      View cart
                    </Link>
                  </div>
                </article>
              )}
              {active.type === "support" && (requestedNewTicket || !supportSubmitted) && (
                <form onSubmit={submitSupportTicket} className="rounded-card border border-border bg-surface p-4" aria-label="Contact QuickErrand Support">
                  <div className="flex items-start justify-between gap-3"><div><h3 className="text-sm font-medium">Start a support request</h3><p className="mt-1 text-xs leading-5 text-text-muted">Include an order reference when your request is about a delivery or payment.</p></div>{requestedOrderId && <StatusPill tone="neutral">Order attached</StatusPill>}</div>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2"><label className="grid gap-1 text-xs font-medium">Category<select value={supportCategory} onChange={(event) => setSupportCategory(event.target.value as SupportTicketCategory)} className="h-10 rounded-lg border border-border bg-surface px-3 text-sm"><option value="order">Order</option><option value="payment">Payment</option><option value="delivery">Delivery</option><option value="safety">Safety</option><option value="account">Account</option><option value="feedback">Feedback</option><option value="other">Other</option></select></label><label className="grid gap-1 text-xs font-medium">Subject<TextInput value={supportSubject} onChange={(event) => setSupportSubject(event.target.value)} placeholder="How can we help?" maxLength={120} required /></label></div>
                  <label className="mt-3 grid gap-1 text-xs font-medium">Details<textarea value={supportDetails} onChange={(event) => setSupportDetails(event.target.value)} placeholder="Tell us what happened and what you need help with." maxLength={2000} required className="min-h-24 rounded-lg border border-border bg-surface p-3 text-sm outline-none focus:border-action" /></label>
                  {supportError && <p role="alert" className="mt-3 text-xs text-danger">{supportError}</p>}
                  <div className="mt-3 flex justify-end"><Button disabled={supportSubmitting}>{supportSubmitting ? "Sending…" : "Submit request"}</Button></div>
                </form>
              )}
              {active.type === "support" && supportSubmitted && <p className="rounded-xl border border-success/20 bg-success-soft p-3 text-sm text-success">Your support request was received. We’ll reply here when there is an update.</p>}
            </div>
            <form
              className="flex gap-2 border-t border-border p-3"
              onSubmit={submit}
            >
              <label className="sr-only" htmlFor="message">
                Write a message
              </label>
              <TextInput
                id="message"
                className="min-w-0 flex-1"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Write a message…"
              />
              <Button className="px-4" aria-label="Send message">
                <Send size={17} />
              </Button>
            </form>
          </section>
        ) : (
          <div className="hidden place-items-center text-sm text-text-muted md:grid">
            Choose a conversation
          </div>
        )}
      </div>
    </BuyerPage>
  );
}
