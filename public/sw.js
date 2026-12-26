// The nudge carries no words. This fetches them from the app, signed in as you.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (e) => e.waitUntil((async () => {
  let list = [];
  try { const r = await fetch("/api/notices"); if (r.ok) list = await r.json(); } catch {}
  if (!list.length) list = [{ id: 0, title: "Control Center", body: "Something needs you. Open the app to see it.", view: "overview" }];
  const shown = new Set((await self.registration.getNotifications()).map((n) => n.tag));
  const fresh = list.filter((n) => !shown.has(`n${n.id}`));
  // Phones require something to be shown for every nudge.
  await Promise.all((fresh.length ? fresh : list.slice(0, 1)).map((n) =>
    self.registration.showNotification(n.title, { body: n.body, tag: `n${n.id}`, icon: "/icon-192.png", badge: "/badge.png", data: n.view })));
})()));
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const view = String(e.notification.data || "overview");
    const open = (await self.clients.matchAll({ type: "window", includeUncontrolled: true }))[0];
    if (open) { open.postMessage(view); return open.focus(); }
    return self.clients.openWindow(`/#${view}`);
  })());
});
