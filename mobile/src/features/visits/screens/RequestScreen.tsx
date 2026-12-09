import { useMutation } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { Alert, Badge, Button, Card, Input, Screen, SegmentedControl, Skeleton, Text } from "@/components/ui";
import { Radius, Spacing } from "@/constants/theme";
import { EmergencyNotice } from "@/features/symptoms/SymptomCheckerScreen";
import { useTheme } from "@/hooks/use-theme";
import { errorText } from "@/lib/errors-text";
import { useApi } from "@/session/session";
import { formatMoney } from "@/features/care/logic";
import { visitsApi } from "../api";
import { ClinicList } from "../components/ClinicList";
import { validLatitude, validLongitude } from "../logic";
import { useDeviceLocation } from "../location-context";
import { useChecklist, useRefreshVisits } from "../queries";
import type { DoctorChoice, DoctorGender, Outcome, Place, RequestCheck } from "../types";

const PHONE = /^[0-9+()\- ]{7,20}$/;
type YesNo = "yes" | "no";

/**
 * Ask for a home visit. The server runs the emergency gate first: a red flag or a "yes" on a safety question saves nothing
 * and shows only the 1122 notice. Location comes from the phone (accuracy shown) or is typed.
 */
export function RequestScreen() {
  const router = useRouter();
  const api = useApi();
  const device = useDeviceLocation();
  const refresh = useRefreshVisits();
  const checklist = useChecklist();

  const [reason, setReason] = useState("");
  const [answers, setAnswers] = useState<Record<string, YesNo>>({});
  const [place, setPlace] = useState<Place | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationProblem, setLocationProblem] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [gender, setGender] = useState<DoctorGender | "any">("any");
  const [mode, setMode] = useState<"auto" | "choose">("auto");
  const [choice, setChoice] = useState<number | null>(null);
  const [found, setFound] = useState<{ key: string; doctors: DoctorChoice[] } | null>(null);
  const [stop, setStop] = useState<Outcome | null>(null);
  const [showErrors, setShowErrors] = useState(false);

  const questions = checklist.data?.questions ?? [];
  const typedPlace: Place | null =
    typing && validLatitude(lat) && validLongitude(lng)
      ? { latitude: Number(lat), longitude: Number(lng), accuracy_m: null, source: "manual" }
      : null;
  const where = typing ? typedPlace : place;

  const check: RequestCheck | null = where
    ? {
        reason: reason.trim(),
        checklist: Object.fromEntries(Object.entries(answers).map(([id, v]) => [id, v === "yes"])),
        location: where,
        ...(gender === "any" ? {} : { doctor_gender: gender }),
      }
    : null;
  const checkKey = JSON.stringify(check);
  const doctors = found?.key === checkKey ? found.doctors : null; // a search is out of date once the request changes

  const problems = {
    reason: reason.trim().length < 5 ? "Describe the problem in a few words." : null,
    questions: questions.some((q) => !answers[q.id]) ? "Answer every safety question." : null,
    place: where ? null : typing ? "Enter a valid latitude and longitude." : "Share your location, or type it.",
    address: address.trim().length < 5 ? "Enter the address where the doctor should come." : null,
    phone: PHONE.test(phone.trim()) ? null : "Enter a phone number the doctor can call.",
    doctor:
      mode === "choose" && (choice === null || !doctors?.some((d) => d.doctor_id === choice))
        ? "Find doctors and choose one, or use automatic matching."
        : null,
  };
  const invalid = Object.values(problems).some(Boolean);
  const registered = (doctors ?? []).filter((d) => !d.is_demo);
  const demo = (doctors ?? []).filter((d) => d.is_demo);

  async function locate() {
    setLocating(true);
    setLocationProblem(null);
    const result = await device.current();
    setLocating(false);
    if (result.kind === "found") {
      setPlace(result.place);
      setTyping(false);
    } else {
      setLocationProblem(
        result.kind === "denied"
          ? "Location permission was refused. Allow it in the phone's settings, or type your coordinates."
          : result.kind === "unavailable"
            ? "Location is switched off on this phone. Turn it on, or type your coordinates."
            : "Your location could not be found. Try again, or type your coordinates.",
      );
    }
  }

  function settle(outcome: Outcome) {
    if (outcome.outcome === "emergency" || outcome.outcome === "not_suitable") setStop(outcome);
  }

  const search = useMutation({
    mutationFn: (body: RequestCheck) => visitsApi.search(api, body),
    onSuccess: (outcome, body) => {
      if (outcome.outcome === "doctors") setFound({ key: JSON.stringify(body), doctors: outcome.doctors });
      else settle(outcome);
    },
  });

  const send = useMutation({
    mutationFn: (body: Parameters<typeof visitsApi.create>[1]) => visitsApi.create(api, body),
    onSuccess: async (outcome) => {
      if (outcome.outcome === "created") {
        await refresh();
        router.replace("/doctors/home-visits");
      } else settle(outcome);
    },
  });

  function submit() {
    setShowErrors(true);
    if (invalid || !check) return;
    send.mutate({
      ...check,
      mode,
      ...(mode === "choose" && choice !== null ? { doctor_id: choice } : {}),
      phone: phone.trim(),
      address_text: address.trim(),
    });
  }

  if (stop) {
    return (
      <Screen sensitive edges={["left", "right"]}>
        {stop.outcome === "emergency" ? (
          <EmergencyNotice notice={stop.message} signs={stop.red_flags} />
        ) : (
          <Card>
            <Text variant="title">A clinic visit is better</Text>
            <Text>{stop.message}</Text>
            <Button title="Find a doctor" onPress={() => router.replace("/doctors")} />
          </Card>
        )}
        <Text variant="small" tone="textMuted">
          Nothing was saved from this request.
        </Text>
        <Button title="Start over" variant="ghost" onPress={() => setStop(null)} />
      </Screen>
    );
  }

  return (
    <Screen sensitive edges={["left", "right"]}>
      <Alert tone="error">
        If this is an emergency, call 1122 or go to the nearest emergency department now. Do not wait for a reply here.
      </Alert>

      <Input
        label="What is the problem?"
        value={reason}
        onChangeText={setReason}
        multiline
        maxLength={1000}
        error={showErrors ? problems.reason : null}
        editable={!send.isPending}
      />

      <View style={styles.group}>
        <Text variant="title">Safety questions</Text>
        {checklist.isPending ? (
          <Skeleton height={120} />
        ) : checklist.isError ? (
          <View style={styles.group}>
            <Alert tone="error">{errorText(checklist.error, "The safety questions could not be loaded.")}</Alert>
            <Button title="Try again" variant="secondary" fullWidth={false} onPress={() => checklist.refetch()} />
          </View>
        ) : (
          questions.map((q) => (
            <SegmentedControl<YesNo>
              key={q.id}
              label={q.question}
              value={answers[q.id] ?? ""}
              options={[
                { value: "no", label: "No" },
                { value: "yes", label: "Yes" },
              ]}
              onChange={(value) => setAnswers((current) => ({ ...current, [q.id]: value }))}
            />
          ))
        )}
        {showErrors && problems.questions ? (
          <Text tone="danger" variant="small">
            {problems.questions}
          </Text>
        ) : null}
      </View>

      <View style={styles.group}>
        <Text variant="title">Where are you?</Text>
        {where ? (
          <Text accessibilityLiveRegion="polite">
            {where.source === "device"
              ? `Your phone's location${where.accuracy_m ? `, accurate to about ${Math.round(where.accuracy_m)} m` : ""}.`
              : "The coordinates you typed."}
          </Text>
        ) : null}
        <Button
          title={where?.source === "device" ? "Update my location" : "Use my location"}
          variant="secondary"
          onPress={() => void locate()}
          loading={locating}
        />
        {locationProblem ? <Alert tone="warning">{locationProblem}</Alert> : null}
        <Button
          title={typing ? "Use my phone's location instead" : "Type latitude and longitude instead"}
          variant="ghost"
          fullWidth={false}
          onPress={() => setTyping(!typing)}
        />
        {typing ? (
          <View style={styles.group}>
            <Input
              label="Latitude"
              value={lat}
              onChangeText={setLat}
              keyboardType="numbers-and-punctuation"
              placeholder="33.6938"
            />
            <Input
              label="Longitude"
              value={lng}
              onChangeText={setLng}
              keyboardType="numbers-and-punctuation"
              placeholder="73.0652"
            />
          </View>
        ) : null}
        {showErrors && problems.place ? (
          <Text tone="danger" variant="small">
            {problems.place}
          </Text>
        ) : null}
        <Input
          label="Address for the visit"
          value={address}
          onChangeText={setAddress}
          maxLength={300}
          helper="House, street and area. Only the doctor who accepts sees it."
          error={showErrors ? problems.address : null}
        />
        <Input
          label="Phone number"
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          maxLength={20}
          helper="Only the doctor who accepts sees it."
          error={showErrors ? problems.phone : null}
        />
      </View>

      <View style={styles.group}>
        <SegmentedControl<DoctorGender | "any">
          label="Doctor"
          value={gender}
          options={[
            { value: "any", label: "Any" },
            { value: "female", label: "Female" },
            { value: "male", label: "Male" },
          ]}
          onChange={setGender}
        />
        <SegmentedControl<"auto" | "choose">
          label="How to find a doctor"
          value={mode}
          options={[
            { value: "auto", label: "Match me" },
            { value: "choose", label: "I will choose" },
          ]}
          onChange={setMode}
        />
        {mode === "choose" ? (
          <View style={styles.group}>
            <Button
              title="Find doctors near me"
              variant="secondary"
              fullWidth={false}
              loading={search.isPending}
              disabled={!check || !!problems.reason || !!problems.questions}
              onPress={() => check && search.mutate(check)}
            />
            {search.isError ? (
              <Alert tone="error">{errorText(search.error, "Doctors could not be found.")}</Alert>
            ) : null}
            {doctors ? (
              <>
                <View style={styles.group}>
                  <Text variant="title" accessibilityRole="header">
                    Available on Nora MedLink
                  </Text>
                  {registered.length === 0 ? (
                    <Text tone="textMuted">
                      No doctor near you takes home visits right now. Try automatic matching later.
                    </Text>
                  ) : (
                    registered.map((d) => (
                      <DoctorOption
                        key={d.doctor_id}
                        doctor={d}
                        selected={choice === d.doctor_id}
                        onPress={() => setChoice(d.doctor_id)}
                      />
                    ))
                  )}
                </View>
                {/* After the safety questions have passed. Real listings: unverified, not on Nora, never sent a request. */}
                {where ? <ClinicList place={where} variant="section" /> : null}
                {demo.length > 0 ? (
                  <View style={styles.group}>
                    <Text variant="title" accessibilityRole="header">
                      Demo doctors (test accounts)
                    </Text>
                    <Text tone="textMuted">
                      Made-up doctors used to demonstrate Nora MedLink. They are not real people, and a request sent to
                      one is a test.
                    </Text>
                    {demo.map((d) => (
                      <DoctorOption
                        key={d.doctor_id}
                        doctor={d}
                        selected={choice === d.doctor_id}
                        onPress={() => setChoice(d.doctor_id)}
                      />
                    ))}
                  </View>
                ) : null}
              </>
            ) : null}
            {showErrors && problems.doctor ? (
              <Text tone="danger" variant="small">
                {problems.doctor}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>

      {send.isError ? (
        <Alert tone="error">{errorText(send.error, "The request could not be sent. Try again.")}</Alert>
      ) : null}
      <Button title="Send request" onPress={submit} loading={send.isPending} />
      <Text variant="small" tone="textMuted">
        The request goes to the best-matched doctors near you, who have a few minutes to answer. You can cancel until
        the doctor arrives.
      </Text>
    </Screen>
  );
}

function DoctorOption({
  doctor: d,
  selected,
  onPress,
}: {
  doctor: DoctorChoice;
  selected: boolean;
  onPress: () => void;
}) {
  const colors = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${d.name}, ${d.specialty}, ${d.distance}`}
      onPress={onPress}
      style={[
        styles.doctor,
        { borderColor: selected ? colors.primary : colors.border, backgroundColor: colors.surface },
      ]}
    >
      <Text variant="bodyMedium">{d.name}</Text>
      <Text variant="small" tone="textMuted">{`${d.specialty}${d.hospital ? ` · ${d.hospital}` : ""}`}</Text>
      <Text variant="small">{`${d.distance} · ${d.availability === "now" ? "available now" : "available soon"}`}</Text>
      <Text variant="small">
        {d.home_visit_fee ? `Home visit fee ${formatMoney(d.home_visit_fee)}` : "Home visit fee not set"}
      </Text>
      {d.pmdc_verified ? (
        <View style={styles.badges}>
          <Badge label="PMDC verified" tone="success" />
          {d.is_demo ? <Badge label="demo" tone="neutral" /> : null}
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.sm },
  badges: { flexDirection: "row", gap: Spacing.xs },
  doctor: { borderWidth: 2, borderRadius: Radius.card, padding: Spacing.md, gap: Spacing.xs },
});
