import { describe, it, expect, vi, beforeEach } from "vitest";
import { TrackingGateway } from "../src/modules/dispatch/tracking.gateway";
import { Socket, Server } from "socket.io";

describe("TrackingGateway", () => {
  let gateway: TrackingGateway;
  let mockServer: Partial<Server>;
  let mockSocket: Partial<Socket>;
  let toRoomMock: any;
  let orderRepo: any;
  let vendorRepo: any;
  let jobRepo: any;
  let assignmentRepo: any;
  let runnerService: any;
  let accountRepo: any;

  beforeEach(() => {
    orderRepo = { findOne: vi.fn() };
    vendorRepo = { findOne: vi.fn(), manager: { findOne: vi.fn().mockResolvedValue(null) } };
    accountRepo = { findOne: vi.fn().mockResolvedValue({ id: "buyer-1", isActive: true }) };
    jobRepo = { findOne: vi.fn() };
    assignmentRepo = { findOne: vi.fn() };
    runnerService = { getProfileById: vi.fn() };
    gateway = new TrackingGateway(
      { verifyAsync: vi.fn() } as any,
      { get: vi.fn() } as any,
      accountRepo,
      orderRepo,
      vendorRepo,
      jobRepo,
      assignmentRepo,
      runnerService,
    );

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
      data: { actor: { id: "buyer-1", roles: [] }, exp: Math.floor(Date.now() / 1000) + 600 },
      emit: vi.fn(),
      disconnect: vi.fn() as any,
    };

    gateway.server = mockServer as Server;
  });

  it("should join order tracking room for the order buyer", async () => {
    orderRepo.findOne.mockResolvedValue({ id: "order-456", buyerId: "buyer-1" });
    const res = await gateway.handleJoinOrder(mockSocket as Socket, { orderId: "order-456" });

    expect(mockSocket.join).toHaveBeenCalledWith("order:order-456");
    expect(res).toEqual({
      event: "joined_order_tracking",
      room: "order:order-456",
    });
  });

  it("should return error when joining without orderId", async () => {
    const res = await gateway.handleJoinOrder(mockSocket as Socket, {} as any);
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

  it("should broadcast runner location only from the assigned runner", async () => {
    const locationUpdate = {
      orderId: "order-456",
      latitude: 11.152,
      longitude: 7.648,
      heading: 90,
      speedMps: 4.5,
    };

    jobRepo.findOne.mockResolvedValue({ id: "job-1" });
    assignmentRepo.findOne.mockResolvedValue({ runnerId: "runner-1" });
    runnerService.getProfileById.mockResolvedValue({ id: "runner-1", accountId: "buyer-1" });
    const res = await gateway.handleLocationUpdate(mockSocket as Socket, locationUpdate);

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

  it("rejects an unassigned client from joining order tracking", async () => {
    orderRepo.findOne.mockResolvedValue({ id: "order-456", buyerId: "another-buyer" });
    jobRepo.findOne.mockResolvedValue(null);
    const res = await gateway.handleJoinOrder(mockSocket as Socket, { orderId: "order-456" });
    expect(res).toEqual({ event: "error", message: "You are not allowed to track this order" });
    expect(mockSocket.join).not.toHaveBeenCalled();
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

  it("disconnects on events once the token has expired or the account is suspended", async () => {
    orderRepo.findOne.mockResolvedValue({ id: "order-456", buyerId: "buyer-1" });
    mockSocket.data.exp = Math.floor(Date.now() / 1000) - 1;
    await gateway.handleJoinOrder(mockSocket as Socket, { orderId: "order-456" });
    expect(mockSocket.disconnect).toHaveBeenCalledWith(true);
    expect(mockSocket.join).not.toHaveBeenCalled();

    mockSocket.data.exp = Math.floor(Date.now() / 1000) + 600;
    accountRepo.findOne.mockResolvedValue({ id: "buyer-1", isActive: false });
    await gateway.handleJoinOrder(mockSocket as Socket, { orderId: "order-456" });
    expect(mockSocket.join).not.toHaveBeenCalled();
  });

  it("disconnectAccount drops every socket of the account; periodic recheck leaves rooms no longer allowed", async () => {
    const disconnectSockets = vi.fn();
    const remote = { data: mockSocket.data, rooms: new Set(["order:order-456"]), leave: vi.fn(), disconnect: vi.fn() };
    (gateway as any).server = { in: vi.fn(() => ({ disconnectSockets })), fetchSockets: vi.fn(async () => [remote]) };
    gateway.disconnectAccount("buyer-1");
    expect(disconnectSockets).toHaveBeenCalledWith(true);

    orderRepo.findOne.mockResolvedValue({ id: "order-456", buyerId: "someone-else" });
    jobRepo.findOne.mockResolvedValue(null);
    await gateway.recheckAllSockets();
    expect(remote.leave).toHaveBeenCalledWith("order:order-456");
    expect(remote.disconnect).not.toHaveBeenCalled();
  });
});
