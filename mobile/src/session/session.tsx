import { clearOfflineCache } from "@/lib/offline-cache";
import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";

import { envResult } from "@/config/env";
import { ApiClient } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import { secureTokenStore } from "@/lib/api/secure-token-store";
import type { TokenStore } from "@/lib/api/token-store";
import { deviceBiometrics, type Biometrics } from "@/lib/biometrics";
import type { User } from "@/lib/types";

export type SessionState =
  | { status: "loading" } // reading the stored session
  | { status: "signedOut"; ended: boolean } // ended: the server ended the session (as opposed to the person signing out)
  | { status: "signedIn"; user: User }
  | { status: "locked"; user: User } // signed in, waiting for the fingerprint or face
  | { status: "unavailable"; message: string }; // there is a stored session but the server could not be reached

type SessionValue = {
  state: SessionState;
  api: ApiClient;
  signIn(email: string, password: string): Promise<void>;
  /** Used after sign-up: the new account is signed in with the tokens the server returned. */
  adopt(body: Parameters<ApiClient["adoptTokens"]>[0]): Promise<void>;
  signOut(): Promise<void>;
  /** Tries again after "unavailable". */
  retry(): void;
  /** Asks the server who is signed in (for example after the e-mail was confirmed elsewhere). Failures change nothing. */
  refreshUser(): Promise<void>;
  /** Fingerprint or face unlock: whether the phone offers it and whether it is switched on. */
  biometric: { available: boolean; enabled: boolean };
  /** Switches it on (after one successful check, so it is known to work) or off. Returns whether it ended up on. */
  setBiometricEnabled(on: boolean): Promise<boolean>;
  /** Asks for the fingerprint or face; true opens the app. */
  unlock(): Promise<boolean>;
};

const SessionContext = createContext<SessionValue | null>(null);

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession must be used inside <SessionProvider>");
  return value;
}

/** The signed-in user. Only for screens that sit behind the sign-in guard; throws anywhere else. */
export function useUser(): User {
  const { state } = useSession();
  if (state.status !== "signedIn") throw new Error("useUser was used while nobody is signed in");
  return state.user;
}

export function useApi(): ApiClient {
  return useSession().api;
}

/** Locks again when the app comes back after this long in the background. */
export const LOCK_AFTER_MS = 2 * 60 * 1000;

type Props = {
  children: ReactNode;
  baseUrl?: string;
  tokens?: TokenStore;
  fetchImpl?: typeof fetch;
  biometrics?: Biometrics;
  lockAfterMs?: number;
};

/**
 * Owns the API client and the signed-in state.
 *
 * Start-up: no stored tokens means signed out. Stored tokens are checked with GET /auth/me (the client refreshes an
 * expired access token by itself). If the server refuses, the user is signed out; if it simply cannot be reached the
 * state is "unavailable" with a retry, and the tokens are kept, so bad Wi-Fi never signs anyone out.
 * With biometric unlock on, a restored session starts "locked", and locks again after LOCK_AFTER_MS in the background.
 */
export function SessionProvider({
  children,
  baseUrl,
  tokens = secureTokenStore,
  fetchImpl,
  biometrics = deviceBiometrics,
  lockAfterMs = LOCK_AFTER_MS,
}: Props) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<SessionState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [biometric, setBiometric] = useState({ available: false, enabled: false });

  const address = baseUrl ?? (envResult.ok ? envResult.env.apiUrl : "http://invalid.local");
  const [api] = useState(() => new ApiClient({ baseUrl: address, tokens, fetchImpl }));

  // The client tells us when the server ends the session (the refresh token was refused).
  useEffect(
    () =>
      api.listenForSignOut(() => {
        queryClient.clear(); // nothing from the last person stays in memory
        void clearOfflineCache(); // nor on the phone
        setState({ status: "signedOut", ended: true });
      }),
    [api, queryClient],
  );

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        if (!(await api.hasSession())) return live && setState({ status: "signedOut", ended: false });
        const user = await api.me();
        const [available, enabled] = await Promise.all([biometrics.isAvailable(), biometrics.isEnabled()]);
        if (!live) return;
        setBiometric({ available, enabled: available && enabled });
        setState(available && enabled ? { status: "locked", user } : { status: "signedIn", user });
      } catch (error) {
        if (!live) return;
        if (isApiError(error) && error.kind === "unauthorized") setState({ status: "signedOut", ended: true });
        else
          setState({
            status: "unavailable",
            // Only the client's own sentences are shown; a raw error from the phone's runtime never reaches the screen.
            message: isApiError(error) ? error.message : "Something went wrong while starting. Try again.",
          });
      }
    })();
    return () => {
      live = false;
    };
  }, [api, attempt, biometrics]);

  const signedInUser = state.status === "signedIn" ? state.user : null;

  const refreshUser = useCallback(async () => {
    try {
      const user = await api.me();
      setState((current) => (current.status === "signedIn" ? { status: "signedIn", user } : current));
    } catch {
      // a failed refresh changes nothing: the screen keeps what it had
    }
  }, [api]);

  // Coming back to the app: lock after a long absence; and an unconfirmed address is checked again (it may have been
  // confirmed in the browser from the e-mail).
  const wentToBackgroundAt = useRef<number | null>(null);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (status) => {
      if (status === "background") {
        wentToBackgroundAt.current = Date.now();
        return;
      }
      if (status !== "active") return;
      const away = wentToBackgroundAt.current === null ? 0 : Date.now() - wentToBackgroundAt.current;
      wentToBackgroundAt.current = null;
      if (signedInUser && biometric.enabled && away >= lockAfterMs) setState({ status: "locked", user: signedInUser });
      else if (signedInUser && !signedInUser.is_email_verified) void refreshUser();
    });
    return () => subscription.remove();
  }, [signedInUser, biometric.enabled, lockAfterMs, refreshUser]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const user = await api.signIn(email.trim(), password);
      queryClient.clear();
      setState({ status: "signedIn", user });
    },
    [api, queryClient],
  );

  const adopt = useCallback(
    async (body: Parameters<ApiClient["adoptTokens"]>[0]) => {
      const user = await api.adoptTokens(body);
      queryClient.clear();
      setState({ status: "signedIn", user });
    },
    [api, queryClient],
  );

  const signOut = useCallback(async () => {
    await api.signOut();
    await biometrics.setEnabled(false).catch(() => {}); // the next person to sign in on this phone is not locked out by it
    setBiometric((current) => ({ ...current, enabled: false }));
    queryClient.clear();
    await clearOfflineCache();
    setState({ status: "signedOut", ended: false });
  }, [api, biometrics, queryClient]);

  const retry = useCallback(() => {
    setState({ status: "loading" });
    setAttempt((n) => n + 1);
  }, []);

  const unlock = useCallback(async () => {
    if (state.status !== "locked") return false;
    const ok = await biometrics.authenticate("Unlock Nora MedLink");
    if (ok) setState({ status: "signedIn", user: state.user });
    return ok;
  }, [biometrics, state]);

  const setBiometricEnabled = useCallback(
    async (on: boolean) => {
      if (on) {
        if (!(await biometrics.isAvailable()) || !(await biometrics.authenticate("Turn on unlock for Nora MedLink")))
          return false;
        await biometrics.setEnabled(true);
        setBiometric((current) => ({ ...current, enabled: true }));
        return true;
      }
      await biometrics.setEnabled(false);
      setBiometric((current) => ({ ...current, enabled: false }));
      return false;
    },
    [biometrics],
  );

  // Whether the phone offers biometric unlock, so the Account screen can show the switch.
  useEffect(() => {
    let live = true;
    biometrics.isAvailable().then((available) => live && setBiometric((current) => ({ ...current, available })));
    return () => {
      live = false;
    };
  }, [biometrics]);

  const value = useMemo(
    () => ({ state, api, signIn, adopt, signOut, retry, refreshUser, biometric, setBiometricEnabled, unlock }),
    [state, api, signIn, adopt, signOut, retry, refreshUser, biometric, setBiometricEnabled, unlock],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
