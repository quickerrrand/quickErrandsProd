"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var TrackingGateway_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.TrackingGateway = void 0;
const websockets_1 = require("@nestjs/websockets");
const socket_io_1 = require("socket.io");
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const jwt_1 = require("@nestjs/jwt");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const account_entity_1 = require("../auth/entities/account.entity");
const account_role_entity_1 = require("../auth/entities/account-role.entity");
const order_entity_1 = require("../orders/entities/order.entity");
const vendor_entity_1 = require("../vendors/entities/vendor.entity");
const fulfillment_job_entity_1 = require("./entities/fulfillment-job.entity");
const runner_assignment_entity_1 = require("./entities/runner-assignment.entity");
const runner_service_1 = require("../runners/runner.service");
let TrackingGateway = TrackingGateway_1 = class TrackingGateway {
    jwtService;
    configService;
    accountRepo;
    orderRepo;
    vendorRepo;
    jobRepo;
    assignmentRepo;
    runnerService;
    server;
    logger = new common_1.Logger(TrackingGateway_1.name);
    constructor(jwtService, configService, accountRepo, orderRepo, vendorRepo, jobRepo, assignmentRepo, runnerService) {
        this.jwtService = jwtService;
        this.configService = configService;
        this.accountRepo = accountRepo;
        this.orderRepo = orderRepo;
        this.vendorRepo = vendorRepo;
        this.jobRepo = jobRepo;
        this.assignmentRepo = assignmentRepo;
        this.runnerService = runnerService;
    }
    async handleConnection(client) {
        const token = client.handshake.auth?.token;
        if (typeof token !== "string" || !token) {
            client.emit("error", { message: "Authentication is required for tracking" });
            client.disconnect(true);
            return;
        }
        try {
            const payload = await this.jwtService.verifyAsync(token, {
                secret: this.configService.get("JWT_SECRET"),
            });
            const account = await this.accountRepo.findOne({
                where: { id: payload.sub },
                relations: ["roles"],
            });
            if (!account?.isActive)
                throw new Error("Inactive account");
            client.data.actor = {
                id: account.id,
                roles: account.roles?.map((role) => role.role) || [],
            };
            this.logger.debug(`Authenticated tracking client connected: ${client.id}`);
        }
        catch {
            client.emit("error", { message: "Tracking session is invalid" });
            client.disconnect(true);
        }
    }
    handleDisconnect(client) {
        this.logger.debug(`Tracking client disconnected: ${client.id}`);
    }
    async handleJoinOrder(client, data) {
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
    handleLeaveOrder(client, data) {
        if (!data?.orderId) {
            return { event: "error", message: "orderId is required" };
        }
        const room = `order:${data.orderId}`;
        client.leave(room);
        this.logger.log(`Client ${client.id} left tracking room: ${room}`);
        return { event: "left_order_tracking", room };
    }
    async handleJoinRunner(client, data) {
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
    handleLeaveRunner(client, data) {
        if (!data?.runnerId) {
            return { event: "error", message: "runnerId is required" };
        }
        const room = `runner:${data.runnerId}`;
        client.leave(room);
        this.logger.log(`Runner ${client.id} left channel: ${room}`);
        return { event: "left_runner_channel", room };
    }
    handleJoinUser(client, data) {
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
    async handleLocationUpdate(client, data) {
        if (!data?.orderId || typeof data.latitude !== "number" || typeof data.longitude !== "number") {
            return { event: "error", message: "Invalid location update payload" };
        }
        if (!(await this.isAssignedRunner(client, data.orderId))) {
            return { event: "error", message: "Only the assigned runner may share this location" };
        }
        const room = `order:${data.orderId}`;
        const payload = {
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
    broadcastRunnerLocation(orderId, data) {
        if (!this.server)
            return;
        const room = `order:${orderId}`;
        const payload = {
            orderId,
            latitude: data.latitude,
            longitude: data.longitude,
            heading: data.heading,
            speedMps: data.speedMps,
            timestamp: new Date().toISOString(),
        };
        this.server.to(room).emit("live_runner_position", payload);
    }
    broadcastOrderStatus(orderId, status, message) {
        if (!this.server)
            return;
        const room = `order:${orderId}`;
        const payload = {
            orderId,
            status,
            message,
            timestamp: new Date().toISOString(),
        };
        this.server.to(room).emit("order_status_update", payload);
    }
    broadcastRunnerOffer(runnerId, offerPayload) {
        if (!this.server)
            return;
        const room = `runner:${runnerId}`;
        this.server.to(room).emit("runner_new_offer", {
            ...offerPayload,
            timestamp: new Date().toISOString(),
        });
    }
    broadcastUserNotification(userId, notificationPayload) {
        if (!this.server)
            return;
        const room = `user:${userId}`;
        this.server.to(room).emit("user_notification", {
            ...notificationPayload,
            timestamp: new Date().toISOString(),
        });
    }
    getActor(client) {
        const actor = client.data.actor;
        return actor?.id && Array.isArray(actor.roles) ? actor : null;
    }
    async canAccessOrder(client, orderId) {
        const actor = this.getActor(client);
        if (!actor)
            return false;
        if (actor.roles.includes(account_role_entity_1.AccountRoleType.SUPER_ADMIN))
            return true;
        const order = await this.orderRepo.findOne({ where: { id: orderId } });
        if (!order)
            return false;
        if (order.buyerId === actor.id)
            return true;
        if (order.vendorId) {
            const vendor = await this.vendorRepo.findOne({ where: { id: order.vendorId } });
            if (vendor?.ownerId === actor.id)
                return true;
        }
        return this.isAssignedRunner(client, orderId);
    }
    async isAssignedRunner(client, orderId) {
        const actor = this.getActor(client);
        if (!actor)
            return false;
        const job = await this.jobRepo.findOne({ where: { orderId } });
        if (!job)
            return false;
        const assignment = await this.assignmentRepo.findOne({
            where: { jobId: job.id, status: runner_assignment_entity_1.AssignmentStatus.ACCEPTED },
        });
        if (!assignment)
            return false;
        const runner = await this.runnerService.getProfileById(assignment.runnerId);
        return runner?.accountId === actor.id;
    }
};
exports.TrackingGateway = TrackingGateway;
__decorate([
    (0, websockets_1.WebSocketServer)(),
    __metadata("design:type", socket_io_1.Server)
], TrackingGateway.prototype, "server", void 0);
__decorate([
    (0, websockets_1.SubscribeMessage)("join_order_tracking"),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __param(1, (0, websockets_1.MessageBody)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", Promise)
], TrackingGateway.prototype, "handleJoinOrder", null);
__decorate([
    (0, websockets_1.SubscribeMessage)("leave_order_tracking"),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __param(1, (0, websockets_1.MessageBody)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", void 0)
], TrackingGateway.prototype, "handleLeaveOrder", null);
__decorate([
    (0, websockets_1.SubscribeMessage)("join_runner_channel"),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __param(1, (0, websockets_1.MessageBody)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", Promise)
], TrackingGateway.prototype, "handleJoinRunner", null);
__decorate([
    (0, websockets_1.SubscribeMessage)("leave_runner_channel"),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __param(1, (0, websockets_1.MessageBody)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", void 0)
], TrackingGateway.prototype, "handleLeaveRunner", null);
__decorate([
    (0, websockets_1.SubscribeMessage)("join_user_channel"),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __param(1, (0, websockets_1.MessageBody)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", void 0)
], TrackingGateway.prototype, "handleJoinUser", null);
__decorate([
    (0, websockets_1.SubscribeMessage)("runner_location_update"),
    __param(0, (0, websockets_1.ConnectedSocket)()),
    __param(1, (0, websockets_1.MessageBody)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [socket_io_1.Socket, Object]),
    __metadata("design:returntype", Promise)
], TrackingGateway.prototype, "handleLocationUpdate", null);
exports.TrackingGateway = TrackingGateway = TrackingGateway_1 = __decorate([
    (0, websockets_1.WebSocketGateway)({
        namespace: "/tracking",
    }),
    __param(2, (0, typeorm_1.InjectRepository)(account_entity_1.Account)),
    __param(3, (0, typeorm_1.InjectRepository)(order_entity_1.Order)),
    __param(4, (0, typeorm_1.InjectRepository)(vendor_entity_1.Vendor)),
    __param(5, (0, typeorm_1.InjectRepository)(fulfillment_job_entity_1.FulfillmentJob)),
    __param(6, (0, typeorm_1.InjectRepository)(runner_assignment_entity_1.RunnerAssignment)),
    __metadata("design:paramtypes", [jwt_1.JwtService,
        config_1.ConfigService,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        runner_service_1.RunnerService])
], TrackingGateway);
//# sourceMappingURL=tracking.gateway.js.map