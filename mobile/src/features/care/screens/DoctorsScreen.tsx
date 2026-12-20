import { AppHeader } from "@/components/brand/AppHeader";
import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Alert, Button, Chip, EmptyState, Input, Screen, Skeleton, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { useDebounced } from "@/hooks/use-debounced";
import { useShowMore } from "@/hooks/use-show-more";
import { errorText } from "@/lib/errors-text";
import { DoctorCard } from "../components/DoctorCard";
import { EMPTY_FILTERS, isFiltered, MODE_LABEL, SORTS } from "../logic";
import { useDoctors } from "../queries";
import type { ConsultationMode, DoctorFilters } from "../types";

const RATINGS = [
  { value: "", label: "Any rating" },
  { value: "3", label: "3+" },
  { value: "4", label: "4+" },
  { value: "4.5", label: "4.5+" },
];

export function DoctorsScreen() {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [city, setCity] = useState("");
  const [fee, setFee] = useState("");
  const [open, setOpen] = useState(false);
  const [rest, setRest] = useState<Omit<DoctorFilters, "query" | "city" | "maxFee">>({
    specialty: "",
    mode: "",
    availableToday: false,
    pmdcVerified: false,
    gender: "",
    minRating: "",
    sort: "soonest",
  });
  const filters: DoctorFilters = {
    ...rest,
    query: useDebounced(search, 300),
    city: useDebounced(city, 300),
    maxFee: useDebounced(fee, 500),
  };

  const list = useDoctors(filters);
  const everyone = useDoctors(EMPTY_FILTERS); // unfiltered: where the specialties on offer come from
  const specialties = Array.from(new Set((everyone.data ?? []).map((d) => d.specialty))).sort();
  const filtered = isFiltered(filters);
  const active =
    [rest.specialty, rest.mode, rest.gender, rest.minRating, city.trim(), fee].filter(Boolean).length +
    (rest.availableToday ? 1 : 0) +
    (rest.pmdcVerified ? 1 : 0);

  function set<K extends keyof typeof rest>(name: K, value: (typeof rest)[K]) {
    setRest((current) => ({ ...current, [name]: value }));
  }

  function clear() {
    setSearch("");
    setCity("");
    setFee("");
    setRest((current) => ({ ...EMPTY_FILTERS, sort: current.sort }));
  }

  const doctors = list.data ?? [];
  const more = useShowMore(doctors.length, JSON.stringify(filters));

  return (
    <Screen>
      <AppHeader />
      <Text variant="heading" accessibilityRole="header">
        Doctors
      </Text>
      <View style={styles.chips}>
        <Button
          title="My appointments"
          variant="secondary"
          fullWidth={false}
          onPress={() => router.push("/doctors/my-appointments")}
        />
        <Button
          title="Payments"
          variant="secondary"
          fullWidth={false}
          onPress={() => router.push("/doctors/payments")}
        />
        <Button
          title="Recommend a specialist"
          variant="secondary"
          fullWidth={false}
          onPress={() => router.push("/doctors/symptoms")}
        />
        <Button
          title="Home visits"
          variant="secondary"
          fullWidth={false}
          onPress={() => router.push("/doctors/home-visits")}
        />
      </View>

      <Input
        label="Search doctors"
        value={search}
        onChangeText={setSearch}
        placeholder="Name, specialty, hospital or qualification"
        returnKeyType="search"
        autoCorrect={false}
      />

      <Button
        title={active > 0 ? `Filters (${active})` : "Filters"}
        variant="secondary"
        fullWidth={false}
        onPress={() => setOpen(!open)}
        accessibilityState={{ expanded: open }}
        accessibilityHint={open ? "Hides the filters and sorting" : "Shows the filters and sorting"}
      />
      {open ? (
        <View style={styles.group}>
          {specialties.length > 0 ? (
            <View style={styles.group}>
              <Text variant="label">Specialty</Text>
              <View style={styles.chips}>
                <Chip label="All specialties" selected={rest.specialty === ""} onPress={() => set("specialty", "")} />
                {specialties.map((specialty) => (
                  <Chip
                    key={specialty}
                    label={specialty}
                    selected={rest.specialty === specialty}
                    onPress={() => set("specialty", rest.specialty === specialty ? "" : specialty)}
                  />
                ))}
              </View>
            </View>
          ) : null}

          <View style={styles.group}>
            <Text variant="label">Type of visit</Text>
            <View style={styles.chips}>
              <Chip label="Any" selected={rest.mode === ""} onPress={() => set("mode", "")} />
              {(Object.keys(MODE_LABEL) as ConsultationMode[]).map((mode) => (
                <Chip
                  key={mode}
                  label={MODE_LABEL[mode]}
                  selected={rest.mode === mode}
                  onPress={() => set("mode", rest.mode === mode ? "" : mode)}
                />
              ))}
              <Chip
                label="Available today"
                selected={rest.availableToday}
                onPress={() => set("availableToday", !rest.availableToday)}
              />
              <Chip
                label="PMDC verified"
                selected={rest.pmdcVerified}
                onPress={() => set("pmdcVerified", !rest.pmdcVerified)}
              />
            </View>
          </View>

          <View style={styles.group}>
            <Input label="City or area" value={city} onChangeText={setCity} autoCorrect={false} />
            <Input
              label="Highest fee (PKR)"
              value={fee}
              onChangeText={(v) => setFee(v.replace(/\D/g, ""))}
              keyboardType="number-pad"
            />
            <View style={styles.group}>
              <Text variant="label">Doctor</Text>
              <View style={styles.chips}>
                <Chip label="Any" selected={rest.gender === ""} onPress={() => set("gender", "")} />
                <Chip
                  label="Female"
                  selected={rest.gender === "female"}
                  onPress={() => set("gender", rest.gender === "female" ? "" : "female")}
                />
                <Chip
                  label="Male"
                  selected={rest.gender === "male"}
                  onPress={() => set("gender", rest.gender === "male" ? "" : "male")}
                />
              </View>
            </View>
            <View style={styles.group}>
              <Text variant="label">Rating</Text>
              <View style={styles.chips}>
                {RATINGS.map((option) => (
                  <Chip
                    key={option.value || "any"}
                    label={option.label}
                    selected={rest.minRating === option.value}
                    onPress={() => set("minRating", option.value)}
                  />
                ))}
              </View>
            </View>
          </View>

          <View style={styles.group}>
            <Text variant="label">Sort by</Text>
            <View style={styles.chips}>
              {SORTS.map((option) => (
                <Chip
                  key={option.value}
                  label={option.label}
                  selected={rest.sort === option.value}
                  onPress={() => set("sort", option.value)}
                />
              ))}
            </View>
          </View>
        </View>
      ) : null}

      {list.isPending ? (
        <View accessibilityRole="progressbar" accessibilityLabel="Loading doctors" style={styles.group}>
          <Skeleton height={120} />
          <Skeleton height={120} />
        </View>
      ) : list.isError && doctors.length === 0 ? (
        <View style={styles.group}>
          <Alert tone="error">{errorText(list.error, "Doctors could not be loaded.")}</Alert>
          <Button title="Try again" variant="secondary" fullWidth={false} onPress={() => list.refetch()} />
        </View>
      ) : doctors.length === 0 ? (
        filtered ? (
          <EmptyState
            icon="search-outline"
            title="No doctors match"
            description="Try other words, or clear the filters."
            action={{ title: "Clear filters", onPress: clear }}
          />
        ) : (
          <EmptyState
            icon="people-outline"
            title="No doctors yet"
            description="Doctors appear here once an administrator has approved their registration."
          />
        )
      ) : (
        <View style={styles.group}>
          <Text
            variant="small"
            tone="textMuted"
            accessibilityLiveRegion="polite"
          >{`${doctors.length} doctor${doctors.length === 1 ? "" : "s"}${filtered ? " found" : ""}`}</Text>
          {doctors.slice(0, more.count).map((doctor) => (
            <DoctorCard key={doctor.id} doctor={doctor} />
          ))}
          {more.hasMore ? (
            <Button
              title={`Show more (${more.remaining} left)`}
              variant="secondary"
              fullWidth={false}
              onPress={more.showMore}
            />
          ) : null}
          {filtered ? <Button title="Clear filters" variant="ghost" fullWidth={false} onPress={clear} /> : null}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
});
