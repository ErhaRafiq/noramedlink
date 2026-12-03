import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";

import { Alert, Button, Card, Screen, Text } from "@/components/ui";
import { errorText } from "@/lib/errors-text";
import { useApi } from "@/session/session";
import { careApi } from "../api";
import { SlotPicker } from "../components/SlotPicker";
import { careKeys } from "../queries";
import { clinicDayLong, clinicTime } from "../time";

/** Move a booked visit to another open time of the same doctor. */
export function MoveScreen() {
  const { id, doctorId, doctor, date } = useLocalSearchParams<{
    id: string;
    doctorId: string;
    doctor: string;
    date: string;
  }>();
  const api = useApi();
  const router = useRouter();
  const client = useQueryClient();
  const [day, setDay] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);

  const move = useMutation({
    mutationFn: () => careApi.move(api, Number(id), slot!),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: careKeys.appointments }),
        client.invalidateQueries({ queryKey: ["care", "slots"] }),
      ]);
      router.back();
    },
    onError: () => client.invalidateQueries({ queryKey: careKeys.slots(Number(doctorId)) }),
  });

  return (
    <Screen edges={["left", "right"]}>
      <Card>
        <Text variant="title">{doctor}</Text>
        <Text variant="small" tone="textMuted">{`Now: ${clinicDayLong(date)}, ${clinicTime(date)} (PKT)`}</Text>
      </Card>
      <Card>
        <Text variant="title">Choose a new time</Text>
        <SlotPicker
          doctorId={Number(doctorId)}
          day={day}
          onDay={(d) => (setDay(d), setSlot(null))}
          selected={slot}
          onSelect={setSlot}
        />
      </Card>
      {move.isError ? (
        <Alert tone="error">{errorText(move.error, "The appointment could not be moved. Try again.")}</Alert>
      ) : null}
      <Button title="Move appointment" onPress={() => move.mutate()} loading={move.isPending} disabled={!slot} />
      <Button title="Keep the current time" variant="ghost" onPress={() => router.back()} disabled={move.isPending} />
    </Screen>
  );
}
