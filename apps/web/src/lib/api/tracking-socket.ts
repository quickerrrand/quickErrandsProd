import { io, Socket } from "socket.io-client";
import type { Coordinates } from "../location/types";
import { getStoredToken } from "./api-client";

export interface RunnerPositionUpdate {
  orderId: string;
  latitude: number;
  longitude: number;
  heading?: number;
  speedMps?: number;
  timestamp: string;
}

export interface OrderStatusUpdate {
  orderId: string;
  status: string;
  message?: string;
  timestamp: string;
}

export interface IncomingRunnerOfferAlert {
  offerId: string;
  jobId: string;
  orderNumber?: string;
  serviceType: string;
  pickupAddress: string;
  dropoffAddress: string;
  estimatedEarningsKobo: number;
  expiresAt: string;
  timestamp: string;
}

let socketInstance: Socket | null = null;

function resolveSocketUrl(): string {
  if (typeof window === "undefined") return "http://localhost:4000/tracking";
  const explicitUrl = process.env.NEXT_PUBLIC_WS_URL || process.env.NEXT_PUBLIC_API_URL;
  if (explicitUrl) {
    try {
      const parsed = new URL(explicitUrl);
      return `${parsed.protocol}//${parsed.host}/tracking`;
    } catch {
      // fallback
    }
  }
  // In development, backend is typically on port 4000
  const isDev = process.env.NODE_ENV !== "production" || window.location.port === "3000";
  if (isDev && window.location.hostname === "localhost") {
    return "http://localhost:4000/tracking";
  }
  return `${window.location.protocol}//${window.location.host}/tracking`;
}

/**
 * Returns or initializes the shared Socket.io client for tracking.
 */
export function getTrackingSocket(): Socket {
  if (!socketInstance) {
    const url = resolveSocketUrl();
    const token = getStoredToken();
    socketInstance = io(url, {
      transports: ["websocket", "polling"],
      // Tracking rooms are protected by the API gateway. Never put this token
      // in a URL where it could be logged by proxies or browser history.
      auth: token ? { token } : undefined,
      autoConnect: Boolean(token),
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 2000,
    });
  }
  return socketInstance;
}

function prepareAuthenticatedSocket(): Socket | null {
  const token = getStoredToken();
  if (!token) return null;

  const socket = getTrackingSocket();
  // Refresh the handshake token when an access token has rotated.
  socket.auth = { token };
  return socket;
}

/**
 * Subscribes a client to live order updates and runner GPS positions.
 * Returns an unsubscribe callback for cleanup.
 */
export function subscribeToOrderTracking(
  orderId: string,
  onPosition: (pos: RunnerPositionUpdate) => void,
  onStatus?: (status: OrderStatusUpdate) => void,
  onConnectionChange?: (connected: boolean) => void,
): () => void {
  const socket = prepareAuthenticatedSocket();
  if (!socket) {
    onConnectionChange?.(false);
    return () => undefined;
  }

  const handleConnect = () => {
    onConnectionChange?.(true);
    socket.emit("join_order_tracking", { orderId });
  };

  const handleDisconnect = () => {
    onConnectionChange?.(false);
  };

  const handlePosition = (data: RunnerPositionUpdate) => {
    if (data.orderId === orderId) {
      onPosition(data);
    }
  };

  const handleStatus = (data: OrderStatusUpdate) => {
    if (data.orderId === orderId) {
      onStatus?.(data);
    }
  };

  socket.on("connect", handleConnect);
  socket.on("disconnect", handleDisconnect);
  socket.on("live_runner_position", handlePosition);
  socket.on("order_status_update", handleStatus);

  if (socket.connected) {
    handleConnect();
  } else {
    socket.connect();
  }

  return () => {
    socket.emit("leave_order_tracking", { orderId });
    socket.off("connect", handleConnect);
    socket.off("disconnect", handleDisconnect);
    socket.off("live_runner_position", handlePosition);
    socket.off("order_status_update", handleStatus);
  };
}

/**
 * Emits a runner's updated location to the tracking room.
 */
export function emitRunnerLocation(
  orderId: string,
  coords: { latitude: number; longitude: number; heading?: number; speedMps?: number },
): void {
  const socket = prepareAuthenticatedSocket();
  if (!socket) return;
  if (!socket.connected) {
    socket.connect();
  }
  socket.emit("runner_location_update", {
    orderId,
    latitude: coords.latitude,
    longitude: coords.longitude,
    heading: coords.heading,
    speedMps: coords.speedMps,
  });
}

/**
 * Subscribes a runner client to real-time dispatch alerts and new job offers.
 * Returns an unsubscribe callback for cleanup.
 */
export function subscribeToRunnerAlerts(
  runnerId: string,
  onNewOffer: (offer: IncomingRunnerOfferAlert) => void,
  onConnectionChange?: (connected: boolean) => void,
): () => void {
  const socket = prepareAuthenticatedSocket();
  if (!socket) {
    onConnectionChange?.(false);
    return () => undefined;
  }

  const handleConnect = () => {
    onConnectionChange?.(true);
    socket.emit("join_runner_channel", { runnerId });
  };

  const handleDisconnect = () => {
    onConnectionChange?.(false);
  };

  const handleNewOffer = (data: IncomingRunnerOfferAlert) => {
    onNewOffer(data);
  };

  socket.on("connect", handleConnect);
  socket.on("disconnect", handleDisconnect);
  socket.on("runner_new_offer", handleNewOffer);

  if (socket.connected) {
    handleConnect();
  } else {
    socket.connect();
  }

  return () => {
    socket.emit("leave_runner_channel", { runnerId });
    socket.off("connect", handleConnect);
    socket.off("disconnect", handleDisconnect);
    socket.off("runner_new_offer", handleNewOffer);
  };
}

/**
 * Cleanly disconnects the tracking socket.
 */
export function disconnectTrackingSocket(): void {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
}
