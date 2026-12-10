"use client";

import { useCallback, useState } from "react";

import { api } from "@/lib/api";

type Busy = "password" | "email" | "deactivate" | "delete" | null;
export type ActionResult = { ok: true; message: string } | { ok: false; message: string };

/** Password, sign-in email, deactivate and delete for the signed-in person. Each action reports its own result. */
export function useAccountSecurity() {
  const [busy, setBusy] = useState<Busy>(null);

  const run = useCallback(async (kind: Exclude<Busy, null>, request: () => Promise<{ message: string }>): Promise<ActionResult> => {
    setBusy(kind);
    try {
      const answer = await request();
      return { ok: true, message: answer.message };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : "That did not work. Please try again." };
    } finally {
      setBusy(null);
    }
  }, []);

  return {
    busy,
    changePassword: (values: { current_password: string; new_password: string; confirm_password: string }) =>
      run("password", () => api.changePassword(values)),
    changeEmail: (values: { current_password: string; new_email: string }) => run("email", () => api.changeEmail(values)),
    deactivate: (password: string) => run("deactivate", () => api.deactivateAccount(password)),
    remove: (values: { password: string; confirm: string }) => run("delete", () => api.deleteAccount(values)),
  };
}
