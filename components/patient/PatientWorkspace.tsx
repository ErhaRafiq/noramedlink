"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { HelpChat } from "@/components/help/HelpChat";
import { ErrorState, PageLoader } from "@/components/ui/spinner";
import { api } from "@/lib/api";
import { signOut as endSession } from "@/lib/auth";
import { isDepartmentSlug, type DepartmentSlug } from "@/lib/departments";
import type { MedicalDocument } from "@/lib/types";
import { EmailVerifyBanner } from "@/components/auth/EmailVerifyBanner";
import { useAuthGuard } from "@/hooks/use-auth-guard";
import { useNotificationPermission, useScheduledNotifications } from "@/hooks/use-browser-notifications";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useCycleAvailable } from "@/hooks/cycle/use-cycle";
import { useToast } from "@/hooks/use-toast";
import { usePatientWorkspaceData } from "@/hooks/patient/use-patient-workspace-data";
import { useReportList } from "@/hooks/patient/use-report-list";
import { useUploadQueue } from "@/hooks/patient/use-upload-queue";
import { AppointmentsSection } from "./workspace/AppointmentsSection";
import { DoctorAccessCard } from "./workspace/DoctorAccessCard";
import { formatVitalCardValue, getUpcomingAppointment, isReminderPending, isToday, scrollToSection } from "./workspace/helpers";
import { KpiRow } from "./workspace/KpiRow";
import { NAV_ITEMS, PageIntro, QuickLinks, SettingsStrip, VIEW_DESCRIPTIONS, WorkspaceHeader, WorkspaceSidebar } from "./workspace/layout";
import { ShareBanner } from "./workspace/ShareBanner";
import { MedicineScheduleCard } from "./workspace/MedicineScheduleCard";
import { RemindersSection } from "./workspace/RemindersSection";
import { AccessHistoryCard } from "./workspace/AccessHistoryCard";
import { HealthFlagsCard } from "./workspace/HealthFlagsCard";
import { BodyMeasurementsCard } from "./workspace/BodyMeasurementsCard";
import { CareTile } from "./workspace/CareTile";
import { CycleTile } from "./workspace/CycleTile";
import { VitalsTrackerTile } from "./workspace/VitalsTrackerTile";
import { HealthRecordCard } from "./workspace/HealthRecordCard";
import { PrescriptionsCard } from "./workspace/PrescriptionsCard";
import { HealthCategoriesCard, RecentReportsCard } from "./workspace/ReportsSection";
import { ToastBar } from "./workspace/ui";
import { UploadCard } from "./workspace/UploadCard";
import { VitalsSection } from "./workspace/VitalsSection";
import { WorkspaceSkeleton } from "./workspace/WorkspaceSkeleton";

type PatientView = "dashboard" | "upload" | "records" | "ocr" | "summary" | "profile";

const SEARCH_DEBOUNCE_MS = 300;

// Each sidebar item is a page of the workspace. Links such as /dashboard/patient#appointments (emails, notifications)
// still work: every section id maps to the page that holds it.
const VIEW_FOR_ID: Record<string, string> = {
  dashboard: "dashboard",
  "care-team": "care-team",
  vitals: "vitals", "vitals-bp": "vitals", "vitals-sugar": "vitals", "body-measurements": "vitals", "cycle-tracking": "vitals", "health-tracker": "vitals",
  medications: "medications", prescriptions: "medications",
  reports: "reports", "recent-reports": "reports", "report-upload": "reports", "report-camera": "reports",
  insights: "insights",
  "health-record": "health-record",
  "access-history": "access-history",
  appointments: "appointments",
  reminders: "reminders",
  settings: "settings",
};

export function PatientWorkspace({
  initialDepartment,
}: {
  /** Accepted for the /dashboard/patient/* routes; every route currently shows the full workspace. */
  initialView: PatientView;
  initialDepartment?: string;
}) {
  const router = useRouter();
  const auth = useAuthGuard("patient");
  const signedIn = auth.status === "ready";
  const user = auth.status === "ready" ? auth.user : null;

  const { toast, notify } = useToast();
  const cycle = useCycleAvailable();
  const { data, isLoading, refresh } = usePatientWorkspaceData(signedIn);
  const notifications = useNotificationPermission();

  const [searchQuery, setSearchQuery] = useState("");
  const debouncedSearch = useDebouncedValue(searchQuery, SEARCH_DEBOUNCE_MS);
  const [department, setDepartment] = useState<DepartmentSlug | null>(
    isDepartmentSlug(initialDepartment) ? (initialDepartment.toLowerCase() as DepartmentSlug) : null,
  );
  const reportList = useReportList({ signedIn, search: debouncedSearch, department });
  const upload = useUploadQueue({ signedIn, notify, onUploaded: reportList.refresh });
  const [view, setView] = useState("dashboard");
  const viewRef = useRef("dashboard");
  const pendingScroll = useRef<string | null>(null);
  const hashHandled = useRef(false);

  const { reminders, appointments, basicVitals, vitalsToday } = data;

  // Pop-ups for today's reminders that are not taken or skipped, while the page is open.
  const popups = useMemo(
    () =>
      reminders
        .filter((r) => !r.taken_at && !r.skipped_at)
        .map((r) => {
          const name = r.medication?.medicine_name ?? "your medicine";
          const dosage = r.medication?.dosage ? ` (${r.medication.dosage})` : "";
          return { id: `reminder-${r.id}`, at: r.reminder_time, title: "Medicine reminder", body: `Time to take ${name}${dosage}.` };
        }),
    [reminders],
  );
  useScheduledNotifications(popups, notifications.permission === "granted");

  const upcomingAppointment = useMemo(() => getUpcomingAppointment(appointments), [appointments]);
  // Reports whose fixed-rule checks need prompt attention (an AI never sets this count).
  const criticalFlagCount = data.healthFlags?.high_risk_reports ?? data.highRiskTotal;
  const pendingReminderCount = reminders.filter(isReminderPending).length;

  // A detailed reading wins; otherwise show a BP entered today through the simple log.
  const basicToday = !vitalsToday && basicVitals[0] && isToday(basicVitals[0].created_at) ? basicVitals[0] : null;
  const todayVitals = basicToday
    ? { ...formatVitalCardValue(null), bloodPressure: basicToday.blood_pressure }
    : formatVitalCardValue(vitalsToday);
  const todayVitalsRecordedAt = vitalsToday?.recorded_at ?? basicToday?.created_at ?? null;

  const navigate = useCallback((section: string) => {
    const target = VIEW_FOR_ID[section] ?? "dashboard";
    const isPageTop = section === target;
    if (target === viewRef.current) {
      if (isPageTop) window.scrollTo({ top: 0, behavior: "smooth" });
      else scrollToSection(section);
      return;
    }
    pendingScroll.current = isPageTop ? null : section;
    setView(target);
  }, []);

  // After a page change: scroll to the section that was asked for, or to the top of the page.
  useEffect(() => {
    viewRef.current = view;
    const target = pendingScroll.current;
    pendingScroll.current = null;
    if (target) window.setTimeout(() => scrollToSection(target), 50);
    else window.scrollTo({ top: 0 });
  }, [view]);

  // Open the page a #hash link points to, once the data has loaded, and follow later hash changes.
  useEffect(() => {
    if (!signedIn || isLoading) return;
    const open = () => {
      const id = window.location.hash.slice(1);
      if (id && VIEW_FOR_ID[id]) navigate(id);
    };
    if (!hashHandled.current) {
      hashHandled.current = true;
      open();
    }
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, [signedIn, isLoading, navigate]);

  const refreshAll = useCallback(async () => {
    reportList.refresh();
    await refresh();
  }, [refresh, reportList]);

  const markReminder = useCallback(
    async (reminderId: number, action: "taken" | "skip") => {
      if (!signedIn) return;
      try {
        if (action === "taken") {
          await api.markReminderTaken(reminderId);
          notify("success", "Marked as taken.");
        } else {
          await api.skipReminder(reminderId);
          notify("info", "Reminder skipped.");
        }
        await refresh();
      } catch (err) {
        notify("error", err instanceof Error ? err.message : "Unable to update reminder.");
      }
    },
    [notify, refresh, signedIn],
  );

  function selectDepartment(slug: DepartmentSlug) {
    setDepartment((current) => (current === slug ? null : slug));
    navigate("recent-reports");
  }

  function downloadReport(report: MedicalDocument) {
    if (!report.file_access_url) return;
    const link = document.createElement("a");
    link.href = api.uploadUrl(report.file_access_url);
    link.download = report.original_filename;
    link.click();
  }

  function signOut() {
    void endSession().then(() => router.push("/login"));
  }

  const latestReports = (
    <section>
      <RecentReportsCard
        list={reportList}
        activeDepartment={department}
        search={debouncedSearch}
        onClearFilters={() => {
          setDepartment(null);
          setSearchQuery("");
        }}
        onOpen={(report) => router.push(`/dashboard/patient/reports/${report.id}`)}
        onDownload={downloadReport}
      />
    </section>
  );

  if (auth.status === "error") return <ErrorState message={auth.message} onRetry={() => window.location.reload()} />;
  if (!signedIn) return <PageLoader message="Checking your session..." />;
  if (isLoading) return <WorkspaceSkeleton />;

  return (
    <div className="flex min-h-screen bg-surface-page">
      <WorkspaceSidebar activeNav={view} onNavigate={navigate} userName={user?.full_name ?? null} cycle={cycle} />

      {/* min-w-0: lets the column shrink to the screen instead of growing to fit the scrolling section pills. */}
      <div className="flex min-h-screen min-w-0 flex-1 flex-col xl:ml-[248px]">
        <WorkspaceHeader
          searchQuery={searchQuery}
          onSearchChange={(value) => {
            setSearchQuery(value);
            if (value.trim()) navigate("recent-reports");
          }}
          attentionCount={pendingReminderCount + criticalFlagCount}
          cycle={cycle}
          onNavigate={navigate}
        />

        <main className="mx-auto w-full max-w-[1240px] flex-1 space-y-6 p-4 sm:p-6 xl:p-8">
          <PageIntro
            title={NAV_ITEMS.find((item) => item.id === view)?.label ?? "Overview"}
            description={VIEW_DESCRIPTIONS[view] ?? ""}
          />

          <EmailVerifyBanner verified={user?.is_email_verified !== false} />

          {view === "dashboard" ? (
            <>
              <QuickLinks />
              <CareTile />
              <KpiRow
                vitals={todayVitals}
                vitalsRecordedAt={todayVitalsRecordedAt}
                reminderCount={reminders.length}
                upcomingAppointment={upcomingAppointment}
                criticalFlagCount={criticalFlagCount}
                onNavigate={navigate}
              />
              <ShareBanner onGenerate={() => navigate("care-team")} />
              <section className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-2 [&>*]:min-w-0">
                <HealthFlagsCard flags={data.healthFlags} onRetry={() => void refresh()} />
                {latestReports}
              </section>
            </>
          ) : null}

          {view === "care-team" ? <DoctorAccessCard notify={notify} /> : null}

          {view === "vitals" ? (
            <>
              <VitalsSection history={basicVitals} notify={notify} onSaved={refresh} />
              <VitalsTrackerTile />
              <BodyMeasurementsCard />
              <CycleTile />
            </>
          ) : null}

          {view === "medications" ? (
            <>
              <MedicineScheduleCard
                reminders={reminders}
                permission={notifications.permission}
                onEnablePopups={() => void notifications.request()}
                onMark={(id, action) => markReminder(id, action)}
                onSeeAll={() => navigate("reminders")}
              />
              <PrescriptionsCard prescriptions={data.prescriptions} onRetry={() => void refresh()} />
            </>
          ) : null}

          {view === "reports" ? (
            <>
              <UploadCard upload={upload} onAllUploaded={() => void refreshAll()} />
              <HealthCategoriesCard tiles={data.departmentTiles} activeDepartment={department} onSelect={selectDepartment} />
              {latestReports}
            </>
          ) : null}

          {view === "insights" ? <HealthFlagsCard flags={data.healthFlags} onRetry={() => void refresh()} /> : null}

          {view === "health-record" ? <HealthRecordCard /> : null}

          {view === "access-history" ? <AccessHistoryCard /> : null}

          {view === "appointments" ? <AppointmentsSection appointments={appointments} /> : null}

          {view === "reminders" ? (
            <RemindersSection
              medications={data.medications}
              notify={notify}
              onSaved={refresh}
              beforeCreateReminder={notifications.request}
            />
          ) : null}

          {view === "settings" ? <SettingsStrip onSignOut={signOut} /> : null}
        </main>
        <HelpChat />
      </div>

      <ToastBar toast={toast} />
    </div>
  );
}
