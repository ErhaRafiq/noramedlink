import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Alert, Button, Card, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { errorText } from "@/lib/errors-text";
import { useApi, useSession, useUser } from "@/session/session";
import { Avatar } from "./Avatar";

/** Add, change or remove the profile picture. The server re-encodes it to a small square JPEG (limit 2 MB). */
export function AvatarCard() {
  const user = useUser();
  const api = useApi();
  const { refreshUser } = useSession();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function choose() {
    setProblem(null);
    let result: ImagePicker.ImagePickerResult;
    try {
      result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.6,
      });
    } catch {
      setProblem("The photo chooser could not be opened.");
      return;
    }
    const asset = result.assets?.[0];
    if (result.canceled || !asset) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.append("file", {
        uri: asset.uri,
        name: asset.fileName ?? "profile.jpg",
        type: asset.mimeType ?? "image/jpeg",
      } as unknown as Blob);
      await api.post("/account/avatar", form);
      await refreshUser();
    } catch (error) {
      setProblem(errorText(error, "The picture could not be saved. Try a smaller photo."));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setProblem(null);
    setBusy(true);
    try {
      await api.delete("/account/avatar");
      await refreshUser();
    } catch (error) {
      setProblem(errorText(error, "The picture could not be removed."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card accessibilityLabel="Profile picture">
      <View style={styles.row}>
        <Avatar name={user.full_name} avatarUrl={user.avatar_url} size={72} />
        <View style={styles.grow}>
          <Text variant="title">{user.full_name}</Text>
          <Text variant="small" tone="textMuted">
            {user.avatar_url ? "Your picture is shown to your doctors." : "No picture yet. Your initials are shown."}
          </Text>
        </View>
      </View>
      <View style={styles.row}>
        <Button
          title={user.avatar_url ? "Change photo" : "Add a photo"}
          variant="secondary"
          fullWidth={false}
          loading={busy}
          onPress={choose}
        />
        {user.avatar_url ? (
          <Button title="Remove" variant="ghost" fullWidth={false} disabled={busy} onPress={remove} />
        ) : null}
      </View>
      {problem ? <Alert tone="error">{problem}</Alert> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: Spacing.md, flexWrap: "wrap" },
  grow: { flex: 1, minWidth: 140, gap: Spacing.xs },
});
