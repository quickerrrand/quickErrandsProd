import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, act, cleanup } from '@testing-library/react';
import { renderHook } from '@testing-library/react';
import { useOrderTracking } from '../../hooks/use-order-tracking';
import { OrderTrackingMap } from './order-tracking-map';
import * as trackingSocket from '../../lib/api/tracking-socket';
import { axeViolations } from '@/test/axe';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('useOrderTracking hook', () => {
  it('subscribes to tracking socket on mount and handles incoming runner positions', () => {
    let positionCallback: ((pos: trackingSocket.RunnerPositionUpdate) => void) | null = null;
    let statusCallback: ((status: trackingSocket.OrderStatusUpdate) => void) | null = null;
    let connectionCallback: ((conn: boolean) => void) | null = null;
    const unsubscribeMock = vi.fn();

    vi.spyOn(trackingSocket, 'subscribeToOrderTracking').mockImplementation(
      (orderId, onPosition, onStatus, onConn) => {
        positionCallback = onPosition;
        statusCallback = onStatus || null;
        connectionCallback = onConn || null;
        return unsubscribeMock;
      },
    );

    const { result, unmount } = renderHook(() => useOrderTracking('order-xyz'));

    expect(result.current.isConnected).toBe(false);
    expect(result.current.liveCoords).toBe(null);

    // Simulate socket connection
    act(() => {
      connectionCallback?.(true);
    });
    expect(result.current.isConnected).toBe(true);

    // Simulate incoming runner GPS position
    act(() => {
      positionCallback?.({
        orderId: 'order-xyz',
        latitude: 11.153,
        longitude: 7.647,
        heading: 180,
        speedMps: 5.2,
        timestamp: '2026-11-23T12:00:00Z',
      });
    });

    expect(result.current.liveCoords).toEqual({ lat: 11.153, lng: 7.647 });
    expect(result.current.heading).toBe(180);
    expect(result.current.speedMps).toBe(5.2);

    // Simulate status update
    act(() => {
      statusCallback?.({
        orderId: 'order-xyz',
        status: 'OUT_FOR_DELIVERY',
        timestamp: '2026-11-23T12:01:00Z',
      });
    });
    expect(result.current.latestStatusUpdate?.status).toBe('OUT_FOR_DELIVERY');

    unmount();
    expect(unsubscribeMock).toHaveBeenCalledTimes(1);
  });

  it('provides sendRunnerLocation which calls emitRunnerLocation', () => {
    const emitSpy = vi.spyOn(trackingSocket, 'emitRunnerLocation').mockImplementation(() => {});
    vi.spyOn(trackingSocket, 'subscribeToOrderTracking').mockReturnValue(() => {});

    const { result } = renderHook(() => useOrderTracking('order-abc'));

    act(() => {
      result.current.sendRunnerLocation({
        latitude: 11.144,
        longitude: 7.645,
        heading: 90,
      });
    });

    expect(emitSpy).toHaveBeenCalledWith('order-abc', {
      latitude: 11.144,
      longitude: 7.645,
      heading: 90,
    });
  });
});

describe('OrderTrackingMap Component', () => {
  it('renders Live GPS Streaming indicator when WebSocket delivers coordinates', () => {
    vi.spyOn(trackingSocket, 'subscribeToOrderTracking').mockImplementation(
      (orderId, onPosition, _status, onConn) => {
        onConn?.(true);
        onPosition({
          orderId,
          latitude: 11.152,
          longitude: 7.649,
          timestamp: new Date().toISOString(),
        });
        return () => {};
      },
    );

    render(
      <OrderTrackingMap
        orderId="order-live-1"
        service="food"
        status="active"
        vendorName="Danfodio Mart & Provisions"
        deliveryAddress="Suleiman Hall"
        runner={{
          name: "Musa Ibrahim",
          verified: true,
          phone: "08099887766",
        }}
      />
    );

    expect(screen.getByText(/Live location/i)).toBeDefined();
    expect(screen.getByText(/Runner location last updated 0s ago/i)).toBeDefined();
    expect(screen.getByText('Musa Ibrahim')).toBeDefined();
  });

  it('renders Socket Active indicator when connected waiting for GPS', () => {
    vi.spyOn(trackingSocket, 'subscribeToOrderTracking').mockImplementation(
      (_orderId, _onPosition, _status, onConn) => {
        onConn?.(true);
        return () => {};
      },
    );

    render(
      <OrderTrackingMap
        orderId="order-waiting-1"
        service="food"
        status="active"
        vendorName="Samaru Provisions"
        deliveryAddress="Danfodio Hall"
        runner={null}
      />
    );

    expect(screen.getByText(/Waiting for runner location/i)).toBeDefined();
    expect(screen.getByText(/Matching with nearest verified campus runner/i)).toBeDefined();
  });

  it('flags a stale runner location and never invents a position or phone number', () => {
    vi.spyOn(trackingSocket, 'subscribeToOrderTracking').mockImplementation((orderId, onPosition, _status, onConn) => {
      onConn?.(true);
      onPosition({ orderId, latitude: 11.152, longitude: 7.649, timestamp: new Date(Date.now() - 95_000).toISOString() });
      return () => {};
    });
    const { container } = render(<OrderTrackingMap orderId="o-stale" service="food" status="active" runner={{ name: 'Musa I.' }} />);
    expect(screen.getByText(/Location may be out of date/i)).toBeDefined();
    expect(screen.getByText(/last updated 1 min ago — they may have lost signal/i)).toBeDefined();
    expect(screen.queryByText(/Call runner/i)).toBeNull();
    expect(screen.queryByText(/Play demo/i)).toBeNull();
    return axeViolations(container).then((violations) => expect(violations).toEqual([]));
  });
});
