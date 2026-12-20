"use client";

import { Plus_Jakarta_Sans } from "next/font/google";
import Link from "next/link";
import { useEffect, useState, type CSSProperties } from "react";

import { CelebrateProvider, useCelebrate } from "@/components/streaks/Celebrate";
import { DoctorChar, Face, faceFor } from "@/components/streaks/characters";
import { BadgesRow, Leaderboard, ScoreCard, StreakChip, WeekStrip } from "@/components/streaks/parts";
import { Alert } from "@/components/ui/alert";
import { SkeletonCard } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/spinner";
import { useDoctorStreaks } from "@/hooks/streaks/use-streaks";
import { api, ApiError } from "@/lib/api";
import { sounds } from "@/lib/streak-sound";
import type { DoctorStreaksReady, QueueItem } from "@/lib/types";
import "@/styles/streaks.css";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], weight: ["500", "600", "700", "800"], variable: "--font-jakarta", display: "swap" });
const num = (n: number) => n.toLocaleString("en-US");

/** /dashboard/doctor/clinic: today's queue with a score and a clinic-day streak. The doctor's real work is unchanged. */
export function DoctorClinicView() {
  return (
    <CelebrateProvider side="doctor">
      <Content />
    </CelebrateProvider>
  );
}

function Content() {
  const { data, error, loading, reload } = useDoctorStreaks();
  return (
    <div className={`sk ${jakarta.variable} mx-auto max-w-2xl space-y-4`} data-side="doctor">
      {error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : loading || !data ? (
        <div className="space-y-4" role="status" aria-label="Loading today's clinic">
          <SkeletonCard lines={3} />
          <SkeletonCard lines={4} />
        </div>
      ) : !data.available ? (
        <p className="sk-card">Clinic scores are not available for this account.</p>
      ) : (
        <Board data={data} reload={reload} />
      )}
    </div>
  );
}

function Ring({ seen, total }: { seen: number; total: number }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const pct = total === 0 ? 0 : seen / total;
  return (
    <svg viewBox="0 0 84 84" width={84} height={84} role="img" aria-label={`${seen} of ${total} patients seen`}>
      <circle cx="42" cy="42" r={r} fill="none" stroke="var(--sk-tint)" strokeWidth="9" />
      <circle cx="42" cy="42" r={r} fill="none" stroke="var(--sk-ac)" strokeWidth="9" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct)} transform="rotate(-90 42 42)" style={{ transition: "stroke-dashoffset .9s ease" }} />
      <text x="42" y="48" textAnchor="middle" fontSize="18" fontWeight="800" fill="var(--sk-ink)">{seen}/{total}</text>
    </svg>
  );
}

function Timer({ since }: { since: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000));
  return <span aria-label={`Visit time ${Math.floor(s / 60)} minutes ${s % 60} seconds`}>{String(Math.floor(s / 60)).padStart(2, "0")}:{String(s % 60).padStart(2, "0")}</span>;
}

function Board({ data, reload }: { data: DoctorStreaksReady; reload: () => void }) {
  const celebrate = useCelebrate();
  const [busy, setBusy] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function act(item: QueueItem, kind: "start" | "complete") {
    setBusy(item.id);
    setProblem(null);
    try {
      const award = kind === "start" ? await api.startVisit(item.id) : await api.completeVisit(item.id);
      celebrate({
        award,
        side: "doctor",
        message: kind === "start" ? (award.on_time ? `On time with ${item.patient_first_name}` : `Visit started with ${item.patient_first_name}`) : `Visit complete with ${item.patient_first_name}`,
        levelName: data.level_names?.[award.level.level - 1],
      });
      reload();
    } catch (caught) {
      setProblem(caught instanceof ApiError ? caught.message : "That did not work. Try again.");
    } finally {
      setBusy(null);
    }
  }

  const inProgress = data.queue.some((q) => q.state === "in_progress");
  return (
    <>
      <header className="sk-rise flex items-center justify-between">
        <h1 className="text-[22px] font-extrabold tracking-tight">Today&apos;s clinic</h1>
        <StreakChip value={data.clinic_streak.current} unit={data.clinic_streak.current === 1 ? "day" : "days"} label={`Clinic streak ${data.clinic_streak.current} days`} />
      </header>
      <ScoreCard
        index={1}
        title="Doctor score"
        score={data.score}
        level={data.level}
        levelLabel={`Level ${data.level.level} · ${data.level.name}`}
        nextLabel={data.next_level_name}
        ariaLabel={`Doctor score ${num(data.score)}, level ${data.level.level}, ${data.level.name}`}
      />
      <section className="sk-card sk-rise flex items-center gap-4" style={{ "--i": 2 } as CSSProperties} aria-label="Day progress">
        <Ring seen={data.day.seen} total={data.day.total} />
        <div className="min-w-0 flex-1">
          <p className="text-lg font-extrabold">{data.day.to_go === 0 && data.day.total > 0 ? "Day complete" : `${data.day.to_go} ${data.day.to_go === 1 ? "patient" : "patients"} to go`}</p>
          <p className="text-sm text-[var(--sk-mute)]">Finish all to keep your {data.clinic_streak.current}-day streak.</p>
        </div>
        <DoctorChar size={80} />
      </section>
      <WeekStrip days={data.week} title="Clinic days this week" index={3} />
      {problem ? <Alert tone="error">{problem}</Alert> : null}

      <section aria-label="Patient queue" className="space-y-3">
        {data.queue.length === 0 ? (
          <p className="sk-card text-sm text-[var(--sk-mute)]">No patients are booked for today.</p>
        ) : (
          data.queue.map((q, i) => (
            <article key={q.id} className="sk-card sk-queue sk-rise" data-state={q.state} style={{ "--i": i + 4 } as CSSProperties}>
              <div className="flex items-center gap-3">
                <Face size={44} {...faceFor(q.patient_id)} />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-[var(--sk-mute)]">{new Date(q.date).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</p>
                  <p className="truncate font-extrabold">
                    {q.patient_first_name}
                    {q.state === "done" ? <span className="ml-2 text-sm text-[var(--sk-ok)]">· Seen</span> : null}
                    {q.state === "no_show" ? <span className="ml-2 text-sm text-[var(--sk-mute)]">· Did not come</span> : null}
                  </p>
                  {q.reason ? <p className="truncate text-sm text-[var(--sk-mute)]">{q.reason}</p> : null}
                </div>
                {q.state === "in_progress" && q.started_at ? (
                  <p className="flex items-center gap-1.5 text-sm font-extrabold"><span className="sk-dot" aria-hidden /> <Timer since={q.started_at} /></p>
                ) : null}
              </div>
              {q.state === "waiting" ? (
                <button type="button" className="sk-btn mt-3" data-live={q.can_start} disabled={!q.can_start || busy !== null} onClick={() => { sounds.blip(); void act(q, "start"); }}>
                  {busy === q.id ? "Starting..." : inProgress ? "Finish the visit in progress first" : `Start visit${q.start_points ? ` · +${q.start_points}` : ""}`}
                </button>
              ) : null}
              {q.state === "in_progress" ? (
                <>
                  <div className="mt-3 flex flex-wrap gap-2" aria-label="Open the patient's record">
                    <Link className="sk-pill inline-flex items-center" href={`/dashboard/doctor/patients/${q.patient_id}/diagnoses`}>Diagnosis</Link>
                    <Link className="sk-pill inline-flex items-center" href={`/dashboard/doctor/patients/${q.patient_id}/tests`}>Tests suggested</Link>
                    <Link className="sk-pill inline-flex items-center" href={`/dashboard/doctor/patients/${q.patient_id}/medicines`}>Prescription</Link>
                  </div>
                  <button type="button" className="sk-btn sk-ok mt-3" disabled={busy !== null} onClick={() => void act(q, "complete")}>
                    {busy === q.id ? "Completing..." : "Complete · +40"}
                  </button>
                </>
              ) : null}
            </article>
          ))
        )}
      </section>

      <BadgesRow badges={data.badges} index={data.queue.length + 5} />
      <LeaderboardCard data={data} reload={reload} index={data.queue.length + 6} />
      <p className="text-center text-xs text-[var(--sk-mute)]">Points reward being on time and finishing the day. They never depend on what you diagnose, order or prescribe.</p>
    </>
  );
}

function LeaderboardCard({ data, reload, index }: { data: DoctorStreaksReady; reload: () => void; index: number }) {
  const [busy, setBusy] = useState(false);
  async function join(show: boolean) {
    setBusy(true);
    try {
      await api.setLeaderboard(show);
      reload();
    } finally {
      setBusy(false);
    }
  }
  if (!data.leaderboard.opted_in) {
    return (
      <section className="sk-card sk-rise" style={{ "--i": index } as CSSProperties}>
        <h2 className="text-sm font-extrabold">Top doctors this week</h2>
        <p className="mb-3 text-sm text-[var(--sk-mute)]">Join to see how you compare. Others see only your title, first name, streak and points.</p>
        <button type="button" className="sk-btn" disabled={busy} onClick={() => void join(true)}>{busy ? "Joining..." : "Join the leaderboard"}</button>
      </section>
    );
  }
  return (
    <>
      <Leaderboard rows={data.leaderboard.rows} title="Top doctors this week" index={index} />
      <p className="text-center"><button type="button" className="sk-pill" disabled={busy} onClick={() => void join(false)}>Leave the leaderboard</button></p>
    </>
  );
}
