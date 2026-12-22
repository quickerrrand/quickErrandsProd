import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { chatApi } from "@/lib/api/chat.api";
import { orderApi } from "@/lib/api/order.api";
import { MessagesScreen } from "./messages-screen";

vi.mock("@/features/session/session-provider", () => ({ useSession: () => ({ user: { id: "u1" } }) }));
vi.mock("@/features/buyer-state/buyer-demo-provider", () => ({
  useBuyerDemo: () => ({ state: { cart: [] }, addCartItem: vi.fn() }),
}));
vi.mock("@/components/layout/buyer-page", () => ({
  BuyerPage: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));
vi.mock("@/lib/api/order.api", async (original) => ({
  ...(await original<typeof import("@/lib/api/order.api")>()),
  mapBackendOrderToDemoOrder: (order: { id: string }) => ({ id: order.id, status: "active", title: "Jollof", orderNumber: "QE1" }),
}));

describe("MessagesScreen", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState(null, "", "/messages?orderId=o1");
    vi.spyOn(orderApi, "listMyOrders").mockResolvedValue([{ id: "o1" }] as never);
  });

  it("marks a message Sent only after the server acknowledges it and offers Retry on failure", async () => {
    const user = userEvent.setup();
    const server: Array<{ id: string; senderId: string; messageText: string; createdAt: string }> = [];
    vi.spyOn(chatApi, "getMessages").mockImplementation(async () => server as never);
    const send = vi
      .spyOn(chatApi, "sendMessage")
      .mockRejectedValueOnce(new Error("offline"))
      .mockImplementationOnce(async (_order, text) => {
        server.push({ id: "m1", senderId: "u1", messageText: text, createdAt: new Date().toISOString() });
        return server[0] as never;
      });
    render(<MessagesScreen />);

    await user.type(await screen.findByLabelText("Message"), "On my way down");
    await user.click(screen.getByRole("button", { name: "Send message" }));
    const retry = await screen.findByRole("button", { name: "Not sent · Retry" });
    expect(screen.queryByText(/· Sent/)).not.toBeInTheDocument();

    await user.click(retry);
    await waitFor(() => expect(screen.getByText(/· Sent/)).toBeInTheDocument());
    expect(send).toHaveBeenCalledTimes(2);
  });
});
