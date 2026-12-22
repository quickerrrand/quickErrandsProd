import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import {
  subscribeToRunnerAlerts,
  subscribeToOrderChat,
  subscribeToOrderTracking,
  emitRunnerLocation,
  getTrackingSocket,
  disconnectTrackingSocket,
} from "./tracking-socket";
import { io } from "socket.io-client";

type Handler = (data?: unknown) => void;
type MockSocket = { emit: Mock; __trigger: (event: string, data?: unknown) => void };

vi.mock("./api-client", () => ({
  getStoredToken: vi.fn(() => "test-access-token"),
}));

vi.mock("socket.io-client", () => {
  const listeners: Record<string, Handler[]> = {};
  const mockSocket = {
    connected: false,
    connect: vi.fn().mockImplementation(() => {
      mockSocket.connected = true;
      listeners["connect"]?.forEach((fn) => fn());
    }),
    disconnect: vi.fn().mockImplementation(() => {
      mockSocket.connected = false;
      listeners["disconnect"]?.forEach((fn) => fn());
    }),
    emit: vi.fn(),
    on: vi.fn().mockImplementation((event: string, handler: Handler) => {
      if (!listeners[event]) listeners[event] = [];
      listeners[event].push(handler);
    }),
    off: vi.fn().mockImplementation((event: string, handler: Handler) => {
      if (listeners[event]) {
        listeners[event] = listeners[event].filter((h) => h !== handler);
      }
    }),
    __trigger: (event: string, data?: unknown) => {
      listeners[event]?.forEach((fn) => fn(data));
    },
    __reset: () => {
      Object.keys(listeners).forEach((k) => delete listeners[k]);
      mockSocket.connected = false;
    },
  };
  return {
    io: vi.fn().mockReturnValue(mockSocket),
  };
});

describe("Tracking Socket - Runner Alerts", () => {
  beforeEach(() => {
    disconnectTrackingSocket();
  });

  it("joins runner channel on connect and receives new offer alerts", () => {
    const socket = getTrackingSocket() as unknown as MockSocket;
    const onOffer = vi.fn();
    const onConn = vi.fn();

    const unsub = subscribeToRunnerAlerts("runner-777", onOffer, onConn);

    // Socket should have called connect and joined runner channel
    expect(socket.emit).toHaveBeenCalledWith("join_runner_channel", {
      runnerId: "runner-777",
    });
    expect(onConn).toHaveBeenCalledWith(true);

    // Simulate incoming offer broadcast
    const offerPayload = {
      offerId: "off-1",
      jobId: "job-1",
      orderNumber: "QE-1234",
      serviceType: "FOOD_AND_DRINKS",
      pickupAddress: "Sub Annex",
      dropoffAddress: "Danfodio Hall",
      estimatedEarningsKobo: 75000,
      expiresAt: new Date(Date.now() + 45000).toISOString(),
      timestamp: new Date().toISOString(),
    };

    socket.__trigger("runner_new_offer", offerPayload);
    expect(onOffer).toHaveBeenCalledWith(offerPayload);

    // Cleanup / Unsubscribe
    unsub();
    expect(socket.emit).toHaveBeenCalledWith("leave_runner_channel", {
      runnerId: "runner-777",
    });
  });

  it("sends the access token through Socket.IO auth rather than the URL", () => {
    getTrackingSocket();
    expect(io).toHaveBeenCalledWith(
      expect.stringContaining("/tracking"),
      expect.objectContaining({ auth: { token: "test-access-token" } }),
    );
  });

  it("emits runner GPS location updates to tracking room", () => {
    const socket = getTrackingSocket() as unknown as MockSocket;
    emitRunnerLocation("order-999", {
      latitude: 11.152,
      longitude: 7.649,
      heading: 90,
      speedMps: 4.5,
    });

    expect(socket.emit).toHaveBeenCalledWith("runner_location_update", {
      orderId: "order-999",
      latitude: 11.152,
      longitude: 7.649,
      heading: 90,
      speedMps: 4.5,
    });
  });

  it("delivers chat messages for one order and leaves the shared room only after the last subscriber", () => {
    const socket = getTrackingSocket() as unknown as MockSocket;
    socket.emit.mockClear();
    const onMessage = vi.fn();
    const unsubChat = subscribeToOrderChat("order-1", onMessage);
    const unsubTracking = subscribeToOrderTracking("order-1", vi.fn());
    expect(socket.emit).toHaveBeenCalledWith("join_order_tracking", { orderId: "order-1" });

    socket.__trigger("chat:message", { id: "m1", orderId: "order-1", messageText: "hi" });
    socket.__trigger("chat:message", { id: "m2", orderId: "order-2", messageText: "other order" });
    expect(onMessage).toHaveBeenCalledTimes(1);
    expect(onMessage).toHaveBeenCalledWith(expect.objectContaining({ id: "m1" }));

    unsubChat();
    expect(socket.emit).not.toHaveBeenCalledWith("leave_order_tracking", { orderId: "order-1" });
    unsubTracking();
    expect(socket.emit).toHaveBeenCalledWith("leave_order_tracking", { orderId: "order-1" });
  });
});
