"use client";

import { useCallback, useEffect, useState } from "react";
import { BellRing, Check } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { api } from "@/lib/api";
import { clinicDateTime } from "@/lib/datetime";
import type { AdminAlert } from "@/lib/types";

/** Open alerts for the administrator: they stay here until acknowledged (SRS FR-14.4). Shown only when there is one. */
export function AdminAlerts() {
  const [alerts, setAlerts] = useState<AdminAlert[]>([]);
  const [acknowledging, setAcknowledging] = useState<number | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setAlerts(await api.adminAlerts());
    } catch {
      /* a side view: the dashboard works without it */
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function acknowledge(id: number) {
    setAcknowledging(id);
    setError("");
    try {
      await api.acknowledgeAdminAlert(id);
      setAlerts((current) => current.filter((a) => a.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "The alert could not be acknowledged.");
    } finally {
      setAcknowledging(null);
    }
  }

  if (alerts.length === 0) return null;

  return (
    <Card id="alerts" aria-label="Alerts">
      <CardHeader
        title={`${alerts.length} ${alerts.length === 1 ? "alert needs" : "alerts need"} your attention`}
        description="They stay here until you acknowledge them."
      />
      {error ? <p role="alert" className="mb-3 text-sm text-rose-700">{error}</p> : null}
      <ul className="divide-y divide-line">
        {alerts.map((alert) => (
          <li key={alert.id} className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex min-w-0 gap-3">
              <BellRing className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-700" strokeWidth={1.5} aria-hidden />
              <div className="min-w-0">
                <p className="text-sm font-medium text-ink">{alert.title}</p>
                <p className="mt-0.5 break-words text-sm text-ink-muted">{alert.body}</p>
                <p className="mt-1 font-mono text-xs text-ink-muted">{clinicDateTime(alert.created_at)} PKT</p>
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              loading={acknowledging === alert.id}
              disabled={acknowledging !== null}
              onClick={() => void acknowledge(alert.id)}
              icon={<Check className="h-4 w-4" />}
            >
              Acknowledge
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
