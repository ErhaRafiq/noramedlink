"use client";

import { ArrowRight, BellOff, BellRing } from "lucide-react";

import type { MedicineReminder } from "@/lib/types";
import type { NotificationPermissionState } from "@/hooks/use-browser-notifications";
import { TodayTimeline } from "../medicines/TodayTimeline";
import { DashCard } from "./ui";

export function MedicineScheduleCard({
  reminders,
  permission,
  onEnablePopups,
  onMark,
  onSeeAll,
}: {
  reminders: MedicineReminder[];
  permission: NotificationPermissionState;
  onEnablePopups: () => void;
  onMark: (reminderId: number, action: "taken" | "skip") => Promise<void> | void;
  onSeeAll: () => void;
}) {
  return (
    <section id="medications">
      <DashCard>
        <div className="flex items-center justify-between mb-1">
          <div>
            <h2 className="text-[17px] font-semibold text-ink">Today&apos;s Medicine Schedule</h2>
            <ReminderPopupStatus permission={permission} onEnable={onEnablePopups} />
          </div>
          <button type="button" onClick={onSeeAll} className="text-xs font-semibold text-blue-600 hover:text-blue-700 flex items-center gap-1 transition">
            See all <ArrowRight className="h-3 w-3" />
          </button>
        </div>
        <div className="mt-4">
          <TodayTimeline reminders={reminders} onMark={onMark} onAddReminder={onSeeAll} />
        </div>
        <button
          type="button"
          onClick={onSeeAll}
          className="mt-4 min-h-[44px] w-full py-2.5 rounded-control border border-blue-100 bg-blue-50/50 text-sm font-semibold text-blue-600 hover:bg-blue-50 transition"
        >
          View full schedule
        </button>
      </DashCard>
    </section>
  );
}

function ReminderPopupStatus({ permission, onEnable }: { permission: NotificationPermissionState; onEnable: () => void }) {
  if (permission === "unsupported") return null;
  if (permission === "granted") {
    return (
      <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-1.5">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 inline-block" />
        Browser pop-ups are on while this page is open
      </p>
    );
  }
  if (permission === "denied") {
    return (
      <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-1.5">
        <BellOff className="h-3 w-3" />
        Pop-ups are blocked in your browser settings
      </p>
    );
  }
  return (
    <button type="button" onClick={onEnable} className="text-xs font-semibold text-blue-600 hover:text-blue-700 mt-0.5 flex items-center gap-1.5 transition">
      <BellRing className="h-3 w-3" />
      Turn on browser pop-ups
    </button>
  );
}
