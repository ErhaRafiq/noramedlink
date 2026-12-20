"use client";

import { Bot, Send, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useHelpChat } from "@/hooks/patient/use-help-chat";
import { cn } from "@/lib/cn";

const STARTERS = ["How do I book a doctor?", "How do I upload a lab report?", "Tips for better sleep", "Who can see my records?"];

/** A floating "Help chat" for patients: how to use the app, and general health information. It sees no health records. */
export function HelpChat() {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const { lines, sending, error, disclaimer, send, clear } = useHelpChat();
  const titleId = useId();
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);
  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: "end" });
  }, [lines, sending, open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function submit(text: string) {
    if (!text.trim()) return;
    setDraft("");
    void send(text);
  }

  return (
    <>
      {open ? (
        <section
          role="dialog"
          aria-labelledby={titleId}
          className="fixed inset-x-3 bottom-20 z-50 flex max-h-[min(640px,calc(100dvh-6rem))] flex-col overflow-hidden rounded-card border border-line bg-white shadow-card-hover sm:inset-x-auto sm:right-5 sm:w-[400px]"
        >
          <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
            <h2 id={titleId} className="flex items-center gap-2 text-base font-semibold text-ink">
              <Bot className="h-5 w-5 text-brand-blue" aria-hidden /> Help chat
            </h2>
            <div className="flex items-center gap-1">
              {lines.length ? (
                <Button variant="ghost" size="sm" icon={<Trash2 className="h-4 w-4" />} onClick={clear}>
                  Clear
                </Button>
              ) : null}
              <Button variant="ghost" size="sm" icon={<X className="h-4 w-4" />} onClick={() => setOpen(false)}>
                Close
              </Button>
            </div>
          </header>

          <div className="min-h-[160px] flex-1 space-y-3 overflow-y-auto px-4 py-3" aria-live="polite">
            {lines.length === 0 ? (
              <div className="space-y-3">
                <p className="text-sm leading-6 text-ink">
                  Hello! I can show you how to use Nora MedLink and give general health information in simple words.
                </p>
                <p className="text-xs leading-5 text-ink-muted">
                  I cannot see your health records, diagnose, or tell you what medicine or dose to take. In an emergency call 1122.
                </p>
                <ul className="flex flex-wrap gap-2" aria-label="Questions to start with">
                  {STARTERS.map((s) => (
                    <li key={s}>
                      <button type="button" onClick={() => submit(s)} className="min-h-[40px] rounded-full border border-line bg-surface-soft px-3 text-sm text-ink hover:border-line-strong">
                        {s}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              lines.map((line) => (
                <div key={line.id} className={cn("flex", line.role === "patient" ? "justify-end" : "justify-start")}>
                  <div
                    className={cn(
                      "max-w-[88%] break-words rounded-control px-3 py-2 text-sm leading-6",
                      line.role === "patient" ? "bg-brand-blue text-white" : line.emergency ? "border border-rose-200 bg-rose-50 text-rose-900" : "bg-surface-soft text-ink",
                    )}
                  >
                    <p className="whitespace-pre-wrap">{line.text}</p>
                    {line.links?.length ? (
                      <ul className="mt-2 flex flex-wrap gap-2">
                        {line.links.map((l) => (
                          <li key={l.href}>
                            <Link href={l.href} onClick={() => setOpen(false)} className="inline-flex min-h-[36px] items-center rounded-full border border-line bg-white px-3 text-xs font-medium text-brand-blue hover:border-line-strong">
                              {l.label}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                </div>
              ))
            )}
            {sending ? (
              <p role="status" className="text-sm text-ink-muted">
                Writing an answer...
              </p>
            ) : null}
            {error ? <Alert tone="error">{error}</Alert> : null}
            <div ref={endRef} />
          </div>

          <form
            className="border-t border-line p-3"
            onSubmit={(e) => {
              e.preventDefault();
              submit(draft);
            }}
          >
            <div className="flex gap-2">
              <label className="sr-only" htmlFor={`${titleId}-q`}>
                Your question
              </label>
              <input
                id={`${titleId}-q`}
                ref={inputRef}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                maxLength={1000}
                placeholder="Type your question"
                className="min-h-[44px] min-w-0 flex-1 rounded-control border border-line bg-white px-3 text-sm text-ink"
              />
              <Button type="submit" variant="primary" size="md" icon={<Send className="h-4 w-4" />} disabled={sending || !draft.trim()}>
                Send
              </Button>
            </div>
            <p className="mt-2 text-[11px] leading-4 text-ink-muted">{disclaimer || "AI-generated, advisory, verify with a clinician. This chat does not see your health records."}</p>
          </form>
        </section>
      ) : null}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="fixed bottom-4 right-4 z-50 inline-flex min-h-[48px] items-center gap-2 rounded-full bg-brand-blue px-5 text-sm font-semibold text-white shadow-card-hover hover:opacity-95 focus-visible:shadow-focus"
      >
        <Bot className="h-5 w-5" aria-hidden />
        {open ? "Hide chat" : "Help chat"}
      </button>
    </>
  );
}
