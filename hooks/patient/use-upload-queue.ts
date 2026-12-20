"use client";

import { useCallback, useState } from "react";

import { api } from "@/lib/api";
import { MAX_UPLOAD_BYTES, shrinkLargeImage } from "@/lib/image";
import type { MedicalDocument } from "@/lib/types";
import type { Notify } from "@/hooks/use-toast";

/** The server stores the file, reads it and summarises it in one request, so there is one busy state. */
export type UploadStep = "idle" | "uploading" | "done" | "error";
export type FileQueueItem = {
  id: string;
  file: File;
  step: UploadStep;
  error?: string;
  report?: MedicalDocument;
};
export type UploadOptions = { title: string; category: string; kind: "auto" | "document" | "xray" };

function newId() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

/** Queue of report files to upload one after another, with per-file progress and errors. */
export function useUploadQueue({
  signedIn,
  notify,
  onUploaded,
}: {
  signedIn: boolean;
  notify: Notify;
  onUploaded: (report: MedicalDocument) => void;
}) {
  const [queue, setQueue] = useState<FileQueueItem[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const add = useCallback(
    (files: File[]) => {
      const valid: FileQueueItem[] = [];
      let skipped = 0;
      for (const file of files) {
        // Images over the limit may still fit once shrunk; anything else is skipped now.
        if (file.size > MAX_UPLOAD_BYTES && !file.type.startsWith("image/")) {
          skipped++;
          continue;
        }
        valid.push({ id: newId(), file, step: "idle" });
      }
      if (skipped > 0) notify("error", `${skipped} file(s) exceeded the 25 MB limit and were skipped.`);
      if (valid.length > 0) setQueue((prev) => [...prev, ...valid]);
    },
    [notify],
  );

  const remove = useCallback((id: string) => setQueue((prev) => prev.filter((item) => item.id !== id)), []);
  const clear = useCallback(() => setQueue([]), []);

  const uploadOne = useCallback(
    async (item: FileQueueItem, options: UploadOptions) => {
      const update = (patch: Partial<FileQueueItem>) =>
        setQueue((prev) => prev.map((i) => (i.id === item.id ? { ...i, ...patch } : i)));

      update({ step: "uploading" });
      try {
        const file = await shrinkLargeImage(item.file);
        if (file !== item.file) update({ file });
        if (file.size > MAX_UPLOAD_BYTES) throw new Error("File is larger than 25 MB.");
        const formData = new FormData();
        formData.append("file", file);
        formData.append("title", options.title.trim());
        // "auto" lets the backend detect the department from the text ("general" would pin it).
        formData.append("category", options.category === "all" ? "auto" : options.category);
        formData.append("kind", options.kind);
        const report = await api.uploadReport(formData);
        onUploaded(report);
        update({ step: "done", report });
        const reading = report.structured_data_json?.image_reading;
        if (report.ocr_status === "IMAGE" || (report.ocr_status === "FAILED" && reading)) {
          notify(
            "info",
            reading?.status === "unavailable"
              ? `${report.title} was saved. AI image reading is not switched on on this server.`
              : `${report.title} was saved. AI is looking at the picture; open the report in a few minutes.`,
          );
        } else if (report.ocr_status === "FAILED") {
          notify("info", `${report.title} was saved, but its text could not be read. Open the report to type it in.`);
        } else {
          notify("success", `${report.title} uploaded and its text was read.`);
        }
      } catch (err) {
        update({ step: "error", error: err instanceof Error ? err.message : "Upload failed" });
      }
    },
    [notify, onUploaded],
  );

  /** Uploads every idle file in order. Returns true when something was uploaded. */
  const uploadAll = useCallback(
    async (options: UploadOptions) => {
      if (!signedIn) {
        notify("error", "Please sign in again before uploading.");
        return false;
      }
      const idle = queue.filter((item) => item.step === "idle");
      if (idle.length === 0 || isUploading) return false;
      setIsUploading(true);
      try {
        for (const item of idle) {
          await uploadOne(item, options);
        }
      } finally {
        setIsUploading(false);
      }
      return true;
    },
    [isUploading, notify, queue, signedIn, uploadOne],
  );

  return { queue, isUploading, add, remove, clear, uploadAll };
}
