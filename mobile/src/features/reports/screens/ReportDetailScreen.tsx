import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { Alert as NativeAlert, StyleSheet, View } from "react-native";

import { Async } from "@/components/Async";
import { Alert, Badge, Button, Card, Chip, Input, Screen, Text } from "@/components/ui";
import { Radius, Spacing } from "@/constants/theme";
import { formatDay } from "@/features/health/format";
import { isSafeWebUrl } from "@/lib/safe-url";
import { errorText } from "@/lib/errors-text";
import { useApi } from "@/session/session";
import { fileAddress, reportsApi } from "../api";
import { ExplanationView } from "../components/ExplanationView";
import { readingLabel, summaryOrigin, validationLabel, warningText } from "../labels";
import { reportKeys, useDepartments, useReport } from "../queries";
import type { Report } from "../types";

export function ReportDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const reportId = Number(id);
  const query = useReport(reportId);
  return (
    <Screen sensitive edges={["left", "right"]}>
      <Async query={query}>{(report) => <Detail report={report} />}</Async>
    </Screen>
  );
}

/** After a change to one report: keep its cache fresh, and rebuild what depends on its text. */
function useAfterChange(id: number) {
  const client = useQueryClient();
  return async (updated?: Report) => {
    if (updated) client.setQueryData(reportKeys.one(id), updated);
    await Promise.all([
      client.invalidateQueries({ queryKey: ["reports", "list"] }),
      client.invalidateQueries({ queryKey: reportKeys.explanation(id) }),
      client.invalidateQueries({ queryKey: reportKeys.flags }),
      client.invalidateQueries({ queryKey: reportKeys.tiles }),
    ]);
  };
}

function Detail({ report }: { report: Report }) {
  const api = useApi();
  const after = useAfterChange(report.id);
  const validation = validationLabel(report.validation_status);
  const reading = readingLabel(report.ocr_status);
  const origin = summaryOrigin(report.patient_summary_source ?? report.summary_source);
  const summary = (report.patient_summary || report.summary || "").trim();
  const unreadable = report.ocr_status.toUpperCase() === "FAILED";
  const needsCheck = report.ocr_status.toUpperCase() === "NEEDS_REVIEW";
  const uncertain = report.structured_data_json.uncertain_values ?? [];

  const readAgain = useMutation({ mutationFn: () => reportsApi.readAgain(api, report.id), onSuccess: after });
  const [editing, setEditing] = useState(false);

  return (
    <>
      <Card>
        <Text variant="title">{report.title}</Text>
        <Text
          variant="small"
          tone="textMuted"
        >{`${report.department_name} · uploaded ${formatDay(report.upload_date)}`}</Text>
        <View style={styles.badges}>
          <Badge label={validation.label} tone={validation.tone} />
          <Badge label={reading.label} tone={reading.tone} />
        </View>
        <Text
          variant="small"
          tone="textMuted"
        >{`${report.file_type.toUpperCase()}${typeof report.ocr_confidence === "number" ? ` · reading confidence ${Math.round(report.ocr_confidence * 100)}%` : ""}`}</Text>
      </Card>

      {unreadable || needsCheck ? (
        <Alert tone="warning" title={unreadable ? "The report could not be read" : "Please check the text"}>
          {unreadable
            ? "The app could not read the text in this file, so there is no summary yet. Try reading it again, or type the text in yourself."
            : "The app was not sure about some of the text. Check it below and correct anything that is wrong."}
        </Alert>
      ) : null}
      {unreadable ? (
        <View style={styles.group}>
          <Button
            title="Read it again"
            variant="secondary"
            onPress={() => readAgain.mutate()}
            loading={readAgain.isPending}
          />
          {readAgain.isError ? (
            <Alert tone="error">{errorText(readAgain.error, "The report could not be read again.")}</Alert>
          ) : null}
        </View>
      ) : null}

      <Attention report={report} />

      {summary ? (
        <Card accessibilityLabel="Summary">
          <Text variant="title">Summary</Text>
          <Badge label={origin.label} tone={origin.aiWritten ? "info" : "neutral"} />
          <Text>{summary}</Text>
          <Text variant="caption" tone="textMuted">
            {origin.note}
          </Text>
        </Card>
      ) : null}

      {uncertain.length > 0 ? (
        <Card accessibilityLabel="Numbers to double-check">
          <Text variant="title">Numbers to double-check</Text>
          <Text variant="small" tone="textMuted">
            The app was not sure it read these correctly. Compare them with your report.
          </Text>
          {uncertain.slice(0, 8).map((value, index) => (
            <Text
              key={`${value.text}-${index}`}
              variant="small"
            >{`• ${value.text}${value.line ? ` (${value.line})` : ""}`}</Text>
          ))}
        </Card>
      ) : null}

      {!unreadable ? (
        <ExplanationView reportId={report.id} alreadyShown={report.rule_warnings.map(warningText)} />
      ) : null}

      <FileCard report={report} />
      <TextCard report={report} editing={editing} setEditing={setEditing} />
      <Manage report={report} />
    </>
  );
}

function Attention({ report }: { report: Report }) {
  const urgent = report.rule_warnings.filter((w) => w.severity === "HIGH_RISK");
  const caution = report.rule_warnings.filter((w) => w.severity === "CAUTION");
  const conditions = report.conditions_mentioned;
  if (!urgent.length && !caution.length && !conditions.length) return null;
  return (
    <View style={styles.group}>
      {urgent.length > 0 ? (
        <Alert tone="error" title="Needs prompt attention from a doctor">
          {`${urgent.map((w) => `• ${warningText(w)}`).join("\n")}\n\nPlease contact your doctor soon. If you feel very unwell, call 1122 or go to the nearest emergency department.`}
        </Alert>
      ) : null}
      {caution.length > 0 ? (
        <Alert tone="warning" title="Points to go over with your doctor">
          {caution.map((w) => `• ${warningText(w)}`).join("\n")}
        </Alert>
      ) : null}
      {conditions.length > 0 ? (
        <Card accessibilityLabel="Conditions mentioned in your report">
          <Text variant="label">Conditions mentioned in your report</Text>
          <View style={styles.badges}>
            {conditions.map((c) => (
              <Badge
                key={c.name}
                label={`${c.plain.charAt(0).toUpperCase()}${c.plain.slice(1)}${c.chronic ? " · long-term" : ""}`}
                tone={c.chronic ? "warning" : "info"}
              />
            ))}
          </View>
          <Text variant="caption" tone="textMuted">
            Mentioned in your report. The app does not diagnose; ask your doctor what these mean for you.
          </Text>
        </Card>
      ) : null}
    </View>
  );
}

function FileCard({ report }: { report: Report }) {
  const api = useApi();
  const client = useQueryClient();
  const [failed, setFailed] = useState(false);
  const [opening, setOpening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const address = fileAddress(api.address, report.file_access_url);
  const isImage =
    report.file_type.toLowerCase().match(/^(jpe?g|png|webp|heic|heif|tiff?)$/) !== null ||
    (address?.startsWith("data:image") ?? false);

  // The signed link lasts 10 minutes, so a fresh one is asked for each time the file is opened.
  async function open() {
    setOpening(true);
    setProblem(null);
    try {
      const fresh = await reportsApi.one(api, report.id);
      client.setQueryData(reportKeys.one(report.id), fresh);
      const link = fileAddress(api.address, fresh.file_access_url);
      if (!link || !isSafeWebUrl(link, { allowHttp: api.address.startsWith("http://") }))
        setProblem("The original file could not be found for this report.");
      else await WebBrowser.openBrowserAsync(link);
    } catch (error) {
      setProblem(errorText(error, "The file could not be opened. Try again."));
    } finally {
      setOpening(false);
    }
  }

  async function reload() {
    setFailed(false);
    await client.invalidateQueries({ queryKey: reportKeys.one(report.id) });
  }

  return (
    <Card accessibilityLabel="Original file">
      <Text variant="title">Original file</Text>
      <Text variant="small" tone="textMuted">
        {report.original_file_name}
      </Text>
      {!address ? (
        <Text tone="textMuted">The original file is not available for this report.</Text>
      ) : isImage && !failed ? (
        <Image
          source={{ uri: address }}
          style={styles.preview}
          contentFit="contain"
          accessibilityLabel={`Uploaded file: ${report.title}`}
          onError={() => setFailed(true)}
        />
      ) : null}
      {failed ? <Button title="Reload the picture" variant="secondary" onPress={reload} /> : null}
      {address ? <Button title="Open the original file" variant="secondary" onPress={open} loading={opening} /> : null}
      {problem ? <Alert tone="error">{problem}</Alert> : null}
    </Card>
  );
}

function TextCard({
  report,
  editing,
  setEditing,
}: {
  report: Report;
  editing: boolean;
  setEditing: (value: boolean) => void;
}) {
  const api = useApi();
  const after = useAfterChange(report.id);
  const [text, setText] = useState(report.extracted_text ?? "");
  const [shown, setShown] = useState(false);
  const save = useMutation({
    mutationFn: () => reportsApi.update(api, report.id, { extracted_text: text.trim() }),
    onSuccess: async (updated) => {
      await after(updated);
      setEditing(false);
    },
  });
  const has = (report.extracted_text ?? "").trim().length > 0;

  return (
    <Card accessibilityLabel="Text of the report">
      <Text variant="title">Text of the report</Text>
      {!has && !editing ? <Text tone="textMuted">No text was read from this file.</Text> : null}
      {editing ? (
        <>
          <Text variant="small" tone="textMuted">
            Correct anything the app misread. Saving reads the report again with your changes, so the summary and the
            explanation are rebuilt.
          </Text>
          <Input
            label="Report text"
            value={text}
            onChangeText={setText}
            multiline
            numberOfLines={10}
            maxLength={60000}
          />
          {save.isError ? (
            <Alert tone="error">{errorText(save.error, "The text could not be saved. Try again.")}</Alert>
          ) : null}
          <Button
            title="Save and read again"
            onPress={() => save.mutate()}
            loading={save.isPending}
            disabled={text.trim().length < 3}
          />
          <Button
            title="Cancel"
            variant="ghost"
            onPress={() => (setText(report.extracted_text ?? ""), setEditing(false))}
          />
        </>
      ) : (
        <>
          {has && shown ? (
            <Text variant="small" selectable>
              {report.extracted_text}
            </Text>
          ) : null}
          {has ? (
            <Button
              title={shown ? "Hide the text" : "Show the text"}
              variant="secondary"
              onPress={() => setShown(!shown)}
            />
          ) : null}
          <Button
            title={has ? "Correct the text" : "Type the text yourself"}
            variant="secondary"
            onPress={() => (setText(report.extracted_text ?? ""), setEditing(true))}
          />
        </>
      )}
    </Card>
  );
}

function Manage({ report }: { report: Report }) {
  const api = useApi();
  const router = useRouter();
  const after = useAfterChange(report.id);
  const departments = useDepartments();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(report.title);
  const [department, setDepartment] = useState(report.department_slug);

  const rename = useMutation({
    mutationFn: () =>
      reportsApi.update(api, report.id, {
        title: title.trim(),
        ...(department !== report.department_slug ? { department } : {}),
      }),
    onSuccess: async (updated) => {
      await after(updated);
      setOpen(false);
    },
  });
  const remove = useMutation({
    mutationFn: () => reportsApi.remove(api, report.id),
    onSuccess: async () => {
      await after();
      router.replace("/reports");
    },
  });

  function confirmDelete() {
    NativeAlert.alert(
      "Delete this report?",
      `${report.title} will be removed, with its summary and its original file. This cannot be undone.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Delete", style: "destructive", onPress: () => remove.mutate() },
      ],
    );
  }

  return (
    <Card accessibilityLabel="Manage this report">
      <Text variant="title">Manage</Text>
      {open ? (
        <>
          <Input label="Title" value={title} onChangeText={setTitle} maxLength={180} />
          <View style={styles.chips}>
            {(departments.data ?? []).map((d) => (
              <Chip
                key={d.slug}
                label={d.name}
                selected={department === d.slug}
                onPress={() => setDepartment(d.slug)}
              />
            ))}
          </View>
          {rename.isError ? <Alert tone="error">{errorText(rename.error)}</Alert> : null}
          <Button
            title="Save"
            onPress={() => rename.mutate()}
            loading={rename.isPending}
            disabled={title.trim().length === 0}
          />
          <Button title="Cancel" variant="ghost" onPress={() => setOpen(false)} />
        </>
      ) : (
        <Button title="Rename or change department" variant="secondary" onPress={() => setOpen(true)} />
      )}
      {remove.isError ? (
        <Alert tone="error">{errorText(remove.error, "The report could not be deleted.")}</Alert>
      ) : null}
      <Button title="Delete this report" variant="danger" onPress={confirmDelete} loading={remove.isPending} />
    </Card>
  );
}

const styles = StyleSheet.create({
  badges: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.xs },
  group: { gap: Spacing.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
  preview: { width: "100%", height: 320, borderRadius: Radius.control },
});
