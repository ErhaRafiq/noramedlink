import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";

import { Alert, Button, Screen, Skeleton } from "@/components/ui";
import { isApiError } from "@/lib/api/errors";
import { useSession } from "@/session/session";
import { verifyEmail } from "./api";
import { AuthHeader } from "./AuthHeader";

type State = { status: "checking" } | { status: "done"; message: string } | { status: "failed"; message: string };

/**
 * Opened from the link in the confirmation e-mail (noramedlink://verify-email?token=...). It makes the call itself, once
 * per visit. It works signed in or out: signed in, the account's "confirmed" flag is refreshed afterwards.
 */
export function VerifyEmailScreen() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  const { api, state: session, refreshUser } = useSession();
  const router = useRouter();
  const started = useRef(false);
  const [state, setState] = useState<State>(
    token
      ? { status: "checking" }
      : { status: "failed", message: "This link has no confirmation code. Open the link from the e-mail again." },
  );

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    verifyEmail(api, token).then(
      async (answer) => {
        setState({ status: "done", message: answer.message });
        await refreshUser();
      },
      (problem: unknown) =>
        setState({
          status: "failed",
          message: isApiError(problem) ? problem.message : "The link could not be checked. Try again.",
        }),
    );
  }, [token, api, refreshUser]);

  const signedIn = session.status === "signedIn" || session.status === "locked";
  const goOn = () => router.replace("/");

  return (
    <Screen center>
      <AuthHeader subtitle="Confirm your e-mail" />
      {state.status === "checking" ? (
        <>
          <Skeleton height={20} width="70%" />
          <Skeleton height={48} />
        </>
      ) : state.status === "done" ? (
        <>
          <Alert
            tone="success"
            title="E-mail confirmed"
          >{`${state.message} You will now get appointment confirmations and reminders by e-mail.`}</Alert>
          <Button title={signedIn ? "Continue" : "Continue to sign in"} onPress={goOn} />
        </>
      ) : (
        <>
          <Alert tone="error" title="This link did not work">
            {state.message}
          </Alert>
          <Button
            title={signedIn ? "Back to the app" : "Sign in to get a new link"}
            variant="secondary"
            onPress={goOn}
          />
        </>
      )}
    </Screen>
  );
}
