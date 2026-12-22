import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { chatApi, type BackendChatMessageDto } from "@/lib/api/chat.api";
import * as socket from "@/lib/api/tracking-socket";
import { useOrderChat } from "./use-order-chat";

const msg = (id: string, at: string): BackendChatMessageDto => ({ id, orderId: "o1", senderId: "u2", messageText: id, isRead: false, createdAt: at });

afterEach(() => vi.restoreAllMocks());

describe("useOrderChat", () => {
  it("loads over REST, appends live socket messages once, and stops polling while connected", async () => {
    let push: (m: BackendChatMessageDto) => void = () => undefined;
    let setConnected: (c: boolean) => void = () => undefined;
    const unsubscribe = vi.fn();
    vi.spyOn(socket, "subscribeToOrderChat").mockImplementation((_id, onMessage, onConn) => {
      push = onMessage;
      setConnected = onConn!;
      return unsubscribe;
    });
    const get = vi.spyOn(chatApi, "getMessages").mockResolvedValue([msg("m1", "2026-12-22T10:00:00Z")]);

    const { result, unmount } = renderHook(() => useOrderChat("o1"));
    await waitFor(() => expect(result.current.messages?.map((m) => m.id)).toEqual(["m1"]));
    act(() => setConnected(true));
    await waitFor(() => expect(result.current.connected).toBe(true));
    const callsAfterConnect = get.mock.calls.length;

    act(() => {
      push(msg("m2", "2026-12-22T10:01:00Z"));
      push(msg("m2", "2026-12-22T10:01:00Z"));
    });
    expect(result.current.messages?.map((m) => m.id)).toEqual(["m1", "m2"]);
    expect(get.mock.calls.length).toBe(callsAfterConnect);

    unmount();
    expect(unsubscribe).toHaveBeenCalled();
  });
});
