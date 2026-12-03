import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";

import { Alert, Button, Card, Input, Screen, Text } from "@/components/ui";
import { errorText } from "@/lib/errors-text";
import { useApi } from "@/session/session";
import { careApi } from "../api";
import { StarInput } from "../components/Stars";
import { careKeys } from "../queries";

/** Rate a completed visit, once. The comment can be read by other patients, so it carries a warning. */
export function RateScreen() {
  const { id, doctor } = useLocalSearchParams<{ id: string; doctor: string }>();
  const api = useApi();
  const router = useRouter();
  const client = useQueryClient();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");

  const save = useMutation({
    mutationFn: () =>
      careApi.review(api, Number(id), { rating, ...(comment.trim() ? { comment: comment.trim() } : {}) }),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: careKeys.appointments }),
        client.invalidateQueries({ queryKey: ["care", "reviews"] }),
        client.invalidateQueries({ queryKey: ["care", "doctors"] }),
      ]);
      router.back();
    },
  });

  return (
    <Screen edges={["left", "right"]}>
      <Card>
        <Text variant="title">{doctor}</Text>
        <Text tone="textMuted">How was your visit?</Text>
        <StarInput value={rating} onChange={setRating} disabled={save.isPending} />
        <Input
          label="Comment (optional)"
          value={comment}
          onChangeText={setComment}
          multiline
          maxLength={500}
          helper="Other patients can read this. Do not include your name or medical details."
          editable={!save.isPending}
        />
      </Card>
      {save.isError ? (
        <Alert tone="error">{errorText(save.error, "Your rating could not be saved. Try again.")}</Alert>
      ) : null}
      <Button title="Save rating" onPress={() => save.mutate()} loading={save.isPending} disabled={rating === 0} />
      <Button title="Not now" variant="ghost" onPress={() => router.back()} disabled={save.isPending} />
    </Screen>
  );
}
