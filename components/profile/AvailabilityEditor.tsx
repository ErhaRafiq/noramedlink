"use client";

import { useEffect, useState } from "react";
import { Copy } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { SelectField } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { DAYS, PRESETS, copyMonday, dayProblem, daysFromWindows, windowsFromDays, type DayState } from "@/lib/hours";
import type { Availability } from "@/lib/types";
import { DayRow } from "./hours/DayRow";
import { Notice, type NoticeState } from "./Notice";

/**
 * A doctor's weekly hours: one On/Off switch and one From-To range a day (an optional second shift for a break),
 * and ONE appointment length for the whole week. Patients book the slots cut from these ranges. Back-to-back
 * windows saved earlier are shown merged as one range, and saved that way.
 */
export function AvailabilityEditor() {
  const [loaded, setLoaded] = useState<Availability | null>(null);
  const [days, setDays] = useState<DayState[]>([]);
  const [length, setLength] = useState(10);
  const [gap, setGap] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<NoticeState>(null);

  useEffect(() => {
    let current = true;
    api
      .availability()
      .then((data) => {
        if (!current) return;
        setLoaded(data);
        setDays(daysFromWindows(data.windows));
        setLength(data.appointment_minutes);
        setGap(data.gap_minutes);
      })
      .catch((err: unknown) => current && setLoadError(err instanceof Error ? err.message : "Unable to load your hours."));
    return () => {
      current = false;
    };
  }, []);

  if (loadError) return <Alert tone="error">{loadError}</Alert>;
  if (!loaded) {
    return (
      <Card>
        <div role="status" aria-label="Loading your hours" className="space-y-3">
          <Skeleton className="h-6 w-1/3" />
          <Skeleton className="h-32 w-full" />
        </div>
      </Card>
    );
  }
  const availability = loaded;

  function edit(next: DayState[]) {
    setDays(next);
    setNotice(null);
  }

  async function save() {
    for (const [i, day] of days.entries()) {
      const message = dayProblem(DAYS[i], day, length);
      if (message) {
        setNotice({ tone: "error", text: message });
        return;
      }
    }
    setSaving(true);
    try {
      const windows = windowsFromDays(days, length);
      const saved = await api.setAvailability(windows, length, gap);
      setLoaded(saved);
      setDays(daysFromWindows(saved.windows));
      setNotice({
        tone: "success",
        text: windows.length ? "Your weekly hours were saved. Patients can book the open times now." : "Your hours were cleared. Patients cannot book you until you switch a day on.",
      });
    } catch (err) {
      setNotice({ tone: "error", text: err instanceof Error ? err.message : "The hours could not be saved." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card id="hours" className="scroll-mt-24" aria-labelledby="hours-title">
      <CardHeader
        title={<span id="hours-title">Weekly hours</span>}
        description="Switch a day on and choose when you see patients. Times are in Pakistan time (PKT). Appointments already booked stay as they are."
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <SelectField label="Appointment length" value={String(length)} onChange={(e) => (setLength(Number(e.target.value)), setNotice(null))} hint="The same for every day.">
          {availability.slot_choices.map((m) => (
            <option key={m} value={m}>
              {m} minutes
            </option>
          ))}
        </SelectField>
        <SelectField label="Gap between patients" value={String(gap)} onChange={(e) => (setGap(Number(e.target.value)), setNotice(null))} hint="Quiet time after each appointment.">
          {availability.gap_choices.map((m) => (
            <option key={m} value={m}>
              {m === 0 ? "No gap" : `${m} minutes`}
            </option>
          ))}
        </SelectField>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2" role="group" aria-label="Quick setups">
        {PRESETS.map((p) => (
          <Button key={p.id} variant="secondary" size="sm" onClick={() => edit(p.build(days))}>
            {p.label}
          </Button>
        ))}
        <Button variant="ghost" size="sm" icon={<Copy className="h-4 w-4" />} onClick={() => edit(copyMonday(days))} disabled={!days[0]?.on}>
          Copy Monday to all weekdays
        </Button>
      </div>
      {days.every((d) => !d.on) ? (
        <Alert tone="warning" className="mb-4">
          No days are switched on: patients cannot book you. Switch a day on below.
        </Alert>
      ) : null}
      <div className="space-y-2">
        {DAYS.map((name, i) => (
          <DayRow key={name} name={name} index={i} day={days[i]} length={length} gap={gap} onChange={(next) => edit(days.map((d, n) => (n === i ? next : d)))} />
        ))}
      </div>
      <div className="mt-4">
        <Notice state={notice} />
        <div className="mt-3 flex justify-end">
          <Button onClick={() => void save()} loading={saving}>
            {saving ? "Saving..." : "Save weekly hours"}
          </Button>
        </div>
      </div>
    </Card>
  );
}
