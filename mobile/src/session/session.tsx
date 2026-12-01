import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { envResult } from "@/config/env";
import { ApiClient } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import { secureTokenStore } from "@/lib/api/secure-token-store";
import type { TokenStore } from "@/lib/api/token-store";
import type { User } from "@/lib/types";

export type SessionState =
  | { status: "loading" } // reading the stored session
  | { status: "signedOut" }
  | { status: "signedIn"; user: User }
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

type Props = { children: ReactNode; baseUrl?: string; tokens?: TokenStore; fetchImpl?: typeof fetch };

/**
 * Owns the API client and the signed-in state.
 *
 * Start-up: no stored tokens means signed out. Stored tokens are checked with GET /auth/me (the client refreshes an
 * expired access token by itself). If the server refuses, the user is signed out; if it simply cannot be reached the
 * state is "unavailable" with a retry, and the tokens are kept, so bad Wi-Fi never signs anyone out.
 */
export function SessionProvider({ children, baseUrl, tokens = secureTokenStore, fetchImpl }: Props) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<SessionState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  const address = baseUrl ?? (envResult.ok ? envResult.env.apiUrl : "http://invalid.local");
  const [api] = useState(() => new ApiClient({ baseUrl: address, tokens, fetchImpl }));

  // The client tells us when the server ends the session (the refresh token was refused).
  useEffect(
    () =>
      api.listenForSignOut(() => {
        queryClient.clear(); // nothing from the last person stays in memory
        setState({ status: "signedOut" });
      }),
    [api, queryClient],
  );

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        if (!(await api.hasSession())) return live && setState({ status: "signedOut" });
        const user = await api.me();
        if (live) setState({ status: "signedIn", user });
      } catch (error) {
        if (!live) return;
        if (isApiError(error) && error.kind === "unauthorized") setState({ status: "signedOut" });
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
  }, [api, attempt]);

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
    queryClient.clear();
    setState({ status: "signedOut" });
  }, [api, queryClient]);

  const retry = useCallback(() => {
    setState({ status: "loading" });
    setAttempt((n) => n + 1);
  }, []);

  const value = useMemo(
    () => ({ state, api, signIn, adopt, signOut, retry }),
    [state, api, signIn, adopt, signOut, retry],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
