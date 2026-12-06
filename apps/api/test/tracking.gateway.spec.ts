import { describe, it, expect, vi, beforeEach } from "vitest";
import { TrackingGateway } from "../src/modules/dispatch/tracking.gateway";
import { Socket, Server } from "socket.io";

describe("TrackingGateway", () => {
  let gateway: TrackingGateway;
  let mockServer: Partial<Server>;
  let mockSocket: Partial<Socket>;
  let toRoomMock: any;

  beforeEach(() => {
    gateway = new TrackingGateway();

    toRoomMock = {
      emit: vi.fn(),
    };

    mockServer = {
      to: vi.fn().mockReturnValue(toRoomMock),
    };

    mockSocket = {
      id: "socket-123",
      join: vi.fn(),
      leave: vi.fn(),
    };

    gateway.server = mockServer as Server;
  });

  it("should join order tracking room when handleJoinOrder is called", () => {
    const res = gateway.handleJoinOrder(mockSocket as Socket, { orderId: "order-456" });

    expect(mockSocket.join).toHaveBeenCalledWith("order:order-456");
    expect(res).toEqual({
      event: "joined_order_tracking",
      room: "order:order-456",
    });
  });

  it("should return error when joining without orderId", () => {
    const res = gateway.handleJoinOrder(mockSocket as Socket, {} as any);
    expect(res).toEqual({
      event: "error",
      message: "orderId is required",
    });
    expect(mockSocket.join).not.toHaveBeenCalled();
  });

  it("should leave order tracking room when handleLeaveOrder is called", () => {
    const res = gateway.handleLeaveOrder(mockSocket as Socket, { orderId: "order-456" });

    expect(mockSocket.leave).toHaveBeenCalledWith("order:order-456");
    expect(res).toEqual({
      event: "left_order_tracking",
      room: "order:order-456",
    });
  });

  it("should broadcast runner location to room when handleLocationUpdate is received", () => {
    const locationUpdate = {
      orderId: "order-456",
      latitude: 11.152,
      longitude: 7.648,
      heading: 90,
      speedMps: 4.5,
    };

    const res = gateway.handleLocationUpdate(mockSocket as Socket, locationUpdate);

    expect(mockServer.to).toHaveBeenCalledWith("order:order-456");
    expect(toRoomMock.emit).toHaveBeenCalledWith("live_runner_position", expect.objectContaining({
      orderId: "order-456",
      latitude: 11.152,
      longitude: 7.648,
      heading: 90,
      speedMps: 4.5,
    }));
    expect(res.event).toBe("location_broadcasted");
  });

  it("should programmatic broadcast runner location via broadcastRunnerLocation", () => {
    gateway.broadcastRunnerLocation("order-789", {
      latitude: 11.144,
      longitude: 7.645,
    });

    expect(mockServer.to).toHaveBeenCalledWith("order:order-789");
    expect(toRoomMock.emit).toHaveBeenCalledWith("live_runner_position", expect.objectContaining({
      orderId: "order-789",
      latitude: 11.144,
      longitude: 7.645,
    }));
  });

  it("should programmatic broadcast order status via broadcastOrderStatus", () => {
    gateway.broadcastOrderStatus("order-789", "OUT_FOR_DELIVERY", "Runner is on the way");

    expect(mockServer.to).toHaveBeenCalledWith("order:order-789");
    expect(toRoomMock.emit).toHaveBeenCalledWith("order_status_update", expect.objectContaining({
      orderId: "order-789",
      status: "OUT_FOR_DELIVERY",
      message: "Runner is on the way",
    }));
  });
});
