import { OnGatewayConnection, OnGatewayDisconnect } from "@nestjs/websockets";
import { Server, Socket } from "socket.io";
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
    server: Server;
    private readonly logger;
    handleConnection(client: Socket): void;
    handleDisconnect(client: Socket): void;
    handleJoinOrder(client: Socket, data: {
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
    }): {
        event: string;
        message: string;
        room?: undefined;
    } | {
        event: string;
        room: string;
        message?: undefined;
    };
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
    }): {
        event: string;
        message: string;
        payload?: undefined;
    } | {
        event: string;
        payload: RunnerPositionPayload;
        message?: undefined;
    };
    broadcastRunnerLocation(orderId: string, data: {
        latitude: number;
        longitude: number;
        heading?: number;
        speedMps?: number;
    }): void;
    broadcastOrderStatus(orderId: string, status: string, message?: string): void;
    broadcastRunnerOffer(runnerId: string, offerPayload: any): void;
    broadcastUserNotification(userId: string, notificationPayload: any): void;
}
