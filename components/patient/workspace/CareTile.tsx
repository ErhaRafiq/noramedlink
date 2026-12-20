"use client";

import { ClipboardCheck, Stethoscope } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { api } from "@/lib/api";
import type { CareSummary } from "@/lib/types";
import { DashCard } from "./ui";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Two links to what the patient's doctors wrote, with a count only when there is something new or to do. */
export function CareTile() {
  const [summary, setSummary] = useState<CareSummary | null>(null);
  useEffect(() => {
    let live = true;
    api.careSummary().then((s) => live && setSummary(s)).catch(() => live && setSummary(null));
    return () => {
      live = false;
    };
  }, []);
  const items = [
    {
      href: "/dashboard/patient/diagnoses",
      icon: Stethoscope,
      title: "My diagnoses",
      line: summary && summary.new_diagnoses > 0 ? plural(summary.new_diagnoses, "new diagnosis", "new diagnoses") : "What your doctors wrote for you",
      highlight: Boolean(summary && summary.new_diagnoses > 0),
    },
    {
      href: "/dashboard/patient/tests",
      icon: ClipboardCheck,
      title: "My tests",
      line: summary && summary.tests_to_do > 0 ? plural(summary.tests_to_do, "test to do", "tests to do") : "Tests your doctors suggested",
      highlight: Boolean(summary && summary.tests_to_do > 0),
    },
  ];
  return (
    <DashCard id="my-care">
      <div className="grid gap-3 sm:grid-cols-2">
        {items.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="flex min-h-[44px] items-center gap-3 rounded-control focus-visible:outline-none focus-visible:shadow-focus"
          >
            <span className="grid h-10 w-10 flex-shrink-0 place-items-center rounded-control bg-blue-50 text-blue-600">
              <item.icon className="h-5 w-5" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block text-base font-semibold text-ink">{item.title}</span>
              <span className={item.highlight ? "block text-sm font-semibold text-brand-blue" : "block text-xs text-ink-muted"}>{item.line}</span>
            </span>
          </Link>
        ))}
      </div>
    </DashCard>
  );
}
