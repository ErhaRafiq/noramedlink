"use client";

import { BellPlus } from "lucide-react";
import { useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { api, ApiError } from "@/lib/api";
import type { DiagnosisMedicine } from "@/lib/types";

type Item = DiagnosisMedicine["items"][number];

function tomorrowAt8() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(8, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Nothing is added to the patient's reminders until they tick the medicines, pick a time and confirm here. */
export function AddToReminders({ medicines }: { medicines: Item[] }) {
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<number[]>([]);
  const [time, setTime] = useState(tomorrowAt8);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  async function confirm() {
    setBusy(true);
    setMessage(null);
    try {
      const today = new Date().toISOString().slice(0, 10);
      for (const index of chosen) {
        const item = medicines[index];
        const schedule = await api.createMedicineSchedule({
          medicineName: item.medicine,
          dosage: item.how_to_take,
          instructions: item.instructions,
          startDate: today,
        });
        await api.createReminder({ medicationId: schedule.id, reminderTime: time, frequency: "Once daily" });
      }
      setMessage({ tone: "success", text: `Added ${chosen.length} medicine${chosen.length === 1 ? "" : "s"} to your reminders.` });
      setOpen(false);
      setChosen([]);
    } catch (caught) {
      setMessage({ tone: "error", text: caught instanceof ApiError ? caught.message : "We could not add the reminders. Try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3">
      <Button size="sm" variant="secondary" icon={<BellPlus className="h-4 w-4" aria-hidden />} onClick={() => setOpen(true)}>
        Add to my reminders
      </Button>
      {message && !open ? <Alert tone={message.tone} className="mt-3">{message.text}</Alert> : null}
      <Modal
        open={open}
        title="Add to my reminders"
        description="Choose the medicines you want reminders for. Nothing is added until you confirm."
        onClose={() => setOpen(false)}
        busy={busy}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button loading={busy} disabled={chosen.length === 0} onClick={() => void confirm()}>
              {busy ? "Adding..." : "Confirm and add"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {message?.tone === "error" ? <Alert tone="error">{message.text}</Alert> : null}
          {medicines.map((item, index) => (
            <label key={`${item.medicine}-${index}`} className="flex min-h-[44px] items-start gap-3 rounded-control border border-line p-3 text-sm">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4"
                checked={chosen.includes(index)}
                onChange={(e) => setChosen((all) => (e.target.checked ? [...all, index] : all.filter((i) => i !== index)))}
              />
              <span className="min-w-0 break-words">
                <strong>{item.medicine}</strong>
                <span className="block text-ink-muted">{item.how_to_take}</span>
              </span>
            </label>
          ))}
          <TextField label="First reminder" type="datetime-local" value={time} onChange={(e) => setTime(e.target.value)} hint="It repeats once a day. You can change it under Reminders." />
        </div>
      </Modal>
    </div>
  );
}
