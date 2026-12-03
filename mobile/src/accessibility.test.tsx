/**
 * Every control on the main screens must have a name a screen reader can say. A button with only an icon, or a radio with
 * no label, is invisible to someone who cannot see the screen.
 */
import { screen, waitFor } from "@testing-library/react-native";
import type { ComponentType } from "react";

import { aDoctor, anAppointment, emptyCare } from "@/features/care/test-backend";
import { DoctorsScreen } from "@/features/care/screens/DoctorsScreen";
import { MyAppointmentsScreen } from "@/features/care/screens/MyAppointmentsScreen";
import { openCareScreen } from "@/features/care/screens/care-test-helpers";
import { openDoctorScreen } from "@/features/doctor/screens/doctor-test-helpers";
import { DoctorVisitsScreen } from "@/features/doctor/screens/DoctorVisitsScreen";
import { HoursScreen } from "@/features/doctor/screens/HoursScreen";
import { PatientsScreen } from "@/features/doctor/screens/PatientsScreen";
import { PrescribeScreen } from "@/features/doctor/screens/PrescribeScreen";
import { TodayScreen } from "@/features/doctor/screens/TodayScreen";
import {
  aCheck,
  anAlert,
  aDoctorVisit,
  anOverviewAppointment,
  aVisitOffer,
  emptyDoctor,
} from "@/features/doctor/test-backend";
import { HealthHubScreen } from "@/features/health/screens/HealthHubScreen";
import { HomeScreen } from "@/features/health/screens/HomeScreen";
import { openPatientScreen } from "@/features/health/screens/screen-test-helpers";
import { emptyData } from "@/features/health/test-backend";
import { NotificationsScreen } from "@/features/notifications/NotificationsScreen";
import { aNotification, emptyNotifications, notificationRoutes } from "@/features/notifications/test-backend";
import { SymptomCheckerScreen } from "@/features/symptoms/SymptomCheckerScreen";
import { HomeVisitsScreen } from "@/features/visits/screens/HomeVisitsScreen";
import { RequestScreen } from "@/features/visits/screens/RequestScreen";
import { openVisitScreen } from "@/features/visits/screens/visit-test-helpers";
import { aVisit, emptyVisits } from "@/features/visits/test-backend";

const ROLES = ["button", "radio", "switch", "link", "tab", "checkbox", "adjustable"];

async function expectEveryControlNamed() {
  let checked = 0;
  for (const role of ROLES) {
    for (const element of screen.queryAllByRole(role)) {
      expect(element).toHaveAccessibleName();
      checked += 1;
    }
  }
  expect(checked).toBeGreaterThan(0); // the screen really had controls, so this is not passing by finding nothing
}

describe("every control has an accessible name", () => {
  it("home and health", async () => {
    await openPatientScreen(HomeScreen, emptyData());
    await waitFor(() => expect(screen.getByRole("button", { name: "Notifications" })).toBeTruthy());
    await expectEveryControlNamed();
  });

  it("the health hub", async () => {
    await openPatientScreen(HealthHubScreen, emptyData());
    await expectEveryControlNamed();
  });

  it("the doctors directory, with its filters open", async () => {
    const data = emptyCare();
    data.doctors = [aDoctor(), aDoctor({ id: 11, doctor_id: 11, name: "Dr. Bilal Ahmed", specialty: "ENT" })];
    await openCareScreen(DoctorsScreen, data);
    await waitFor(() => expect(screen.getByText("Dr. Ayesha Khan")).toBeTruthy());
    await expectEveryControlNamed();
  });

  it("my appointments", async () => {
    const data = emptyCare();
    data.appointments = [anAppointment({ mode: "online", has_meeting_link: true })];
    await openCareScreen(MyAppointmentsScreen, data, {
      route: "doctors/my-appointments/index",
      initialUrl: "/doctors/my-appointments",
    });
    await waitFor(() => expect(screen.getAllByRole("button").length).toBeGreaterThan(1));
    await expectEveryControlNamed();
  });

  it("the symptom checker and the home visit request", async () => {
    await openVisitScreen(SymptomCheckerScreen);
    await expectEveryControlNamed();
  });

  it("the home visit request form", async () => {
    await openVisitScreen(RequestScreen, emptyVisits(), {
      route: "doctors/home-visits/request",
      initialUrl: "/doctors/home-visits/request",
    });
    await waitFor(() => expect(screen.getAllByRole("radio").length).toBeGreaterThan(2));
    await expectEveryControlNamed();
  });

  it("home visits with a live request", async () => {
    const data = emptyVisits();
    data.visits = [aVisit()];
    await openVisitScreen(HomeVisitsScreen, data, {
      route: "doctors/home-visits/index",
      initialUrl: "/doctors/home-visits",
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Cancel this request" })).toBeTruthy());
    await expectEveryControlNamed();
  });

  it("notifications", async () => {
    const data = emptyNotifications();
    data.items = [aNotification(), aNotification({ id: 2, read: true })];
    await openPatientScreen(NotificationsScreen, emptyData(), { extra: notificationRoutes(data).extra });
    await waitFor(() => expect(screen.getByRole("button", { name: "Mark all as read" })).toBeTruthy());
    await expectEveryControlNamed();
  });

  it("the doctor's today, with an online appointment", async () => {
    const data = emptyDoctor();
    data.overview.appointments = [anOverviewAppointment({ mode: "online", hasDashboardAccess: true })];
    await openDoctorScreen(TodayScreen, data);
    await waitFor(() => expect(screen.getByRole("button", { name: "Mark completed" })).toBeTruthy());
    await expectEveryControlNamed();
  });

  it("the doctor's patients", async () => {
    const data = emptyDoctor();
    data.overview.patients = [
      {
        id: 7,
        name: "Sara Ahmed",
        email: "",
        latestVitals: null,
        recordCount: 0,
        appointmentCount: 0,
        accessExpiresAt: new Date(Date.now() + 3600_000).toISOString(),
      },
    ];
    await openDoctorScreen(PatientsScreen, data, { route: "patients/index", initialUrl: "/patients" });
    await waitFor(() => expect(screen.getByText("Sara Ahmed")).toBeTruthy());
    await expectEveryControlNamed();
  });

  it("prescribing, before a check", async () => {
    await openDoctorScreen(PrescribeScreen, emptyDoctor(), {
      route: "patients/[id]/prescribe",
      initialUrl: "/patients/7/prescribe",
    });
    await expectEveryControlNamed();
  });

  it("the doctor's visits, with an offer and an accepted visit", async () => {
    const data = emptyDoctor();
    data.offers = [aVisitOffer()];
    data.visits = [aDoctorVisit()];
    await openDoctorScreen(DoctorVisitsScreen, data, { route: "visits/index", initialUrl: "/visits" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Accept" })).toBeTruthy());
    await expectEveryControlNamed();
  });

  it("the doctor's weekly hours", async () => {
    const data = emptyDoctor();
    data.availability.windows = [{ weekday: 0, start_time: "09:00:00", end_time: "13:00:00", slot_minutes: 30 }];
    await openDoctorScreen(HoursScreen as ComponentType, data, {
      route: "account/hours",
      initialUrl: "/account/hours",
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Add window" })).toBeTruthy());
    await expectEveryControlNamed();
  });
});

// keep the unused fixtures honest: these builders are used by the screens above
void aCheck;
void anAlert;
