import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import { Alert, Button, Chip, EmptyState, Input, Screen, Skeleton, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { errorText } from "@/lib/errors-text";
import { HealthFlagsCard } from "../components/HealthFlagsCard";
import { ReportListItem } from "../components/ReportListItem";
import { STATUS_FILTERS } from "../labels";
import { reportKeys, useDepartments, useReportList } from "../queries";
import type { ReportFilters } from "../types";

/** Waits for typing to pause before searching, so the server is not asked on every letter. */
function useDebounced<T>(value: T, ms = 400): T {
  const [held, setHeld] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setHeld(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return held;
}

export function ReportsScreen() {
  const router = useRouter();
  const client = useQueryClient();
  const [search, setSearch] = useState("");
  const [department, setDepartment] = useState("");
  const [status, setStatus] = useState<ReportFilters["status"]>("");
  const [refreshing, setRefreshing] = useState(false);
  const q = useDebounced(search);
  const filters: ReportFilters = { q, department, status };
  const list = useReportList(filters);
  const departments = useDepartments();

  const reports = list.data?.pages.flatMap((page) => page.items) ?? [];
  const total = list.data?.pages[0]?.total ?? 0;
  const filtered = q.trim() !== "" || department !== "" || status !== "";
  const usable = (departments.data ?? []).filter((d) => d.total_reports > 0 || d.slug === department);

  async function refresh() {
    setRefreshing(true);
    await client.invalidateQueries({ queryKey: reportKeys.all });
    setRefreshing(false);
  }

  return (
    <Screen refresh={{ refreshing, onRefresh: refresh }}>
      <Text variant="heading" accessibilityRole="header">
        Reports
      </Text>
      <HealthFlagsCard />
      <Button title="Upload a report" onPress={() => router.push("/reports/upload")} />

      <Input
        label="Search reports"
        value={search}
        onChangeText={setSearch}
        placeholder="Title, file name or summary"
        returnKeyType="search"
        autoCorrect={false}
      />

      {usable.length > 0 ? (
        <View style={styles.group}>
          <Text variant="label">Department</Text>
          <View style={styles.chips}>
            <Chip label="All" selected={department === ""} onPress={() => setDepartment("")} />
            {usable.map((d) => (
              <Chip
                key={d.slug}
                label={`${d.name} (${d.total_reports})`}
                selected={department === d.slug}
                onPress={() => setDepartment(department === d.slug ? "" : d.slug)}
              />
            ))}
          </View>
        </View>
      ) : null}
      <View style={styles.group}>
        <Text variant="label">Status</Text>
        <View style={styles.chips}>
          {STATUS_FILTERS.map((option) => (
            <Chip
              key={option.value || "all"}
              label={option.label}
              selected={status === option.value}
              onPress={() => setStatus(option.value)}
            />
          ))}
        </View>
      </View>

      {list.isPending ? (
        <View accessibilityRole="progressbar" accessibilityLabel="Loading reports" style={styles.group}>
          <Skeleton height={96} />
          <Skeleton height={96} />
        </View>
      ) : list.isError && reports.length === 0 ? (
        <View style={styles.group}>
          <Alert tone="error">{errorText(list.error, "Your reports could not be loaded.")}</Alert>
          <Button title="Try again" variant="secondary" fullWidth={false} onPress={() => list.refetch()} />
        </View>
      ) : reports.length === 0 ? (
        filtered ? (
          <EmptyState
            icon="search-outline"
            title="No reports match"
            description="Try other words, or clear the filters."
            action={{
              title: "Clear filters",
              onPress: () => {
                setSearch("");
                setDepartment("");
                setStatus("");
              },
            }}
          />
        ) : (
          <EmptyState
            icon="document-text-outline"
            title="No reports yet"
            description="Upload a lab report, a prescription or a discharge summary. The app reads it and explains it in simple words."
            action={{ title: "Upload a report", onPress: () => router.push("/reports/upload") }}
          />
        )
      ) : (
        <View style={styles.group}>
          <Text
            variant="small"
            tone="textMuted"
            accessibilityLiveRegion="polite"
          >{`${total} report${total === 1 ? "" : "s"}${filtered ? " found" : ""}`}</Text>
          {reports.map((report) => (
            <ReportListItem key={report.id} report={report} />
          ))}
          {list.isError ? (
            <Alert tone="error">{errorText(list.error, "More reports could not be loaded.")}</Alert>
          ) : null}
          {list.hasNextPage ? (
            <Button
              title="Show more"
              variant="secondary"
              onPress={() => list.fetchNextPage()}
              loading={list.isFetchingNextPage}
            />
          ) : null}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
});
