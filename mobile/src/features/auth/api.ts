import type { ApiClient } from "@/lib/api/client";
import type { TokenResponse } from "@/lib/types";

/** The account endpoints that are called before sign-in carry no token (`auth: false`). */

export type Message = { message: string };

export function signUp(api: ApiClient, payload: Record<string, string>) {
  return api.post<TokenResponse>("/auth/signup", payload, { auth: false });
}

export function forgotPassword(api: ApiClient, email: string) {
  return api.post<Message>("/auth/forgot-password", { email: email.trim().toLowerCase() }, { auth: false });
}

export function resetPassword(
  api: ApiClient,
  body: { email: string; code: string; password: string; confirm: string },
) {
  return api.post<Message>(
    "/auth/reset-password",
    {
      email: body.email.trim().toLowerCase(),
      code: body.code.trim(),
      new_password: body.password,
      confirm_password: body.confirm,
    },
    { auth: false },
  );
}

export function verifyEmail(api: ApiClient, token: string) {
  return api.post<Message>("/auth/verify-email", { token }, { auth: false });
}

/** Needs a session: asks the server to send a new confirmation link to the signed-in account. */
export function resendVerification(api: ApiClient) {
  return api.post<Message>("/auth/resend-verification");
}
