import type { ExtraRoutes } from "@/features/health/test-backend";
import type { Answer } from "@/test-utils";
import type { NotificationItem } from "./types";

export function aNotification(over: Partial<NotificationItem> = {}): NotificationItem {
  return {
    id: 1,
    kind: "appointment_confirmed",
    title: "Appointment confirmed",
    body: "With Dr. Khan, Mon 12 Oct, 4:30 PM",
    appointment_id: 5,
    category: "appointments",
    link: "/doctors",
    read: false,
    read_at: null,
    at: new Date(Date.now() - 3600_000).toISOString(),
    ...over,
  };
}

export type NotificationData = { items: NotificationItem[]; failing: string[]; limited: string[] };
export const emptyNotifications = (): NotificationData => ({ items: [], failing: [], limited: [] });

/** The fake notification endpoints (paged 20 at a time, newest first, like the server). */
export function notificationRoutes(data: NotificationData) {
  const sent = {
    read: [] as number[],
    readAll: 0,
    removed: [] as number[],
    registered: [] as unknown[],
    deviceRemoved: [] as unknown[],
  };
  const extra: ExtraRoutes = (method, path, body, query) => {
    if (!path.startsWith("/notifications")) return null;
    if (data.failing.includes(path)) return { status: 500, body: { detail: "boom" } };
    if (data.limited.includes(path))
      return { status: 429, body: { detail: "Too many requests. Try again in 30 seconds." } };
    const ok = (b: unknown): Answer => ({ status: 200, body: b });
    if (path === "/notifications/unread-count") return ok({ unread: data.items.filter((n) => !n.read).length });
    if (path === "/notifications" && method === "GET") {
      const limit = Number(query.get("limit") ?? 20);
      const offset = Number(query.get("offset") ?? 0);
      const rows = data.items.filter((n) => query.get("unread_only") !== "true" || !n.read);
      return ok({
        items: rows.slice(offset, offset + limit),
        total: rows.length,
        limit,
        offset,
        unread: data.items.filter((n) => !n.read).length,
      });
    }
    if (path === "/notifications/read-all") {
      sent.readAll += 1;
      data.items = data.items.map((n) => ({ ...n, read: true }));
      return ok({ message: "All notifications marked as read." });
    }
    if (path === "/notifications/devices") {
      sent.registered.push(body);
      return ok({ message: "ok" });
    }
    if (path === "/notifications/devices/remove") {
      sent.deviceRemoved.push(body);
      return ok({ message: "ok" });
    }
    const read = /^\/notifications\/(\d+)\/read$/.exec(path);
    if (read) {
      sent.read.push(Number(read[1]));
      data.items = data.items.map((n) => (n.id === Number(read[1]) ? { ...n, read: true } : n));
      return ok({ message: "Marked as read." });
    }
    const one = /^\/notifications\/(\d+)$/.exec(path);
    if (one && method === "DELETE") {
      sent.removed.push(Number(one[1]));
      data.items = data.items.filter((n) => n.id !== Number(one[1]));
      return ok({ message: "Notification removed." });
    }
    return null;
  };
  return { extra, sent };
}
