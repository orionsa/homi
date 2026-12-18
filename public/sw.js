// Homi's service worker (spec 008, research R2 and R7).
//
// It does three things and nothing else:
// - shows a phone notification when a push arrives;
// - on a tap, opens Homi at the notification's link (or focuses an open Homi
//   window there);
// - on a button (Accept, Decline, I'll take it, Done, Paid), asks Homi to do
//   it and shows the answer as a short notification.
//
// No `fetch` handler and no caching: pages work exactly as without it.
// Plain JavaScript, served as is from /sw.js (next.config.ts, no-cache).

const ICON = "/icons/icon-192.png";

// Buttons that open a page instead of acting from the notification.
const OPENING_ACTIONS = new Set(["open_list", "enter_amount"]);

/** A path inside Homi ("/tasks", not "//elsewhere" or "https://…"); "/" otherwise. */
function safePath(link) {
  // No spaces or control characters: browsers drop them from a link before
  // reading it, so "/<tab>/elsewhere" would lead to another site.
  if (typeof link !== "string" || !/^\/(?:$|[^/\\\s])[^\s\x00-\x1f\x7f]*$/.test(link)) return "/";
  return new URL(link, self.location.origin).origin === self.location.origin ? link : "/";
}

/**
 * Where a tap opens: the link, marked with the notification's id so the page
 * marks it read, and `from=notification`, so a task's page shows its buttons
 * first (AC-3.9: phones that show no buttons on notifications).
 */
function addressFor(data) {
  const url = new URL(safePath(data.link), self.location.origin);
  url.searchParams.set("from", "notification");
  if (typeof data.id === "string") url.searchParams.set("n", data.id);
  return url.href;
}

self.addEventListener("install", () => {
  // A new version takes over at once; it holds no state to hand over.
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {};
  }
  if (typeof payload.title !== "string") return;
  const actions = Array.isArray(payload.actions)
    ? payload.actions.filter(
        (each) => each && typeof each.action === "string" && typeof each.title === "string",
      )
    : [];
  const maxActions = self.Notification && self.Notification.maxActions;
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: typeof payload.body === "string" ? payload.body : "",
      icon: ICON,
      badge: ICON,
      tag: typeof payload.id === "string" ? payload.id : undefined,
      data: { id: payload.id, link: safePath(payload.link) },
      // Buttons only where the browser shows them (not on iPhone today).
      actions: maxActions ? actions.slice(0, maxActions) : [],
    }),
  );
});

/** Focuses an open Homi window at the address, or opens a new one. */
async function openHomi(address) {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const client of windows) {
    if (new URL(client.url).origin === self.location.origin && "focus" in client) {
      try {
        await client.focus();
        // A window the worker doesn't control yet can't be navigated: open a new one then.
        if ("navigate" in client && (await client.navigate(address))) return;
      } catch {
        // Fall through to a new window.
      }
      break;
    }
  }
  await self.clients.openWindow(address);
}

/**
 * Asks Homi to do a button's action, with the person's session. Signed out,
 * or anything but an answer to show, opens Homi at the link instead, where
 * the same buttons are.
 */
async function act(action, data) {
  let response;
  try {
    response = await fetch(`/api/notifications/${encodeURIComponent(data.id)}/action`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
  } catch {
    return openHomi(addressFor(data));
  }
  let answer = null;
  if (response.ok || response.status === 409) {
    try {
      answer = await response.json();
    } catch {
      answer = null;
    }
  }
  if (!answer || typeof answer.message !== "string") return openHomi(addressFor(data));
  await self.registration.showNotification("Homi", {
    body: answer.message,
    icon: ICON,
    tag: data.id,
    data: { id: data.id, link: data.link },
  });
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const action = event.action;
  if (action && !OPENING_ACTIONS.has(action) && typeof data.id === "string") {
    event.waitUntil(act(action, data));
    return;
  }
  event.waitUntil(Promise.all([markRead(data), openHomi(addressFor(data))]));
});

/**
 * Marks the tapped notification read (AC-2.6), so the list and the bell are
 * right however Homi opens. The page also marks it from `?n=`; whichever
 * comes first wins, and a failure here changes nothing.
 */
async function markRead(data) {
  if (typeof data.id !== "string") return;
  try {
    await fetch("/api/notifications/read", {
      method: "POST",
      credentials: "same-origin",
      redirect: "manual",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: data.id }),
    });
  } catch {
    // Offline or signed out: `?n=` marks it when the page opens.
  }
}
