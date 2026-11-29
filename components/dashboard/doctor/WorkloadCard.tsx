"use client";

import { BarList } from "@/components/charts/BarList";
import { CategoryBars } from "@/components/charts/CategoryBars";
import { Card, CardHeader } from "@/components/ui/card";
import type { DoctorOverview } from "@/lib/types";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const STATUS_LABEL: Record<string, string> = { BOOKED: "Booked", COMPLETED: "Completed", NO_SHOW: "Missed", CANCELLED: "Cancelled" };

/** The doctor's recent appointments as a weekday comparison (main) and a status ranking (quiet). */
export function WorkloadCard({ appointments }: { appointments: DoctorOverview["appointments"] }) {
  if (appointments.length === 0) return null;
  const perDay = DAYS.map((label) => ({ label, value: 0 }));
  const perStatus = new Map<string, number>();
  for (const a of appointments) {
    const weekday = (new Date(a.date).getDay() + 6) % 7; // Monday first
    perDay[weekday].value += 1;
    perStatus.set(a.status, (perStatus.get(a.status) ?? 0) + 1);
  }
  const statusRows = [...perStatus.entries()]
    .map(([status, value]) => ({ label: STATUS_LABEL[status] ?? status, value }))
    .sort((a, b) => b.value - a.value);

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[1.6fr_1fr]">
      <Card id="workload">
        <CardHeader title="Appointments by weekday" description={`${appointments.length} recent appointments booked with you`} />
        <CategoryBars rows={perDay} description="Number of your recent appointments on each weekday" />
      </Card>
      <Card id="appointment-status">
        <CardHeader title="Appointment outcomes" description="Where your recent appointments stand" />
        <BarList rows={statusRows} />
      </Card>
    </div>
  );
}
