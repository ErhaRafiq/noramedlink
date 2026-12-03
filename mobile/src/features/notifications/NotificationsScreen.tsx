import { useMutation } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Alert, Badge, Button, Card, EmptyState, Screen, SegmentedControl, Skeleton, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { clinicDateTime } from "@/features/care/time";
import { usePullRefresh } from "@/hooks/use-pull-refresh";
import { errorText } from "@/lib/errors-text";
import { useApi, useUser } from "@/session/session";
import { notificationsApi } from "./api";
import { PushCard } from "./PushCard";
import { useNotificationList, useRefreshNotifications } from "./queries";
import { routeFor } from "./route";
import type { NotificationItem } from "./types";

/** The list of notifications for the signed-in person: read one, read all, remove one, open what it is about. */
export function NotificationsScreen() {
  const user = useUser();
  const api = useApi();
  const router = useRouter();
  const refresh = useRefreshNotifications();
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const list = useNotificationList(filter === "unread");
  const pull = usePullRefresh(() => list.refetch());
  const role = user.role === "doctor" ? "doctor" : "patient";

  const read = useMutation({ mutationFn: (id: number) => notificationsApi.read(api, id), onSettled: refresh });
  const readAll = useMutation({ mutationFn: () => notificationsApi.readAll(api), onSettled: refresh });
  const remove = useMutation({ mutationFn: (id: number) => notificationsApi.remove(api, id), onSettled: refresh });

  function open(item: NotificationItem) {
    if (!item.read) read.mutate(item.id);
    const target = routeFor(item.kind, role);
    if (target) router.push(target);
  }

  const error = read.error ?? readAll.error ?? remove.error;
  return (
    <Screen sensitive edges={["left", "right"]} refresh={pull}>
      <PushCard />
      <SegmentedControl<"all" | "unread">
        label="Show"
        value={filter}
        options={[
          { value: "all", label: "All" },
          { value: "unread", label: list.unread > 0 ? `Unread (${list.unread})` : "Unread" },
        ]}
        onChange={setFilter}
      />
      {list.unread > 0 ? (
        <Button
          title="Mark all as read"
          variant="secondary"
          fullWidth={false}
          loading={readAll.isPending}
          onPress={() => readAll.mutate()}
        />
      ) : null}
      {error ? <Alert tone="error">{errorText(error, "That did not work. Try again.")}</Alert> : null}

      {list.isPending ? (
        <View accessibilityRole="progressbar" accessibilityLabel="Loading notifications" style={styles.group}>
          <Skeleton height={90} />
          <Skeleton height={90} />
        </View>
      ) : list.isError && list.items.length === 0 ? (
        <View style={styles.group}>
          <Alert tone="error">{errorText(list.error, "Your notifications could not be loaded.")}</Alert>
          <Button title="Try again" variant="secondary" fullWidth={false} onPress={() => list.refetch()} />
        </View>
      ) : list.items.length === 0 ? (
        <EmptyState
          icon="notifications-outline"
          title={filter === "unread" ? "Nothing unread" : "No notifications yet"}
          description="Updates about your appointments, visits, payments and record appear here."
        />
      ) : (
        <View style={styles.group}>
          {list.items.map((item) => {
            const target = routeFor(item.kind, role);
            return (
              <Card key={item.id} accessibilityLabel={`${item.read ? "" : "Unread. "}${item.title}`}>
                <View style={styles.row}>
                  {!item.read ? <Badge label="New" tone="info" /> : null}
                  <Text variant="small" tone="textMuted">{`${clinicDateTime(item.at)} (PKT)`}</Text>
                </View>
                <Text variant={item.read ? "body" : "bodyMedium"}>{item.title}</Text>
                <Text tone="textMuted">{item.body}</Text>
                <View style={styles.row}>
                  {target ? (
                    <Button
                      title="Open"
                      variant="secondary"
                      fullWidth={false}
                      accessibilityLabel={`Open: ${item.title}`}
                      onPress={() => open(item)}
                    />
                  ) : null}
                  {!item.read ? (
                    <Button
                      title="Mark as read"
                      variant="ghost"
                      fullWidth={false}
                      accessibilityLabel={`Mark as read: ${item.title}`}
                      onPress={() => read.mutate(item.id)}
                    />
                  ) : null}
                  <Button
                    title="Remove"
                    variant="ghost"
                    fullWidth={false}
                    accessibilityLabel={`Remove: ${item.title}`}
                    onPress={() => remove.mutate(item.id)}
                  />
                </View>
              </Card>
            );
          })}
          {list.hasNextPage ? (
            <Button
              title="Show more"
              variant="secondary"
              fullWidth={false}
              loading={list.isFetchingNextPage}
              onPress={() => list.fetchNextPage()}
            />
          ) : null}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.sm },
  row: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm, alignItems: "center" },
});
