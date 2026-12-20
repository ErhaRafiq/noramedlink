import { useEffect, useState } from "react";
import { Image, StyleSheet, View } from "react-native";

import { Text } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { useApi } from "@/session/session";

/** A person's picture, or their initials. The picture is private, so it is fetched with the sign-in header. */
export function Avatar({ name, avatarUrl, size = 56 }: { name: string; avatarUrl?: string | null; size?: number }) {
  const colors = useTheme();
  const api = useApi();
  const [headers, setHeaders] = useState<Record<string, string> | null>(null);
  const [failedFor, setFailedFor] = useState<string | null>(null);
  const failed = failedFor !== null && failedFor === avatarUrl;
  useEffect(() => {
    let live = true;
    if (avatarUrl) api.authorizationHeader().then((h) => live && setHeaders(h));
    return () => {
      live = false;
    };
  }, [api, avatarUrl]);
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
  const circle = { width: size, height: size, borderRadius: size / 2 };
  if (avatarUrl && headers && !failed) {
    return (
      <Image
        accessibilityIgnoresInvertColors
        accessibilityLabel={`${name}'s profile picture`}
        source={{ uri: `${api.address}/${avatarUrl.replace(/^\/+/, "")}`, headers }}
        style={[circle, { backgroundColor: colors.surfaceSoft }]}
        onError={() => setFailedFor(avatarUrl ?? null)}
      />
    );
  }
  return (
    <View
      accessible
      accessibilityLabel={name}
      style={[styles.initials, circle, { backgroundColor: colors.surfaceSoft, borderColor: colors.border }]}
    >
      <Text variant="bodyMedium" tone="primary" style={{ fontSize: Math.round(size / 3) }}>
        {initials || "?"}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({ initials: { alignItems: "center", justifyContent: "center", borderWidth: 1 } });
