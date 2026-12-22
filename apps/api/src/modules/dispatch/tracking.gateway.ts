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
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { Account } from "../auth/entities/account.entity";
import { AccountRoleType } from "../auth/entities/account-role.entity";
import { Order } from "../orders/entities/order.entity";
import { Vendor } from "../vendors/entities/vendor.entity";
import { FulfillmentJob } from "./entities/fulfillment-job.entity";
import { RunnerAssignment, AssignmentStatus } from "./entities/runner-assignment.entity";
import { RunnerService } from "../runners/runner.service";
import type { JwtPayload } from "../auth/jwt.strategy";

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
  namespace: "/tracking",
})
export class TrackingGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(TrackingGateway.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @InjectRepository(Account)
    private readonly accountRepo: Repository<Account>,
    @InjectRepository(Order)
    private readonly orderRepo: Repository<Order>,
    @InjectRepository(Vendor)
    private readonly vendorRepo: Repository<Vendor>,
    @InjectRepository(FulfillmentJob)
    private readonly jobRepo: Repository<FulfillmentJob>,
    @InjectRepository(RunnerAssignment)
    private readonly assignmentRepo: Repository<RunnerAssignment>,
    private readonly runnerService: RunnerService,
  ) {}

  async handleConnection(client: Socket) {
    const token = client.handshake.auth?.token;
    if (typeof token !== "string" || !token) {
      client.emit("error", { message: "Authentication is required for tracking" });
      client.disconnect(true);
      return;
    }

    try {
      const payload = await this.jwtService.verifyAsync<JwtPayload>(token, {
        secret: this.configService.get<string>("JWT_SECRET"),
      });
      const account = await this.accountRepo.findOne({
        where: { id: payload.sub },
        relations: ["roles"],
      });
      if (!account?.isActive) throw new Error("Inactive account");
      client.data.actor = {
        id: account.id,
        roles: account.roles?.map((role) => role.role) || [],
      };
      this.logger.debug(`Authenticated tracking client connected: ${client.id}`);
    } catch {
      client.emit("error", { message: "Tracking session is invalid" });
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket) {
    this.logger.debug(`Tracking client disconnected: ${client.id}`);
  }

  @SubscribeMessage("join_order_tracking")
  async handleJoinOrder(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { orderId: string },
  ) {
    if (!data?.orderId) {
      return { event: "error", message: "orderId is required" };
    }
    if (!(await this.canAccessOrder(client, data.orderId))) {
      return { event: "error", message: "You are not allowed to track this order" };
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
  async handleJoinRunner(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { runnerId: string },
  ) {
    if (!data?.runnerId) {
      return { event: "error", message: "runnerId is required" };
    }
    const actor = this.getActor(client);
    const runner = actor ? await this.runnerService.getProfileById(data.runnerId) : null;
    if (!runner || runner.accountId !== actor?.id) {
      return { event: "error", message: "You are not allowed to access this runner channel" };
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
    const actor = this.getActor(client);
    if (!actor || actor.id !== data.userId) {
      return { event: "error", message: "You are not allowed to access this user channel" };
    }
    const room = `user:${data.userId}`;
    client.join(room);
    this.logger.log(`User ${client.id} joined channel: ${room}`);
    return { event: "joined_user_channel", room };
  }

  @SubscribeMessage("runner_location_update")
  async handleLocationUpdate(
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
    if (!(await this.isAssignedRunner(client, data.orderId))) {
      return { event: "error", message: "Only the assigned runner may share this location" };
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

  private getActor(client: Socket): { id: string; roles: string[] } | null {
    const actor = client.data.actor;
    return actor?.id && Array.isArray(actor.roles) ? actor : null;
  }

  private async canAccessOrder(client: Socket, orderId: string): Promise<boolean> {
    const actor = this.getActor(client);
    if (!actor) return false;
    if (actor.roles.includes(AccountRoleType.SUPER_ADMIN)) return true;

    const order = await this.orderRepo.findOne({ where: { id: orderId } });
    if (!order) return false;
    if (order.buyerId === actor.id) return true;

    if (order.vendorId) {
      const vendor = await this.vendorRepo.findOne({ where: { id: order.vendorId } });
      if (vendor?.ownerId === actor.id) return true;
    }

    return this.isAssignedRunner(client, orderId);
  }

  private async isAssignedRunner(client: Socket, orderId: string): Promise<boolean> {
    const actor = this.getActor(client);
    if (!actor) return false;
    const job = await this.jobRepo.findOne({ where: { orderId } });
    if (!job) return false;
    const assignment = await this.assignmentRepo.findOne({
      where: { jobId: job.id, status: AssignmentStatus.ACCEPTED },
    });
    if (!assignment) return false;
    const runner = await this.runnerService.getProfileById(assignment.runnerId);
    return runner?.accountId === actor.id;
  }
}
