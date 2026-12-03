import type { ApiClient } from "@/lib/api/client";
import type { NotificationPage } from "./types";

export const PAGE_SIZE = 20;

export const notificationsApi = {
  list: (api: ApiClient, offset: number, unreadOnly: boolean, signal?: AbortSignal) =>
    api.get<NotificationPage>("/notifications", {
      signal,
      query: { limit: PAGE_SIZE, offset, unread_only: unreadOnly ? "true" : undefined },
    }),
  unread: (api: ApiClient, signal?: AbortSignal) =>
    api.get<{ unread: number }>("/notifications/unread-count", { signal }),
  read: (api: ApiClient, id: number) => api.post<{ message: string }>(`/notifications/${id}/read`, {}),
  readAll: (api: ApiClient) => api.post<{ message: string }>("/notifications/read-all", {}),
  remove: (api: ApiClient, id: number) => api.delete<{ message: string }>(`/notifications/${id}`),
  registerDevice: (api: ApiClient, token: string, platform: "android" | "ios") =>
    api.post<{ message: string }>("/notifications/devices", { token, platform }),
  removeDevice: (api: ApiClient, token: string, platform: "android" | "ios") =>
    api.post<{ message: string }>("/notifications/devices/remove", { token, platform }),
};
