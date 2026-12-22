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
import { Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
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
import { resolveVendorMember } from "../vendors/vendor.service";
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
export class TrackingGateway implements OnGatewayConnection, OnGatewayDisconnect, OnModuleInit, OnModuleDestroy {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(TrackingGateway.name);
  private recheckTimer?: NodeJS.Timeout;
  static readonly RECHECK_INTERVAL_MS = 60_000;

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
      client.data.exp = payload.exp;
      client.join(`account:${account.id}`);
      this.logger.debug(`Authenticated tracking client connected: ${client.id}`);
    } catch {
      client.emit("error", { message: "Tracking session is invalid" });
      client.disconnect(true);
    }
  }

  onModuleInit() {
    this.recheckTimer = setInterval(() => {
      this.recheckAllSockets().catch((err) => this.logger.warn(`Tracking session recheck failed: ${err.message}`));
    }, TrackingGateway.RECHECK_INTERVAL_MS);
    this.recheckTimer.unref?.();
  }

  onModuleDestroy() {
    if (this.recheckTimer) clearInterval(this.recheckTimer);
  }

  /** Called on account suspension / session revocation: drops every live socket of the account. */
  disconnectAccount(accountId: string): void {
    this.server?.in(`account:${accountId}`).disconnectSockets(true);
  }

  /** A runner who is no longer assigned stops receiving the order's live updates. */
  evictFromOrder(orderId: string, accountId: string): void {
    this.server?.in(`account:${accountId}`).socketsLeave(`order:${orderId}`);
  }

  /** Every 60 s: expired/suspended sessions are dropped and order rooms re-authorized. */
  async recheckAllSockets(): Promise<void> {
    if (!this.server) return;
    const sockets = await this.server.fetchSockets();
    for (const socket of sockets) {
      const client = socket as unknown as Socket;
      if (!(await this.isSessionValid(client))) {
        socket.disconnect(true);
        continue;
      }
      for (const room of socket.rooms) {
        if (room.startsWith("order:") && !(await this.canAccessOrder(client, room.slice("order:".length)))) {
          socket.leave(room);
        }
      }
    }
  }

  /** Token not expired and account still active. */
  private async isSessionValid(client: Socket): Promise<boolean> {
    const actor = this.getActor(client);
    if (!actor) return false;
    const exp = client.data?.exp;
    if (typeof exp === "number" && exp * 1000 <= Date.now()) return false;
    const account = await this.accountRepo.findOne({ where: { id: actor.id } });
    return !!account?.isActive;
  }

  /** Re-checked on every inbound event; an invalid session is disconnected. */
  private async ensureSession(client: Socket): Promise<boolean> {
    if (await this.isSessionValid(client)) return true;
    client.emit?.("error", { message: "Tracking session has expired" });
    client.disconnect?.(true);
    return false;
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
    if (!(await this.ensureSession(client))) return { event: "error", message: "Tracking session is invalid" };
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
    if (!(await this.ensureSession(client))) return { event: "error", message: "Tracking session is invalid" };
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
  async handleJoinUser(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { userId: string },
  ) {
    if (!data?.userId) {
      return { event: "error", message: "userId is required" };
    }
    if (!(await this.ensureSession(client))) return { event: "error", message: "Tracking session is invalid" };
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
    if (
      !data?.orderId ||
      typeof data.latitude !== "number" ||
      typeof data.longitude !== "number" ||
      Math.abs(data.latitude) > 90 ||
      Math.abs(data.longitude) > 180
    ) {
      return { event: "error", message: "Invalid location update payload" };
    }
    if (!(await this.ensureSession(client))) return { event: "error", message: "Tracking session is invalid" };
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

  /** Generic event to everyone authorized into the order room (e.g. chat:message). */
  emitToOrder(orderId: string, event: string, payload: unknown): void {
    this.server?.to(`order:${orderId}`).emit(event, payload);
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
      const isMember = await resolveVendorMember(this.vendorRepo.manager, order.vendorId, actor.id)
        .then(() => true)
        .catch(() => false);
      if (isMember) return true;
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
