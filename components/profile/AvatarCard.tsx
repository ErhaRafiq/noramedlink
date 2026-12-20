"use client";

import { Camera, Trash2 } from "lucide-react";
import { useRef, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useStoredSession } from "@/hooks/use-stored-session";
import { api } from "@/lib/api";
import { getSession, updateStoredUser } from "@/lib/auth";
import type { AuthUser } from "@/lib/types";

const MAX_BYTES = 2 * 1024 * 1024;

/** Add, replace or remove the picture shown next to a person's name. */
export function AvatarCard({ name }: { name: string }) {
  const input = useRef<HTMLInputElement>(null);
  // The signed-in profile is the one source of the picture, so the sidebar and this card always agree.
  const url = useStoredSession().session?.user.avatar_url ?? null;
  const [busy, setBusy] = useState<"upload" | "remove" | null>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [confirming, setConfirming] = useState(false);

  function remember(user: AuthUser) {
    const stored = getSession();
    if (stored) updateStoredUser({ ...stored.user, avatar_url: user.avatar_url ?? null });
  }

  async function choose(file: File | undefined) {
    if (!file) return;
    setError("");
    setDone("");
    if (!file.type.startsWith("image/") && !/\.(heic|heif)$/i.test(file.name)) {
      setError("Please choose a picture (JPG, PNG, WebP or HEIC).");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError("That picture is larger than 2 MB. Please choose a smaller one.");
      return;
    }
    setBusy("upload");
    try {
      remember(await api.uploadAvatar(file));
      setDone("Your picture is saved.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "The picture could not be saved. Please try again.");
    } finally {
      setBusy(null);
      if (input.current) input.current.value = "";
    }
  }

  async function remove() {
    setBusy("remove");
    setError("");
    try {
      remember(await api.removeAvatar());
      setDone("Your picture is removed.");
      setConfirming(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The picture could not be removed. Please try again.");
      setConfirming(false);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card aria-labelledby="avatar-title">
      <CardHeader
        title={<span id="avatar-title">Profile picture</span>}
        description="Shown next to your name. Doctors' pictures are shown to patients; a patient's picture is shown only to you, administrators, and doctors you have given access."
      />
      <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
        <Avatar name={name} src={url} size="xl" />
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" icon={<Camera className="h-4 w-4" />} loading={busy === "upload"} disabled={busy !== null} onClick={() => input.current?.click()}>
              {busy === "upload" ? "Saving..." : url ? "Choose a new picture" : "Add a picture"}
            </Button>
            {url ? (
              <Button variant="ghost" size="sm" icon={<Trash2 className="h-4 w-4" />} disabled={busy !== null} onClick={() => setConfirming(true)}>
                Remove picture
              </Button>
            ) : null}
          </div>
          <p className="text-xs leading-5 text-ink-muted">JPG, PNG, WebP or HEIC, up to 2 MB. It is cropped to a square. Location data in the photo is removed.</p>
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" className="sr-only" aria-label="Choose a profile picture" onChange={(e) => void choose(e.target.files?.[0])} />
        </div>
      </div>
      <div role="status" aria-live="polite" className="mt-3">
        {error ? <Alert tone="error">{error}</Alert> : done ? <p className="text-sm text-ink-muted">{done}</p> : null}
      </div>
      <ConfirmDialog
        open={confirming}
        title="Remove your picture?"
        description="Your initials will be shown instead. You can add a picture again at any time."
        confirmLabel="Remove picture"
        pendingLabel="Removing..."
        pending={busy === "remove"}
        onConfirm={() => void remove()}
        onCancel={() => setConfirming(false)}
      />
    </Card>
  );
}
