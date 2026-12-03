import { useLocalSearchParams, useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";

import { Async } from "@/components/Async";
import { Badge, Button, Card, Screen, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { PmdcBadge } from "../components/DoctorCard";
import { Stars } from "../components/Stars";
import { feeText, formatMoney, modeLabel, ratingText } from "../logic";
import { useDoctor, useReviews } from "../queries";
import { clinicDay, whenText } from "../time";
import type { Doctor } from "../types";

export function DoctorProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useDoctor(Number(id));
  return (
    <Screen edges={["left", "right"]}>
      <Async query={query}>{(doctor) => <Profile doctor={doctor} />}</Async>
    </Screen>
  );
}

function Profile({ doctor }: { doctor: Doctor }) {
  const router = useRouter();
  const reviews = useReviews(doctor.id);
  const modes = doctor.consultation_modes as string[];
  const next = doctor.next_available
    ? `Next open time: ${whenText(doctor.next_available)}`
    : doctor.has_schedule
      ? "No open times in the next 2 weeks."
      : "This doctor has not published a schedule yet.";

  return (
    <>
      <Card>
        <Text variant="title">{doctor.name}</Text>
        <Text tone="textMuted">{doctor.specialty}</Text>
        <Text variant="small" tone="textMuted">{`${doctor.location}${doctor.city ? `, ${doctor.city}` : ""}`}</Text>
        <PmdcBadge doctor={doctor} />
        {doctor.pmdc_verified ? (
          <Text variant="caption" tone="textMuted">
            {doctor.is_demo
              ? "Demo doctor: this verification was simulated and was never checked on the PMDC register."
              : "The registration number was checked on the PMDC public register. That says the registration is real, not that the doctor is right for you."}
          </Text>
        ) : null}
        <View style={styles.row}>
          {doctor.rating !== null && doctor.rating_count > 0 ? <Stars value={doctor.rating} /> : null}
          <Text variant="small" tone="textMuted">
            {ratingText(doctor.rating, doctor.rating_count)}
          </Text>
        </View>
      </Card>

      <Card>
        <Text variant="label">Visits</Text>
        <View style={styles.badges}>
          {modes.map((mode) => (
            <Badge key={mode} label={modeLabel(mode)} tone="info" />
          ))}
        </View>
        <Text>{`Consultation fee: ${feeText(doctor.consultation_fee)}`}</Text>
        {doctor.home_visit_fee ? (
          <Text variant="small" tone="textMuted">{`Home visit fee: ${formatMoney(doctor.home_visit_fee)}`}</Text>
        ) : null}
        <Text variant="small" tone="textMuted">
          {next}
        </Text>
      </Card>

      {doctor.bio || doctor.qualifications || doctor.experience_years || doctor.languages.length ? (
        <Card>
          <Text variant="label">About</Text>
          {doctor.bio ? <Text>{doctor.bio}</Text> : null}
          {doctor.qualifications ? <Text variant="small">{`Qualifications: ${doctor.qualifications}`}</Text> : null}
          {doctor.experience_years ? (
            <Text variant="small">{`Experience: ${doctor.experience_years} year${doctor.experience_years === 1 ? "" : "s"}`}</Text>
          ) : null}
          {doctor.languages.length ? <Text variant="small">{`Languages: ${doctor.languages.join(", ")}`}</Text> : null}
        </Card>
      ) : null}

      <Button
        title="Book an appointment"
        onPress={() => router.push(`/doctors/${doctor.id}/book`)}
        disabled={!doctor.has_schedule || modes.length === 0}
      />
      {!doctor.has_schedule ? (
        <Text variant="small" tone="textMuted">
          Booking opens when the doctor publishes a schedule.
        </Text>
      ) : null}

      <View style={styles.group}>
        <Text variant="title" accessibilityRole="header">
          What patients said
        </Text>
        <Async query={reviews}>
          {(items) =>
            items.length === 0 ? (
              <Text tone="textMuted">No reviews yet.</Text>
            ) : (
              <>
                {items.map((review, index) => (
                  <Card
                    key={index}
                    accessibilityLabel={`${review.rating} out of 5 stars, ${clinicDay(review.created_at)}`}
                  >
                    <View style={styles.row}>
                      <Stars value={review.rating} />
                      <Text variant="caption" tone="textMuted">
                        {clinicDay(review.created_at)}
                      </Text>
                    </View>
                    {review.comment ? (
                      <Text variant="small">{review.comment}</Text>
                    ) : (
                      <Text variant="small" tone="textMuted">
                        No comment.
                      </Text>
                    )}
                  </Card>
                ))}
              </>
            )
          }
        </Async>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: Spacing.sm },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.xs },
  group: { gap: Spacing.sm },
});
