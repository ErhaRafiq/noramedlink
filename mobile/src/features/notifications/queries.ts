import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";

import { useApi } from "@/session/session";
import { notificationsApi, PAGE_SIZE } from "./api";

export const notificationKeys = {
  all: ["notifications"] as const,
  unread: ["notifications", "unread"] as const,
  list: (unreadOnly: boolean) => ["notifications", "list", unreadOnly] as const,
};

export const UNREAD_POLL_MS = 60_000;

/** The number on the bell. Asked again every minute while the app is open (and when it comes back to the front). */
export function useUnread() {
  const api = useApi();
  return useQuery({
    queryKey: notificationKeys.unread,
    queryFn: ({ signal }) => notificationsApi.unread(api, signal),
    refetchInterval: UNREAD_POLL_MS,
    select: (data) => data.unread,
  });
}

export function useNotificationList(unreadOnly: boolean) {
  const api = useApi();
  const query = useInfiniteQuery({
    queryKey: notificationKeys.list(unreadOnly),
    queryFn: ({ pageParam, signal }) => notificationsApi.list(api, pageParam, unreadOnly, signal),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.offset + last.items.length < last.total ? last.offset + PAGE_SIZE : undefined),
  });
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  return { ...query, items, unread: query.data?.pages[0]?.unread ?? 0, total: query.data?.pages[0]?.total ?? 0 };
}

export function useRefreshNotifications() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: notificationKeys.all });
}
