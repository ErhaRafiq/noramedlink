import { useEffect, useState } from "react";

import { Alert, Button, Card, Text } from "@/components/ui";
import { isApiError } from "@/lib/api/errors";
import { useSession, useUser } from "@/session/session";
import { resendVerification } from "./api";

/** The server allows a new confirmation link once a minute. */
export const RESEND_LINK_SECONDS = 60;

/** Shown until the e-mail address is confirmed: says so, and offers a new link (one at a time, as the server allows). */
export function EmailVerifyNotice() {
  const user = useUser();
  const { api, refreshUser } = useSession();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "info" | "error"; text: string } | null>(null);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  if (user.is_email_verified) return null;

  async function resend() {
    if (busy || wait > 0) return;
    setBusy(true);
    setMessage(null);
    try {
      const answer = await resendVerification(api);
      setMessage({ tone: "info", text: answer.message });
      setWait(RESEND_LINK_SECONDS);
    } catch (problem) {
      if (isApiError(problem) && problem.kind === "rateLimited" && problem.retryAfter)
        setWait(Math.max(problem.retryAfter, 1));
      setMessage({
        tone: "error",
        text: isApiError(problem) ? problem.message : "The link could not be sent. Try again.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <Text variant="label">Confirm your e-mail address</Text>
      <Text variant="small" tone="textMuted">
        {`We sent a link to ${user.email}. Open it on this phone to confirm. Until then you will not get appointment e-mails.`}
      </Text>
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
      <Button
        title={wait > 0 ? `Send a new link in ${wait} s` : "Send a new link"}
        variant="secondary"
        onPress={resend}
        loading={busy}
        disabled={wait > 0}
      />
      <Button title="I have confirmed it" variant="ghost" onPress={refreshUser} />
    </Card>
  );
}

/** A doctor's account waits for an administrator to approve the PMDC registration. */
export function DoctorReviewNotice() {
  const user = useUser();
  if (user.role !== "doctor" || user.verification_status.toLowerCase() === "approved") return null;
  return (
    <Alert tone="info" title="Your registration is being checked">
      An administrator checks your PMDC registration before patients can find or book you. You will be told when it is
      approved.
    </Alert>
  );
}
