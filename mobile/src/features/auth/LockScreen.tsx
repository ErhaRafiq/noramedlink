import { useEffect, useRef, useState } from "react";

import { Alert, Button, Screen } from "@/components/ui";
import { useSession } from "@/session/session";
import { AuthHeader } from "./AuthHeader";

/** Shown while the app is locked. It asks for the fingerprint or face at once; the buttons are for a second try or to leave. */
export function LockScreen() {
  const { unlock, signOut } = useSession();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const asked = useRef(false);

  async function ask() {
    if (busy) return;
    setBusy(true);
    const ok = await unlock();
    setFailed(!ok);
    setBusy(false);
  }

  // Ask once, as soon as the lock appears.
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    unlock().then((ok) => setFailed(!ok));
  }, [unlock]);

  return (
    <Screen center>
      <AuthHeader subtitle="Nora MedLink is locked" />
      {failed ? <Alert tone="error">That did not work. Try again, or sign in with your password.</Alert> : null}
      <Button title="Unlock" onPress={ask} loading={busy} />
      <Button title="Sign in with a password instead" variant="ghost" onPress={signOut} />
    </Screen>
  );
}
