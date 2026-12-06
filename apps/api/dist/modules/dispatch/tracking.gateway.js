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
let TrackingGateway = TrackingGateway_1 = class TrackingGateway {
    server;
    logger = new common_1.Logger(TrackingGateway_1.name);
    handleConnection(client) {
        this.logger.debug(`Tracking client connected: ${client.id}`);
    }
    handleDisconnect(client) {
        this.logger.debug(`Tracking client disconnected: ${client.id}`);
    }
    handleJoinOrder(client, data) {
        if (!data?.orderId) {
            return { event: "error", message: "orderId is required" };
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
    handleJoinRunner(client, data) {
        if (!data?.runnerId) {
            return { event: "error", message: "runnerId is required" };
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
        const room = `user:${data.userId}`;
        client.join(room);
        this.logger.log(`User ${client.id} joined channel: ${room}`);
        return { event: "joined_user_channel", room };
    }
    handleLocationUpdate(client, data) {
        if (!data?.orderId || typeof data.latitude !== "number" || typeof data.longitude !== "number") {
            return { event: "error", message: "Invalid location update payload" };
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
    __metadata("design:returntype", void 0)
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
    __metadata("design:returntype", void 0)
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
    __metadata("design:returntype", void 0)
], TrackingGateway.prototype, "handleLocationUpdate", null);
exports.TrackingGateway = TrackingGateway = TrackingGateway_1 = __decorate([
    (0, websockets_1.WebSocketGateway)({
        cors: { origin: "*" },
        namespace: "/tracking",
    })
], TrackingGateway);
//# sourceMappingURL=tracking.gateway.js.map