import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import { restoreOfflineCache, watchOfflineCache } from "@/lib/offline-cache";
import { useSession } from "@/session/session";

/** For a signed-in patient: shows the saved copy of their record at once, then keeps the copy up to date. Shows nothing. */
export function OfflineCacheSync() {
  const { state } = useSession();
  const client = useQueryClient();
  const userId = state.status === "signedIn" && state.user.role === "patient" ? state.user.id : null;

  useEffect(() => {
    if (userId === null) return undefined;
    let stop: (() => void) | undefined;
    let live = true;
    void restoreOfflineCache(client, userId).then(() => {
      if (live) stop = watchOfflineCache(client, userId);
    });
    return () => {
      live = false;
      stop?.();
    };
  }, [client, userId]);

  return null;
}
