'use client';

import { useState, useEffect, useCallback } from 'react';
import type { Coordinates } from '../lib/location/types';
import {
  subscribeToOrderTracking,
  emitRunnerLocation,
  RunnerPositionUpdate,
  OrderStatusUpdate,
} from '../lib/api/tracking-socket';

export interface UseOrderTrackingReturn {
  liveCoords: Coordinates | null;
  heading?: number;
  speedMps?: number;
  lastUpdated: Date | null;
  isConnected: boolean;
  latestStatusUpdate: OrderStatusUpdate | null;
  sendRunnerLocation: (coords: {
    latitude: number;
    longitude: number;
    heading?: number;
    speedMps?: number;
  }) => void;
}

export function useOrderTracking(orderId?: string | null): UseOrderTrackingReturn {
  const [liveCoords, setLiveCoords] = useState<Coordinates | null>(null);
  const [heading, setHeading] = useState<number | undefined>(undefined);
  const [speedMps, setSpeedMps] = useState<number | undefined>(undefined);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [latestStatusUpdate, setLatestStatusUpdate] = useState<OrderStatusUpdate | null>(null);

  useEffect(() => {
    if (!orderId) {
      setIsConnected(false);
      return;
    }

    const unsubscribe = subscribeToOrderTracking(
      orderId,
      (pos: RunnerPositionUpdate) => {
        setLiveCoords({
          lat: pos.latitude,
          lng: pos.longitude,
        });
        setHeading(pos.heading);
        setSpeedMps(pos.speedMps);
        setLastUpdated(new Date(pos.timestamp || Date.now()));
      },
      (statusUpdate: OrderStatusUpdate) => {
        setLatestStatusUpdate(statusUpdate);
      },
      (connected: boolean) => {
        setIsConnected(connected);
      },
    );

    return () => {
      unsubscribe();
    };
  }, [orderId]);

  const sendRunnerLocation = useCallback(
    (coords: { latitude: number; longitude: number; heading?: number; speedMps?: number }) => {
      if (!orderId) return;
      emitRunnerLocation(orderId, coords);
    },
    [orderId],
  );

  return {
    liveCoords,
    heading,
    speedMps,
    lastUpdated,
    isConnected,
    latestStatusUpdate,
    sendRunnerLocation,
  };
}
