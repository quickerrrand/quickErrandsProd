import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from "@nestjs/websockets";
import { Server, Socket } from "socket.io";
import { Logger } from "@nestjs/common";

export interface RunnerPositionPayload {
  orderId: string;
  latitude: number;
  longitude: number;
  heading?: number;
  speedMps?: number;
  timestamp: string;
}

export interface OrderStatusPayload {
  orderId: string;
  status: string;
  message?: string;
  timestamp: string;
}

@WebSocketGateway({
  cors: { origin: "*" },
  namespace: "/tracking",
})
export class TrackingGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(TrackingGateway.name);

  handleConnection(client: Socket) {
    this.logger.debug(`Tracking client connected: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    this.logger.debug(`Tracking client disconnected: ${client.id}`);
  }

  @SubscribeMessage("join_order_tracking")
  handleJoinOrder(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { orderId: string },
  ) {
    if (!data?.orderId) {
      return { event: "error", message: "orderId is required" };
    }
    const room = `order:${data.orderId}`;
    client.join(room);
    this.logger.log(`Client ${client.id} joined tracking room: ${room}`);
    return { event: "joined_order_tracking", room };
  }

  @SubscribeMessage("leave_order_tracking")
  handleLeaveOrder(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { orderId: string },
  ) {
    if (!data?.orderId) {
      return { event: "error", message: "orderId is required" };
    }
    const room = `order:${data.orderId}`;
    client.leave(room);
    this.logger.log(`Client ${client.id} left tracking room: ${room}`);
    return { event: "left_order_tracking", room };
  }

  @SubscribeMessage("join_runner_channel")
  handleJoinRunner(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { runnerId: string },
  ) {
    if (!data?.runnerId) {
      return { event: "error", message: "runnerId is required" };
    }
    const room = `runner:${data.runnerId}`;
    client.join(room);
    this.logger.log(`Runner ${client.id} joined channel: ${room}`);
    return { event: "joined_runner_channel", room };
  }

  @SubscribeMessage("leave_runner_channel")
  handleLeaveRunner(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { runnerId: string },
  ) {
    if (!data?.runnerId) {
      return { event: "error", message: "runnerId is required" };
    }
    const room = `runner:${data.runnerId}`;
    client.leave(room);
    this.logger.log(`Runner ${client.id} left channel: ${room}`);
    return { event: "left_runner_channel", room };
  }

  @SubscribeMessage("join_user_channel")
  handleJoinUser(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { userId: string },
  ) {
    if (!data?.userId) {
      return { event: "error", message: "userId is required" };
    }
    const room = `user:${data.userId}`;
    client.join(room);
    this.logger.log(`User ${client.id} joined channel: ${room}`);
    return { event: "joined_user_channel", room };
  }

  @SubscribeMessage("runner_location_update")
  handleLocationUpdate(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    data: {
      orderId: string;
      latitude: number;
      longitude: number;
      heading?: number;
      speedMps?: number;
    },
  ) {
    if (!data?.orderId || typeof data.latitude !== "number" || typeof data.longitude !== "number") {
      return { event: "error", message: "Invalid location update payload" };
    }
    const room = `order:${data.orderId}`;
    const payload: RunnerPositionPayload = {
      orderId: data.orderId,
      latitude: data.latitude,
      longitude: data.longitude,
      heading: data.heading,
      speedMps: data.speedMps,
      timestamp: new Date().toISOString(),
    };
    this.server?.to(room).emit("live_runner_position", payload);
    return { event: "location_broadcasted", payload };
  }

  /**
   * Programmatic broadcast for backend services (e.g. runner REST heartbeat or simulated runner worker)
   */
  broadcastRunnerLocation(
    orderId: string,
    data: { latitude: number; longitude: number; heading?: number; speedMps?: number },
  ): void {
    if (!this.server) return;
    const room = `order:${orderId}`;
    const payload: RunnerPositionPayload = {
      orderId,
      latitude: data.latitude,
      longitude: data.longitude,
      heading: data.heading,
      speedMps: data.speedMps,
      timestamp: new Date().toISOString(),
    };
    this.server.to(room).emit("live_runner_position", payload);
  }

  /**
   * Programmatic broadcast for order status changes
   */
  broadcastOrderStatus(orderId: string, status: string, message?: string): void {
    if (!this.server) return;
    const room = `order:${orderId}`;
    const payload: OrderStatusPayload = {
      orderId,
      status,
      message,
      timestamp: new Date().toISOString(),
    };
    this.server.to(room).emit("order_status_update", payload);
  }

  /**
   * High-priority real-time alert sent directly to a specific runner's device
   */
  broadcastRunnerOffer(runnerId: string, offerPayload: any): void {
    if (!this.server) return;
    const room = `runner:${runnerId}`;
    this.server.to(room).emit("runner_new_offer", {
      ...offerPayload,
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * Real-time notification delivered to a user's channel
   */
  broadcastUserNotification(userId: string, notificationPayload: any): void {
    if (!this.server) return;
    const room = `user:${userId}`;
    this.server.to(room).emit("user_notification", {
      ...notificationPayload,
      timestamp: new Date().toISOString(),
    });
  }
}
