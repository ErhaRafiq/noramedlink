import { screen, userEvent, waitFor } from "@testing-library/react-native";

import { confirmDialogs } from "@/features/health/screens/screen-test-helpers";
import { NOT_CONNECTED_LABEL } from "../components/ClinicList";
import { fakeLocation } from "../location";
import { aVisit, emptyVisits } from "../test-backend";
import { openVisitScreen } from "./visit-test-helpers";
import { HomeVisitsScreen } from "./HomeVisitsScreen";

const open = (
  data = emptyVisits(),
  location = fakeLocation({
    kind: "found",
    place: { latitude: 33.69, longitude: 73.06, accuracy_m: 40, source: "device" },
  }),
) =>
  openVisitScreen(HomeVisitsScreen, data, {
    route: "doctors/home-visits/index",
    initialUrl: "/doctors/home-visits",
    location,
  });

describe("HomeVisitsScreen", () => {
  it("puts the 1122 notice first and invites a request when there is none", async () => {
    await open();
    expect(screen.getByText(/call 1122 or go to the nearest emergency department now/i)).toBeTruthy();
    await waitFor(() => expect(screen.getByText("No home visits yet")).toBeTruthy());
    await userEvent.setup().press(screen.getByRole("button", { name: "Ask for a home visit" }));
    await waitFor(() => expect(screen.getByText("REQUEST-PAGE")).toBeTruthy());
  });

  it("shows a waiting request, how many doctors were asked and the countdown, and no second request button", async () => {
    const data = emptyVisits();
    data.visits = [aVisit()];
    await open(data);
    await waitFor(() => expect(screen.getByText("Waiting for a doctor to accept")).toBeTruthy());
    expect(screen.getByText(/Asking 3 doctors near you/)).toBeTruthy();
    expect(screen.getByText(/Waiting for an answer: [34]:\d\d/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ask for a home visit" })).toBeNull();
  });

  it("shows the doctor and the estimate once accepted, labelled as the doctor's own", async () => {
    const data = emptyVisits();
    data.visits = [
      aVisit({
        status: "en_route",
        status_label: "Doctor is on the way",
        doctor: { id: 21, name: "Dr. Sana Malik", specialty: "General Physician", hospital: "Capital Clinic" },
        eta: { minutes: 25, label: "doctor's estimate" },
        accepted_at: new Date(Date.now() - 600_000).toISOString(),
        en_route_at: new Date(Date.now() - 300_000).toISOString(),
        offer_expires_at: null,
      }),
    ];
    await open(data);
    await waitFor(() => expect(screen.getByText("Dr. Sana Malik")).toBeTruthy());
    expect(screen.getByText("Arriving in about 25 minutes (doctor's estimate).")).toBeTruthy();
    expect(screen.getByText(/✓ Doctor on the way/)).toBeTruthy();
    expect(screen.getByText(/○ Doctor arrived/)).toBeTruthy();
  });

  it("cancels a request only after confirmation", async () => {
    const data = emptyVisits();
    data.visits = [aVisit()];
    const spy = confirmDialogs();
    const { cancelled } = await open(data);
    await userEvent.setup().press(await screen.findByRole("button", { name: "Cancel this request" }));
    await waitFor(() => expect(cancelled).toEqual([1]));
    expect(spy).toHaveBeenCalledWith("Cancel this request?", expect.any(String), expect.any(Array));
    await waitFor(() => expect(screen.getByRole("button", { name: "Ask for a home visit" })).toBeTruthy());
    spy.mockRestore();
  });

  it("explains an ending that is not a success, and lists earlier requests", async () => {
    const data = emptyVisits();
    data.visits = [
      aVisit({ id: 2, status: "expired", status_label: "No answer in time", offer_expires_at: null }),
      aVisit({
        id: 3,
        status: "closed",
        status_label: "Visit closed and saved to the record",
        doctor: { id: 21, name: "Dr. Sana Malik", specialty: "General Physician", hospital: null },
        summary: { findings: "Viral fever.", advice: "Rest and fluids.", follow_up: "Review in 3 days." },
      }),
    ];
    await open(data);
    await waitFor(() => expect(screen.getByText("Earlier requests")).toBeTruthy());
    expect(screen.getByText("Dr. Sana Malik")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^Details of the request/ })).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Ask for a home visit" })).toBeTruthy();
  });

  it("lists requests made before home visits, read-only", async () => {
    const data = emptyVisits();
    data.legacy = [
      {
        id: 9,
        created_at: "2026-05-01T10:00:00Z",
        symptoms: "Back pain",
        address: "x",
        note: "Recorded before the home-visit service. No doctor was assigned.",
      },
    ];
    await open(data);
    await waitFor(() => expect(screen.getByText("From before home visits")).toBeTruthy());
    expect(screen.getByText("Back pain")).toBeTruthy();
  });

  it("shows a retry when the list cannot be loaded", async () => {
    const data = emptyVisits();
    data.failing = ["/home-visits"];
    await open(data);
    await waitFor(() => expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy());
  });
});

describe("HomeVisitsScreen: real clinics after no doctor was found", () => {
  const ended = () =>
    aVisit({ status: "no_doctor_found", status_label: "No doctor found", ended_at: new Date().toISOString() });

  it("offers the unverified clinics, sorted once the phone's location is shared, with disabled buttons", async () => {
    const data = emptyVisits();
    data.visits = [ended()];
    const { clinicQueries } = await open(data);
    const heading = await screen.findByRole("header", { name: /Real clinics & doctors near you/ });
    expect(heading).toBeTruthy();
    expect(screen.getByText(/No registered doctor could take your last request/)).toBeTruthy();
    expect(clinicQueries).toHaveLength(0); // nothing is asked until there is a place
    await userEvent.setup().press(screen.getByRole("button", { name: "Use my location to sort by distance" }));
    expect(await screen.findByText("Nearest Clinic")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: NOT_CONNECTED_LABEL })).toHaveLength(3);
    expect(screen.queryByText(/PMDC/)).toBeNull();
  });

  it("explains a refused location and shows no clinics", async () => {
    const data = emptyVisits();
    data.visits = [ended()];
    const { clinicQueries } = await open(data, fakeLocation({ kind: "denied" }));
    await userEvent.setup().press(await screen.findByRole("button", { name: "Use my location to sort by distance" }));
    expect(await screen.findByText(/Location permission was refused/)).toBeTruthy();
    expect(clinicQueries).toHaveLength(0);
  });

  it("does not show the clinics beside a live request or when there is no earlier request", async () => {
    const live = emptyVisits();
    live.visits = [aVisit()];
    await open(live);
    await waitFor(() => expect(screen.getByText("Waiting for a doctor to accept")).toBeTruthy());
    expect(screen.queryByText(/Real clinics & doctors near you/)).toBeNull();
  });

  it("does not show the clinics when the last request ended another way", async () => {
    const data = emptyVisits();
    data.visits = [aVisit({ status: "cancelled", status_label: "Cancelled" })];
    await open(data);
    await waitFor(() => expect(screen.getByText("Ask for a home visit")).toBeTruthy());
    expect(screen.queryByText(/Real clinics & doctors near you/)).toBeNull();
  });
});
