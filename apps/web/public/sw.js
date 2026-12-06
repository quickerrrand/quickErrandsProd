// QuickErrand Service Worker for Web Push & Offline Delivery Alerts
self.addEventListener("push", (event) => {
  if (!event.data) return;

  try {
    const data = event.data.json();
    const notification = data.notification || data;

    const title = notification.title || "QuickErrand Alert";
    const options = {
      body: notification.body || "New campus delivery update.",
      icon: notification.icon || "/icons/icon-192.png",
      badge: notification.badge || "/icons/badge-72.png",
      vibrate: notification.vibrate || [200, 100, 200],
      tag: notification.tag || `qe-${Date.now()}`,
      data: notification.data || {},
      actions: notification.actions || [],
      requireInteraction: true,
    };

    event.waitUntil(self.registration.showNotification(title, options));
  } catch (err) {
    console.error("Error displaying push notification:", err);
  }
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const data = event.notification.data || {};
  let targetUrl = "/orders";

  if (data.type === "RUNNER_OFFER") {
    targetUrl = "/runner?tab=jobs";
  } else if (data.orderId) {
    targetUrl = `/orders/${data.orderId}`;
  }

  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.includes(targetUrl) && "focus" in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    }),
  );
});
