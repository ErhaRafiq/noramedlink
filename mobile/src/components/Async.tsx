import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { Alert, Button, Skeleton } from "@/components/ui";
import { isApiError } from "@/lib/api/errors";
import { View } from "react-native";

/**
 * Shows what a query is doing: a placeholder while it loads, a clear message with a retry if it failed, and the data
 * when it is there. A refresh that fails keeps showing the data that is already on screen.
 */
export function Async<T>({
  query,
  children,
  placeholder,
}: {
  query: UseQueryResult<T>;
  children: (data: T) => ReactNode;
  placeholder?: ReactNode;
}) {
  if (query.data !== undefined) return <>{children(query.data)}</>;
  if (query.isError) {
    return (
      <View style={{ gap: 8 }}>
        <Alert tone="error">{isApiError(query.error) ? query.error.message : "This could not be loaded."}</Alert>
        <Button title="Try again" variant="secondary" onPress={() => query.refetch()} fullWidth={false} />
      </View>
    );
  }
  return (
    <>
      {placeholder ?? (
        <View accessibilityRole="progressbar" accessibilityLabel="Loading" style={{ gap: 8 }}>
          <Skeleton height={18} width="60%" />
          <Skeleton height={44} />
        </View>
      )}
    </>
  );
}
