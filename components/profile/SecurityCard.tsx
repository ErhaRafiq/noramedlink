"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { TextField } from "@/components/ui/field";
import { useAccountSecurity } from "@/hooks/profile/use-account-security";
import { signOut } from "@/lib/auth";
import { Notice, type NoticeState } from "./Notice";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Change the password and the sign-in email. Both ask for the current password again. */
export function SecurityCard({ email }: { email: string }) {
  const { busy, changePassword, changeEmail } = useAccountSecurity();
  return (
    <Card aria-labelledby="security-title">
      <CardHeader
        title={<span id="security-title">Sign-in and security</span>}
        description="Change your password or the email you sign in with. We ask for your current password first."
      />
      <div className="grid gap-8 lg:grid-cols-2">
        <PasswordForm saving={busy === "password"} onSave={changePassword} />
        <EmailForm current={email} saving={busy === "email"} onSave={changeEmail} />
      </div>
    </Card>
  );
}

function PasswordForm({ saving, onSave }: { saving: boolean; onSave: ReturnType<typeof useAccountSecurity>["changePassword"] }) {
  const router = useRouter();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ current?: string; next?: string; confirm?: string }>({});
  const [notice, setNotice] = useState<NoticeState>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found: typeof errors = {};
    if (!current) found.current = "Enter your current password.";
    if (next.length < 8) found.next = "Use at least 8 characters.";
    else if (next === current) found.next = "Choose a password that is different from your current one.";
    if (confirm !== next) found.confirm = "Passwords do not match.";
    setErrors(found);
    if (Object.keys(found).length) return;
    const result = await onSave({ current_password: current, new_password: next, confirm_password: confirm });
    if (!result.ok) {
      setNotice({ tone: "error", text: result.message });
      return;
    }
    // Every session ended on the server: forget this one too, then sign in with the new password.
    await signOut();
    router.replace("/login?notice=password-changed");
  }

  return (
    <form className="space-y-4" onSubmit={submit} noValidate aria-label="Change password">
      <h3 className="text-sm font-semibold text-ink">Change password</h3>
      <TextField label="Current password" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} error={errors.current} />
      <TextField label="New password" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} error={errors.next} hint="At least 8 characters. You will be signed out everywhere and sign in again." />
      <TextField label="Confirm new password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} error={errors.confirm} />
      <Notice state={notice} />
      <div className="flex justify-end">
        <Button type="submit" variant="secondary" loading={saving}>
          {saving ? "Changing..." : "Change password"}
        </Button>
      </div>
    </form>
  );
}

function EmailForm({ current, saving, onSave }: { current: string; saving: boolean; onSave: ReturnType<typeof useAccountSecurity>["changeEmail"] }) {
  const [password, setPassword] = useState("");
  const [address, setAddress] = useState("");
  const [errors, setErrors] = useState<{ password?: string; address?: string }>({});
  const [notice, setNotice] = useState<NoticeState>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found: typeof errors = {};
    if (!password) found.password = "Enter your current password.";
    if (!EMAIL_PATTERN.test(address.trim())) found.address = "Enter a valid email address.";
    else if (address.trim().toLowerCase() === current.toLowerCase()) found.address = "That is already your sign-in email.";
    setErrors(found);
    if (Object.keys(found).length) return;
    const result = await onSave({ current_password: password, new_email: address.trim() });
    setNotice({ tone: result.ok ? "success" : "error", text: result.message });
    if (result.ok) {
      setPassword("");
      setAddress("");
    }
  }

  return (
    <form className="space-y-4" onSubmit={submit} noValidate aria-label="Change sign-in email">
      <h3 className="text-sm font-semibold text-ink">Change sign-in email</h3>
      <TextField label="Current email" value={current} readOnly />
      <TextField label="New email" type="email" autoComplete="email" value={address} onChange={(e) => setAddress(e.target.value)} error={errors.address} hint="We send a link to the new address. Your current email keeps working until you use it." />
      <TextField label="Current password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password} />
      <Notice state={notice} />
      <div className="flex justify-end">
        <Button type="submit" variant="secondary" loading={saving}>
          {saving ? "Sending..." : "Send confirmation link"}
        </Button>
      </div>
    </form>
  );
}
