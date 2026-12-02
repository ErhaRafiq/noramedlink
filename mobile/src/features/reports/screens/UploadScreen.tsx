import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Alert, Button, Card, Chip, Input, Screen, Text } from "@/components/ui";
import { Radius, Spacing } from "@/constants/theme";
import { errorText } from "@/lib/errors-text";
import { useApi } from "@/session/session";
import { reportsApi } from "../api";
import { usePicker } from "../picker-context";
import type { PickResult } from "../picker";
import { reportKeys, useDepartments } from "../queries";
import {
  ALLOWED_TEXT,
  buildUploadForm,
  isImage,
  MAX_UPLOAD_MB,
  nameFor,
  sizeText,
  validateFile,
  type PickedFile,
} from "../upload";

const DENIED: Record<"camera" | "photos", string> = {
  camera:
    "Camera access is off for Nora MedLink. Turn it on in the phone's settings, or choose a photo or file instead.",
  photos: "Photo access is off for Nora MedLink. Turn it on in the phone's settings, or choose a file instead.",
};

export function UploadScreen() {
  const api = useApi();
  const router = useRouter();
  const client = useQueryClient();
  const picker = usePicker();
  const departments = useDepartments();
  const [file, setFile] = useState<PickedFile | null>(null);
  const [title, setTitle] = useState("");
  const [department, setDepartment] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  const upload = useMutation({
    mutationFn: () => reportsApi.upload(api, buildUploadForm(file!, { title, department })),
    onSuccess: async (report) => {
      await client.invalidateQueries({ queryKey: reportKeys.all });
      router.replace(`/reports/${report.id}`);
    },
  });

  async function choose(source: () => Promise<PickResult>) {
    setProblem(null);
    upload.reset();
    const result = await source();
    if (result.kind === "picked") {
      setFile(result.file);
      const invalid = validateFile(result.file);
      if (invalid) setProblem(invalid);
    } else if (result.kind === "denied") setProblem(DENIED[result.what]);
    else if (result.kind === "failed") setProblem("That could not be opened. Try another file.");
  }

  function submit() {
    const invalid = validateFile(file);
    setProblem(invalid);
    if (!invalid) upload.mutate();
  }

  const busy = upload.isPending;

  return (
    <Screen edges={["left", "right"]}>
      <Text variant="small" tone="textMuted">
        {`The app reads the text in your report and explains it in simple words. You can upload ${ALLOWED_TEXT} files up to ${MAX_UPLOAD_MB} MB. Only you, and a doctor you give your one-time code, can see it.`}
      </Text>

      <Card>
        <Text variant="title">1. Choose the report</Text>
        <Button title="Take a photo" onPress={() => choose(picker.camera)} disabled={busy} />
        <Button title="Choose a photo" variant="secondary" onPress={() => choose(picker.library)} disabled={busy} />
        <Button title="Choose a file" variant="secondary" onPress={() => choose(picker.document)} disabled={busy} />
        {file ? (
          <View style={styles.file} accessibilityLabel={`Chosen: ${nameFor(file)}`}>
            {isImage(file) ? (
              <Image
                source={{ uri: file.uri }}
                style={styles.thumb}
                contentFit="cover"
                accessibilityIgnoresInvertColors
              />
            ) : null}
            <View style={styles.grow}>
              <Text variant="bodyMedium">{nameFor(file)}</Text>
              {file.size ? (
                <Text variant="small" tone="textMuted">
                  {sizeText(file.size)}
                </Text>
              ) : null}
            </View>
            <Button
              title="Remove"
              variant="ghost"
              fullWidth={false}
              onPress={() => (setFile(null), setProblem(null))}
              disabled={busy}
            />
          </View>
        ) : null}
      </Card>

      <Card>
        <Text variant="title">2. Details (optional)</Text>
        <Input
          label="Title"
          value={title}
          onChangeText={setTitle}
          placeholder="For example: Blood test, March"
          maxLength={180}
          editable={!busy}
        />
        {(departments.data ?? []).length > 0 ? (
          <View style={styles.group}>
            <Text variant="label">Department</Text>
            <Text variant="small" tone="textMuted">
              Leave empty and the app chooses from the report.
            </Text>
            <View style={styles.chips}>
              {(departments.data ?? []).map((d) => (
                <Chip
                  key={d.slug}
                  label={d.name}
                  selected={department === d.slug}
                  onPress={() => setDepartment(department === d.slug ? "" : d.slug)}
                />
              ))}
            </View>
          </View>
        ) : null}
      </Card>

      {problem ? <Alert tone="error">{problem}</Alert> : null}
      {upload.isError ? (
        <Alert tone="error">{errorText(upload.error, "The report could not be uploaded. Try again.")}</Alert>
      ) : null}
      {busy ? (
        <Alert tone="info" title="Reading your report">
          This can take a minute. Please keep the app open.
        </Alert>
      ) : null}
      <Button
        title={busy ? "Uploading…" : "Upload and read the report"}
        onPress={submit}
        loading={busy}
        disabled={!file}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  file: { flexDirection: "row", alignItems: "center", gap: Spacing.md },
  thumb: { width: 56, height: 56, borderRadius: Radius.control },
  grow: { flex: 1, gap: 2 },
  group: { gap: Spacing.xs },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
});
