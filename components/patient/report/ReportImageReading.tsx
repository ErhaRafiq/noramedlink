"use client";

import { ImageIcon } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type { MedicalDocument } from "@/lib/types";
import { ReportCard } from "./ReportSections";

/** MedGemma's reading of a picture: an X-ray, or a photo of a report that OCR could not read well. */
export function ReportImageReading({ report, onUseText }: { report: MedicalDocument; onUseText: (text: string) => void }) {
  const reading = report.structured_data_json?.image_reading;
  if (!reading) return null;
  const xray = reading.kind === "xray";
  const title = xray ? "AI look at your picture" : "AI reading of your photo";
  const waiting = reading.status === "queued" || reading.status === "reading";

  return (
    <ReportCard icon={ImageIcon} title={title} description={xray ? "Plain-words observations, not a diagnosis" : "Used only if the text above is incomplete"}>
      {waiting ? (
        <div role="status" aria-label="AI is looking at your picture" className="flex items-center gap-3 text-sm text-ink-muted">
          <Spinner />
          <p>AI is looking at your picture. This can take a few minutes. You can leave this page and come back.</p>
        </div>
      ) : null}

      {reading.status === "ready" && reading.text ? (
        <div className="space-y-3">
          <Badge tone="info">{reading.label}</Badge>
          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-ink">{reading.text}</p>
          {!xray ? (
            <div className="space-y-2">
              <p className="text-sm text-ink-muted">Check every word and number against your original before using it.</p>
              <Button variant="secondary" onClick={() => onUseText(reading.text ?? "")}>
                Use this text in the editor
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {reading.status === "rejected" || reading.status === "failed" || reading.status === "unavailable" ? (
        <Alert tone="info">{reading.reason ?? "The picture could not be read by AI. Your picture is saved."} A doctor can still look at the original picture.</Alert>
      ) : null}

      <p className="mt-4 text-xs text-ink-muted">{reading.advisory}</p>
    </ReportCard>
  );
}
