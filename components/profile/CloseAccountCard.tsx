"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { TextField } from "@/components/ui/field";
import { useAccountSecurity } from "@/hooks/profile/use-account-security";
import { signOut } from "@/lib/auth";

type Kind = "deactivate" | "delete";

/** Deactivate (comes back when the person signs in within 30 days) or delete (the identity and the data go). */
export function CloseAccountCard() {
  const router = useRouter();
  const { busy, deactivate, remove } = useAccountSecurity();
  const [open, setOpen] = useState<Kind | null>(null);
  const [password, setPassword] = useState("");
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");

  function close() {
    setOpen(null);
    setPassword("");
    setTyped("");
    setError("");
  }

  async function confirm() {
    if (!open) return;
    const result = open === "deactivate" ? await deactivate(password) : await remove({ password, confirm: typed });
    if (!result.ok) {
      setError(result.message);
      return;
    }
    await signOut();
    router.replace(`/login?notice=${open === "deactivate" ? "deactivated" : "deleted"}`);
  }

  const deleting = open === "delete";
  return (
    <Card aria-labelledby="close-title">
      <CardHeader
        title={<span id="close-title">Deactivate or delete your account</span>}
        description="You can leave at any time. Appointments and visits that are still open must be cancelled or finished first."
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-control border border-line p-4">
          <h3 className="text-sm font-semibold text-ink">Deactivate</h3>
          <p className="mt-1 text-xs leading-5 text-ink-muted">
            Switches your account off and signs you out. Nothing is deleted. Sign in again within 30 days and it comes back as it was.
          </p>
          <Button className="mt-3" variant="secondary" size="sm" onClick={() => setOpen("deactivate")}>
            Deactivate account
          </Button>
        </div>
        <div className="rounded-control border border-rose-200 p-4">
          <h3 className="text-sm font-semibold text-ink">Delete</h3>
          <p className="mt-1 text-xs leading-5 text-ink-muted">
            Removes your name, email, phone, profile, reports, vitals, medicines and uploaded files for good. This cannot be undone.
          </p>
          <Button className="mt-3" variant="danger" size="sm" onClick={() => setOpen("delete")}>
            Delete account
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={open !== null}
        title={deleting ? "Delete your account?" : "Deactivate your account?"}
        tone={deleting ? "danger" : "primary"}
        confirmLabel={deleting ? "Delete my account" : "Deactivate my account"}
        pendingLabel={deleting ? "Deleting..." : "Deactivating..."}
        pending={busy === "deactivate" || busy === "delete"}
        confirmDisabled={!password || (deleting && typed.trim().toUpperCase() !== "DELETE")}
        onConfirm={confirm}
        onCancel={close}
        description={
          <div className="space-y-4">
            <p>
              {deleting
                ? "Your name, contact details, profile and everything you stored here are removed for good. Appointment and payment records stay without your name."
                : "You will be signed out. Sign in again within 30 days to bring your account back."}
            </p>
            <TextField label="Your password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            {deleting ? <TextField label="Type DELETE to confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" /> : null}
            {error ? <Alert tone="error">{error}</Alert> : null}
          </div>
        }
      />
    </Card>
  );
}
