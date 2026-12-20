"use client";

import { CalendarCheck } from "lucide-react";
import { Plus_Jakarta_Sans } from "next/font/google";
import Link from "next/link";
import { useEffect, useState, type CSSProperties } from "react";

import { CelebrateProvider, useCelebrate } from "@/components/streaks/Celebrate";
import { PillBuddy } from "@/components/streaks/characters";
import { BadgesRow, ScoreCard, StreakChip, WeekStrip } from "@/components/streaks/parts";
import { PageContainer } from "@/components/layout/PageHeader";
import { SkeletonCard } from "@/components/ui/skeleton";
import { ErrorState, PageLoader } from "@/components/ui/spinner";
import { useAuthGuard } from "@/hooks/use-auth-guard";
import { useNow } from "@/hooks/use-now";
import { usePatientStreaks } from "@/hooks/streaks/use-streaks";
import { api, ApiError } from "@/lib/api";
import { sounds } from "@/lib/streak-sound";
import type { ConsultationMode, DaySlots, PatientStreaksReady } from "@/lib/types";
import "@/styles/streaks.css";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], weight: ["500", "600", "700", "800"], variable: "--font-jakarta", display: "swap" });
const LINES = ["Be on time and your streak grows!", "Mornings count double. Early birds win.", "A kept visit is a flame on your week."];
const num = (n: number) => n.toLocaleString("en-US");
/** The hour of a slot in clinic time (the server decides 'morning' in the same zone). */
const clinicHour = (iso: string) => Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Karachi" }).format(new Date(iso)));

/** /dashboard/patient/appointments: the visit streak and care score. Booking and cancelling still live on /doctors. */
export function PatientStreaksView() {
  const guard = useAuthGuard("patient");
  if (guard.status === "checking") return <PageLoader message="Checking your session..." />;
  if (guard.status === "error") return <ErrorState message={guard.message} />;
  return (
    <CelebrateProvider side="patient">
      <Content />
    </CelebrateProvider>
  );
}

function Content() {
  const { data, error, loading, reload } = usePatientStreaks();
  return (
    <PageContainer narrow calm>
      <div className={`sk ${jakarta.variable} mx-auto max-w-md space-y-4`} data-side="patient">
        {error && !data ? (
          <ErrorState message={error} onRetry={reload} />
        ) : loading || !data ? (
          <div className="space-y-4" role="status" aria-label="Loading your appointments">
            <SkeletonCard lines={3} />
            <SkeletonCard lines={4} />
          </div>
        ) : !data.available ? (
          <p className="sk-card">Visit streaks are not available for this account.</p>
        ) : (
          <Board data={data} reload={reload} />
        )}
      </div>
    </PageContainer>
  );
}

function Countdown({ seconds }: { seconds: number }) {
  const hrs = Math.max(0, Math.floor(seconds / 3600));
  const mins = Math.max(0, Math.floor((seconds % 3600) / 60));
  return (
    <>
      <div className="sk-day" aria-label={`${hrs} hours`}><b className="text-lg text-[var(--sk-ink)]">{hrs}</b>hours</div>
      <div className="sk-day" aria-label={`${mins} minutes`}><b className="text-lg text-[var(--sk-ink)]">{mins}</b>mins</div>
    </>
  );
}

function Board({ data, reload }: { data: PatientStreaksReady; reload: () => void }) {
  const celebrate = useCelebrate();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const visit = data.next_visit;
  const startedAt = useState(() => Date.now())[0];
  const now = useNow(Boolean(visit && !visit.checked_in), 30_000);
  const seconds = visit ? Math.max(0, visit.seconds_until - Math.round((now - startedAt) / 1000)) : 0;

  async function checkIn() {
    if (!visit) return;
    setBusy(true);
    setProblem(null);
    try {
      const award = await api.checkIn(visit.id);
      celebrate({ award, side: "patient", message: `Checked in with ${visit.doctor_name}` });
      reload();
    } catch (caught) {
      setProblem(caught instanceof ApiError ? caught.message : "We could not check you in. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <header className="sk-rise flex items-center justify-between">
        <h1 className="text-[22px] font-extrabold tracking-tight">Appointments</h1>
        <StreakChip value={data.streak.current} label={`Visit streak ${data.streak.current}`} />
      </header>
      <ScoreCard
        index={1}
        title="Care score"
        score={data.score}
        level={data.level}
        levelLabel={`Level ${data.level.level}`}
        nextLabel={`Level ${data.level.level + 1}`}
        ariaLabel={`Care score ${num(data.score)}, level ${data.level.level}`}
      />
      <WeekStrip days={data.week} title="This week" index={2} />

      <section className="sk-card sk-rise" style={{ "--i": 3 } as CSSProperties} aria-label="Next visit">
        <PillBuddy lines={LINES} className="absolute right-2 top-2" size={72} />
        {visit ? (
          <>
            <p className="text-xs font-bold text-[var(--sk-mute)]">Next visit</p>
            <h2 className="pr-20 text-lg font-extrabold">{visit.doctor_name}</h2>
            <p className="text-sm text-[var(--sk-mute)]">
              {new Date(visit.date).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
              {visit.reason ? ` · ${visit.reason}` : ""}
            </p>
            {!visit.checked_in ? (
              <div className="my-3 grid grid-cols-3 gap-2">
                <Countdown seconds={seconds} />
                <div className="sk-day" aria-label={`Streak ${data.streak.current + 1} if kept`}><b className="text-lg text-[#9a4a00]">🔥 {data.streak.current + 1}</b>if kept</div>
              </div>
            ) : null}
            <button
              type="button"
              className={`sk-btn ${visit.checked_in ? "" : "sk-ok"}`}
              data-live={visit.can_check_in}
              disabled={!visit.can_check_in || busy}
              onClick={() => {
                sounds.blip();
                void checkIn();
              }}
            >
              {visit.checked_in ? "Checked in, see you next time" : busy ? "Checking in..." : `Check in · +${visit.points}`}
            </button>
            {!visit.checked_in && !visit.can_check_in ? (
              <p className="mt-2 text-xs text-[var(--sk-mute)]">
                Check-in opens {new Date(visit.check_in_opens).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })} (30 minutes before) and closes 15 minutes after the time.
                {visit.morning ? " Morning visits earn double." : ""}
              </p>
            ) : null}
            {problem ? <p role="alert" className="mt-2 text-sm font-semibold text-rose-600">{problem}</p> : null}
          </>
        ) : (
          <>
            <h2 className="pr-20 text-lg font-extrabold">No visit booked</h2>
            <p className="text-sm text-[var(--sk-mute)]">Book a visit to start your streak.</p>
          </>
        )}
      </section>

      <BookCard data={data} reload={reload} />
      <BadgesRow badges={data.badges} index={5} />

      <details className="sk-card sk-rise text-sm" style={{ "--i": 6 } as CSSProperties}>
        <summary className="min-h-[44px] cursor-pointer py-3 font-extrabold">How points work</summary>
        <ul className="list-disc space-y-1 pl-5 text-[var(--sk-mute)]">
          <li>Book an appointment: +{data.how_it_works.book} (up to twice a day).</li>
          <li>Check in on time: +{data.how_it_works.check_in}; before 10:00 it counts double.</li>
          <li>Streak of {data.how_it_works.milestones.join(", ")} kept visits: +{data.how_it_works.milestone_bonus} each.</li>
          <li>Every check-in: +{data.how_it_works.reward_points}; every {data.how_it_works.freeze_every}th gives a streak freeze instead.</li>
          <li>A missed visit resets your streak unless you have a freeze, which is used up instead. Points are never taken away.</li>
          <li>Check-in is open {data.how_it_works.check_in_window}.</li>
        </ul>
        <p className="mt-2 text-xs text-[var(--sk-mute)]">Scores are for fun and never change your care.</p>
      </details>
      <p className="text-center text-sm"><Link href="/doctors" className="font-bold text-[var(--sk-ac)] underline">All my appointments and doctors</Link></p>
    </>
  );
}

function BookCard({ data, reload }: { data: PatientStreaksReady; reload: () => void }) {
  const celebrate = useCelebrate();
  const doctor = data.book_with;
  const [days, setDays] = useState<DaySlots[] | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const doctorId = doctor?.doctor_id ?? null;

  useEffect(() => {
    if (!doctorId) return;
    let live = true;
    api
      .doctorSlots(doctorId, 7)
      .then((r) => {
        if (!live) return;
        const open = r.days.filter((d) => d.slots.some((s) => s.available));
        setDays(open);
        setDay(open[0]?.day ?? null);
      })
      .catch(() => live && setDays([]));
    return () => {
      live = false;
    };
  }, [doctorId]);

  if (!doctor)
    return (
      <section className="sk-card sk-rise" style={{ "--i": 4 } as CSSProperties} aria-label="Book your next visit">
        <h2 className="text-sm font-extrabold">Book your next visit</h2>
        <p className="mb-2 text-xs text-[var(--sk-mute)]">Booking earns points. Pick a doctor to start your streak.</p>
        <Link href="/doctors" className="sk-btn inline-flex min-h-[44px] items-center">Find a doctor</Link>
      </section>
    );
  const chosen = days?.find((d) => d.day === day);

  async function book() {
    if (!slot || !doctor) return;
    setBusy(true);
    setProblem(null);
    try {
      const out = await api.bookAppointment({ doctorId: doctor.doctor_id, date: slot, mode: "in_clinic" as ConsultationMode, reason: null });
      if (out.award) celebrate({ award: out.award, side: "patient", message: `Booked with ${doctor.doctor_name}` });
      setSlot(null);
      reload();
    } catch (caught) {
      setProblem(caught instanceof ApiError ? caught.message : "We could not book that time.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="sk-card sk-rise" style={{ "--i": 4 } as CSSProperties} aria-label="Book your next visit">
      <h2 className="text-sm font-extrabold">Book your next visit</h2>
      <p className="mb-2 text-xs text-[var(--sk-mute)]">With {doctor.doctor_name}, your most recent doctor.</p>
      {days === null ? (
        <p role="status" className="text-sm text-[var(--sk-mute)]">Loading open times...</p>
      ) : days.length === 0 ? (
        <p className="text-sm text-[var(--sk-mute)]">No open times in the next week. <Link href="/doctors" className="font-bold underline">See other doctors</Link></p>
      ) : (
        <>
          <div className="mb-2 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Day">
            {days.map((d) => (
              <button key={d.day} type="button" className="sk-pill flex-shrink-0" aria-pressed={d.day === day} onClick={() => { setDay(d.day); setSlot(null); }}>
                {new Date(d.day + "T00:00:00").toLocaleDateString(undefined, { weekday: "short", day: "numeric" })}
              </button>
            ))}
          </div>
          <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Time">
            {chosen?.slots.filter((s) => s.available).map((s) => {
              const hour = clinicHour(s.start);
              return (
                <button key={s.start} type="button" className="sk-pill" data-double={hour < 10} aria-pressed={slot === s.start} onClick={() => setSlot(s.start)}>
                  {new Date(s.start).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
                  {hour < 10 ? <span className="ml-1 text-xs font-extrabold">x2 pts</span> : null}
                </button>
              );
            })}
          </div>
          <button type="button" className="sk-btn sk-dark" disabled={!slot || busy} onClick={() => void book()}>
            <CalendarCheck className="h-5 w-5" aria-hidden /> {busy ? "Booking..." : "Book it · +20"}
          </button>
          {problem ? <p role="alert" className="mt-2 text-sm font-semibold text-rose-600">{problem}</p> : null}
        </>
      )}
    </section>
  );
}
