import { useState } from "react";

/** What a screen's pull-to-refresh needs: the spinner state and a handler that runs `load` once. */
export function usePullRefresh(load: () => Promise<unknown>) {
  const [refreshing, setRefreshing] = useState(false);
  return {
    refreshing,
    onRefresh: async () => {
      setRefreshing(true);
      try {
        await load();
      } finally {
        setRefreshing(false);
      }
    },
  };
}
