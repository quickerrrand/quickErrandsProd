"use client";

import { useState, useEffect, useCallback, useSyncExternalStore } from "react";
import { notificationApi } from "@/lib/api/notification.api";

const noopSubscribe = () => () => {};

function getIsSupported() {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

export function usePushNotifications() {
  // Browser capability is read via useSyncExternalStore so SSR renders `false` without a state-sync effect.
  const isSupported = useSyncExternalStore(noopSubscribe, getIsSupported, () => false);
  const browserPermission = useSyncExternalStore<NotificationPermission>(
    noopSubscribe,
    () => (getIsSupported() ? Notification.permission : "default"),
    () => "default",
  );
  const [requestedPermission, setPermission] = useState<NotificationPermission | null>(null);
  const permission = requestedPermission ?? browserPermission;
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupported) return;
    navigator.serviceWorker.ready.then((reg) => {
      reg.pushManager.getSubscription().then((sub) => {
        setIsSubscribed(!!sub);
      });
    });
  }, [isSupported]);

  const subscribeToPush = useCallback(async (): Promise<boolean> => {
    if (!isSupported) {
      setError("Push notifications are not supported in this browser.");
      return false;
    }

    setIsLoading(true);
    setError(null);

    try {
      // 1. Request user permission
      const perm = await Notification.requestPermission();
      setPermission(perm);

      if (perm !== "granted") {
        setError("Notification permission was not granted.");
        setIsLoading(false);
        return false;
      }

      // 2. Register or fetch Service Worker
      const registration = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;

      // 3. Subscribe to push manager with VAPID key
      const vapidPublicKey =
        process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ||
        "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSPOSnf3jfGl8FjXV16n-UjgZNf0hEcON27o";

      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) as unknown as BufferSource,
      });

      // 4. Extract p256dh and auth keys
      const p256dhKey = subscription.getKey("p256dh")
        ? arrayBufferToBase64(subscription.getKey("p256dh")!)
        : "";
      const authSecret = subscription.getKey("auth")
        ? arrayBufferToBase64(subscription.getKey("auth")!)
        : "";

      // 5. Send to backend
      await notificationApi.subscribePush({
        endpoint: subscription.endpoint,
        p256dhKey,
        authSecret,
        platform: "web",
      });

      setIsSubscribed(true);
      setIsLoading(false);
      return true;
    } catch (err: unknown) {
      console.warn("Failed to subscribe to push notifications:", err);
      setError((err instanceof Error && err.message) || "Failed to enable notifications");
      setIsLoading(false);
      return false;
    }
  }, [isSupported]);

  const unsubscribeFromPush = useCallback(async (): Promise<boolean> => {
    if (!isSupported) return false;
    setIsLoading(true);

    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();

      if (subscription) {
        await notificationApi.unsubscribePush(subscription.endpoint);
        await subscription.unsubscribe();
      }

      setIsSubscribed(false);
      setIsLoading(false);
      return true;
    } catch (err: unknown) {
      console.warn("Failed to unsubscribe from push notifications:", err);
      setError(err instanceof Error ? err.message : String(err));
      setIsLoading(false);
      return false;
    }
  }, [isSupported]);

  return {
    isSupported,
    permission,
    isSubscribed,
    isLoading,
    error,
    subscribeToPush,
    unsubscribeFromPush,
  };
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}
