import { useRouter } from "expo-router";

import { Button } from "@/components/ui";
import { useUnread } from "./queries";

/** The way into the notifications list, with how many are unread. */
export function NotificationsBell() {
  const router = useRouter();
  const unread = useUnread();
  const count = unread.data ?? 0;
  return (
    <Button
      title={count > 0 ? `Notifications (${count})` : "Notifications"}
      variant="secondary"
      fullWidth={false}
      accessibilityLabel={count > 0 ? `Notifications, ${count} unread` : "Notifications"}
      onPress={() => router.push("/notifications")}
    />
  );
}
