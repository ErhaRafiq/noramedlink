"use client";

import { useState, type FormEvent } from "react";
import { Home } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { TextField } from "@/components/ui/field";
import { SkeletonCard } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/spinner";
import { useHomeVisitSettings } from "@/hooks/home-visits/use-home-visit-settings";
import type { HomeVisitSettings as Settings, HomeVisitSettingsInput } from "@/lib/types";

/** The doctor's home-visit switch, how far they travel, and the base location requests are measured from. */
export function HomeVisitSettings() {
  const { settings, error, retry, saving, save } = useHomeVisitSettings();
  if (error && !settings) return <ErrorState message={error} onRetry={retry} />;
  if (!settings) return <SkeletonCard lines={5} />;
  return <SettingsForm settings={settings} saving={saving} onSave={save} />;
}

function SettingsForm({
  settings,
  saving,
  onSave,
}: {
  settings: Settings;
  saving: boolean;
  onSave: (input: HomeVisitSettingsInput) => Promise<string | null>;
}) {
  const [enabled, setEnabled] = useState(settings.enabled);
  const [radius, setRadius] = useState(settings.radius_km === null ? "" : String(settings.radius_km));
  const [fee, setFee] = useState(settings.home_visit_fee === null ? "" : String(settings.home_visit_fee));
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  // The base is the clinic location, saved by the Clinic location card.
  const latitude = settings.latitude;
  const longitude = settings.longitude;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const km = radius.trim() === "" ? null : Number(radius);
    if (km !== null && (!Number.isFinite(km) || km < 1 || km > 50)) {
      setMessage({ tone: "error", text: "The service radius must be between 1 and 50 km." });
      return;
    }
    const price = fee.trim() === "" ? null : Number(fee);
    if (price !== null && (!Number.isInteger(price) || price < 200 || price > 100_000)) {
      setMessage({ tone: "error", text: "The home-visit fee must be a whole amount from PKR 200 to PKR 100,000, or left empty." });
      return;
    }
    if (enabled && (km === null || latitude === null || longitude === null)) {
      setMessage({ tone: "error", text: "Set your base location and service radius before switching home visits on." });
      return;
    }
    const failed = await onSave({ enabled, radius_km: km, latitude, longitude, home_visit_fee: price });
    setMessage(failed ? { tone: "error", text: failed } : { tone: "success", text: "Home-visit settings saved." });
  }

  return (
    <Card id="home-visits" aria-labelledby="home-visit-settings-title">
      <p className="section-eyebrow">Home visits</p>
      <h2 id="home-visit-settings-title" className="mb-1 mt-1.5 flex items-center gap-2 text-lg font-semibold text-ink">
        <Home className="h-5 w-5 text-brand-blue" aria-hidden />
        Visiting patients at home
      </h2>
      <p className="mb-4 text-sm leading-6 text-ink-muted">
        When this is on, patients near your base location who need a non-emergency home visit can be offered to you. You
        choose whether to accept each one. Patients never see where your base is.
      </p>
      <form className="space-y-5" onSubmit={submit} noValidate aria-label="Home-visit settings">
        <label className="flex items-start gap-3 text-sm text-ink">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="mt-1 h-4 w-4 accent-[#C42F7A]" />
          <span className="font-medium">I take home visits</span>
        </label>
        <TextField
          label="Service radius (km)"
          inputMode="decimal"
          placeholder="10"
          hint="How far from your base you will travel: 1 to 50 km, measured as a straight line."
          value={radius}
          onChange={(e) => setRadius(e.target.value)}
          wrapperClassName="max-w-xs"
        />
        <TextField
          label="Home-visit fee (PKR)"
          type="number"
          inputMode="numeric"
          min={200}
          max={100000}
          value={fee}
          onChange={(e) => setFee(e.target.value)}
          hint="Shown to patients choosing a doctor for a home visit. Nothing is paid in the app. Empty: your consultation fee is shown."
          wrapperClassName="max-w-xs"
        />
        <div className="text-sm text-ink">
          <p className="font-medium text-slate-700">Your base location</p>
          {latitude !== null && longitude !== null ? (
            <p className="mt-1">Home-visit requests are measured from your clinic location (set in the Clinic location card above).</p>
          ) : (
            <p className="mt-1 text-ink-muted">No base location yet. Set your clinic location in the card above before switching home visits on.</p>
          )}
        </div>
        {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
        <Button type="submit" loading={saving}>
          {saving ? "Saving..." : "Save home-visit settings"}
        </Button>
      </form>
    </Card>
  );
}
