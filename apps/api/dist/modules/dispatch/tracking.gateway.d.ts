import { OnGatewayConnection, OnGatewayDisconnect } from "@nestjs/websockets";
import { Server, Socket } from "socket.io";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { Repository } from "typeorm";
import { Account } from "../auth/entities/account.entity";
import { Order } from "../orders/entities/order.entity";
import { Vendor } from "../vendors/entities/vendor.entity";
import { FulfillmentJob } from "./entities/fulfillment-job.entity";
import { RunnerAssignment } from "./entities/runner-assignment.entity";
import { RunnerService } from "../runners/runner.service";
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
export declare class TrackingGateway implements OnGatewayConnection, OnGatewayDisconnect {
    private readonly jwtService;
    private readonly configService;
    private readonly accountRepo;
    private readonly orderRepo;
    private readonly vendorRepo;
    private readonly jobRepo;
    private readonly assignmentRepo;
    private readonly runnerService;
    server: Server;
    private readonly logger;
    constructor(jwtService: JwtService, configService: ConfigService, accountRepo: Repository<Account>, orderRepo: Repository<Order>, vendorRepo: Repository<Vendor>, jobRepo: Repository<FulfillmentJob>, assignmentRepo: Repository<RunnerAssignment>, runnerService: RunnerService);
    handleConnection(client: Socket): Promise<void>;
    handleDisconnect(client: Socket): void;
    handleJoinOrder(client: Socket, data: {
        orderId: string;
    }): Promise<{
        event: string;
        message: string;
        room?: undefined;
    } | {
        event: string;
        room: string;
        message?: undefined;
    }>;
    handleLeaveOrder(client: Socket, data: {
        orderId: string;
    }): {
        event: string;
        message: string;
        room?: undefined;
    } | {
        event: string;
        room: string;
        message?: undefined;
    };
    handleJoinRunner(client: Socket, data: {
        runnerId: string;
    }): Promise<{
        event: string;
        message: string;
        room?: undefined;
    } | {
        event: string;
        room: string;
        message?: undefined;
    }>;
    handleLeaveRunner(client: Socket, data: {
        runnerId: string;
    }): {
        event: string;
        message: string;
        room?: undefined;
    } | {
        event: string;
        room: string;
        message?: undefined;
    };
    handleJoinUser(client: Socket, data: {
        userId: string;
    }): {
        event: string;
        message: string;
        room?: undefined;
    } | {
        event: string;
        room: string;
        message?: undefined;
    };
    handleLocationUpdate(client: Socket, data: {
        orderId: string;
        latitude: number;
        longitude: number;
        heading?: number;
        speedMps?: number;
    }): Promise<{
        event: string;
        message: string;
        payload?: undefined;
    } | {
        event: string;
        payload: RunnerPositionPayload;
        message?: undefined;
    }>;
    broadcastRunnerLocation(orderId: string, data: {
        latitude: number;
        longitude: number;
        heading?: number;
        speedMps?: number;
    }): void;
    broadcastOrderStatus(orderId: string, status: string, message?: string): void;
    broadcastRunnerOffer(runnerId: string, offerPayload: any): void;
    broadcastUserNotification(userId: string, notificationPayload: any): void;
    private getActor;
    private canAccessOrder;
    private isAssignedRunner;
}
