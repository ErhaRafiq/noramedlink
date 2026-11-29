"use client";

import { useEffect, useState } from "react";

import { BarList } from "@/components/charts/BarList";
import { TrendChart } from "@/components/charts/TrendChart";
import { Card, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import type { AdminCharts as Charts } from "@/lib/types";

const STATUS_LABEL: Record<string, string> = { approved: "Approved", verified: "Approved", pending: "Waiting for review", rejected: "Rejected" };

function shortDate(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/** The platform at a glance: one main trend, a ranked list of where the doctors are, and a small status table. */
export function AdminCharts() {
  const [charts, setCharts] = useState<Charts | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    api.adminCharts(30).then((data) => live && setCharts(data), () => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);

  if (failed) return null; // a side view: the rest of the dashboard works without it
  if (!charts) {
    return (
      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]" role="status" aria-label="Loading charts">
        <Skeleton className="h-[380px]" />
        <Skeleton className="h-[380px]" />
      </div>
    );
  }

  const rows = charts.series.map((d) => ({ label: shortDate(d.date), appointments: d.appointments, signups: d.signups }));
  const total = charts.series.reduce((sum, d) => sum + d.appointments, 0);
  const statusRows = Object.entries(charts.doctorsByStatus)
    .map(([status, count]) => ({ status: STATUS_LABEL[status] ?? status, count }))
    .sort((a, b) => b.count - a.count);

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[1.6fr_1fr]">
      <Card id="trends">
        <CardHeader
          title="Appointments and sign-ups"
          description={`Last ${charts.days} days, ${total.toLocaleString("en-US")} appointments`}
        />
        <TrendChart
          rows={rows}
          series={[
            { key: "appointments", label: "Appointments", lead: true },
            { key: "signups", label: "New accounts" },
          ]}
          height={320}
          description={`Appointments and new accounts per day for the last ${charts.days} days`}
        />
      </Card>

      <div className="space-y-6">
        <Card id="doctor-cities">
          <CardHeader title="Approved doctors by city" description="Where patients can book" />
          <BarList rows={charts.doctorsByCity.map((c) => ({ label: c.city, value: c.count }))} />
        </Card>

        <Card id="doctor-status">
          <CardHeader title="Doctor verification" description={`${charts.pmdcVerified.toLocaleString("en-US")} confirmed on the PMDC register`} />
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-line text-ink-muted">
                <th scope="col" className="py-2 pr-4 font-normal">Status</th>
                <th scope="col" className="py-2 text-right font-normal">Doctors</th>
              </tr>
            </thead>
            <tbody>
              {statusRows.map((row) => (
                <tr key={row.status} className="border-b border-line last:border-0">
                  <td className="h-9 pr-4 text-ink">{row.status}</td>
                  <td className="h-9 text-right font-mono tabular-nums text-ink">{row.count.toLocaleString("en-US")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    </div>
  );
}
