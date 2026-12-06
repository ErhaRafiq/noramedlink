import { screen, userEvent, waitFor, within } from "@testing-library/react-native";
import { Alert, Linking } from "react-native";

import { confirmDialogs } from "@/features/health/screens/screen-test-helpers";

import { fakeLocation, type DeviceLocation } from "../location";
import { aChoice, aClinic, CHECKLIST, emptyVisits } from "../test-backend";
import { NOT_CONNECTED_LABEL } from "../components/ClinicList";
import { RequestScreen } from "./RequestScreen";
import { openVisitScreen } from "./visit-test-helpers";

const HERE: DeviceLocation = fakeLocation({
  kind: "found",
  place: { latitude: 33.69, longitude: 73.06, accuracy_m: 42.4, source: "device" },
});

const AVAILABLE = "Available on Nora MedLink";
const UNAVAILABLE = "Not available yet (not connected with Nora MedLink)";
const DEMO = "Demo doctors (test accounts)";

const registered = () => aChoice({ doctor_id: 22, name: "Dr. Hira Noor", is_demo: false, pmdc_verified: false });

async function reachChoices(data = emptyVisits(), reason = "Fever and body ache for two days") {
  const routes = await openVisitScreen(RequestScreen, data, {
    route: "doctors/home-visits/request",
    initialUrl: "/doctors/home-visits/request",
    location: HERE,
  });
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("What is the problem?"), reason);
  await user.type(screen.getByLabelText("Address for the visit"), "House 4, Street 9, F-7");
  await user.type(screen.getByLabelText("Phone number"), "0300 1234567");
  for (const q of CHECKLIST.questions) {
    const group = await screen.findByLabelText(q.question);
    await user.press(within(group).getByRole("radio", { name: "No" }));
  }
  await user.press(screen.getByRole("button", { name: "Use my location" }));
  await waitFor(() => expect(screen.getByText(/accurate to about 42 m/)).toBeTruthy());
  await user.press(screen.getByRole("radio", { name: "I will choose" }));
  await user.press(screen.getByRole("button", { name: "Find doctors near me" }));
  return { ...routes, user };
}

const headings = () => screen.getAllByRole("header").map((h) => String(h.props.children));

describe("the doctor choice: three sections", () => {
  it("lists available doctors first, the not-yet-connected listings second and demo doctors last", async () => {
    const data = emptyVisits();
    data.choices = [aChoice(), registered()];
    await reachChoices(data);
    expect(await screen.findByText(UNAVAILABLE)).toBeTruthy();
    const shown = headings().filter((h) => [AVAILABLE, UNAVAILABLE, DEMO].includes(h));
    expect(shown).toEqual([AVAILABLE, UNAVAILABLE, DEMO]);
  });

  it("puts a registered doctor in the first section and a demo doctor in the last, and a chosen doctor can be sent the request", async () => {
    const data = emptyVisits();
    data.choices = [aChoice(), registered()];
    const { created, user } = await reachChoices(data);
    expect(await screen.findByRole("radio", { name: /Dr\. Hira Noor/ })).toBeTruthy();
    expect(screen.getAllByText("demo")).toHaveLength(1); // only the demo doctor carries the demo label
    await user.press(screen.getByRole("radio", { name: /Dr\. Hira Noor/ }));
    await user.press(screen.getByRole("button", { name: "Send request" }));
    await waitFor(() => expect(created).toHaveLength(1));
    expect(created[0]).toMatchObject({ mode: "choose", doctor_id: 22 });
  });

  it("shows no demo section when the server leaves the demo doctors out", async () => {
    const data = emptyVisits();
    data.choices = [registered()];
    await reachChoices(data);
    expect(await screen.findByText(UNAVAILABLE)).toBeTruthy();
    expect(screen.queryByText(DEMO)).toBeNull();
    expect(screen.queryByText("demo")).toBeNull();
  });

  it("still shows the listings when no registered doctor is nearby", async () => {
    const data = emptyVisits();
    data.choices = [];
    await reachChoices(data);
    expect(
      await screen.findByText("No doctor near you takes home visits right now. Try automatic matching later."),
    ).toBeTruthy();
    expect(await screen.findByText("Nearest Clinic")).toBeTruthy();
    expect(screen.queryByText(DEMO)).toBeNull();
  });

  it("gives every listing a disabled button that sends nothing, and never a PMDC badge", async () => {
    const data = emptyVisits();
    data.choices = [registered()];
    const { created, searched, clinicQueries, user } = await reachChoices(data);
    await screen.findByText("Nearest Clinic");
    const section = within(screen.getByTestId("clinic-section"));
    const buttons = section.getAllByRole("button", { name: NOT_CONNECTED_LABEL });
    expect(buttons).toHaveLength(3);
    for (const button of buttons) expect(button).toBeDisabled();

    const before = { created: created.length, searched: searched.length, queries: clinicQueries.length };
    await user.press(buttons[0]);
    expect(created).toHaveLength(before.created);
    expect(searched).toHaveLength(before.searched);
    expect(clinicQueries).toHaveLength(before.queries);

    expect(section.queryByText(/PMDC/)).toBeNull();
    expect(section.queryByRole("button", { name: /^Send|request|choose|book/i })).toBeNull();
    expect(section.getAllByText("Unverified · not on Nora")).toHaveLength(3);
    expect(section.getAllByText("Google rating 4.6 (24 reviews)")).toHaveLength(2);
    expect(section.getByText("No Google rating")).toBeTruthy();
    expect(section.getByText(/Source: Google Maps listing \(unverified\), collected 6 December 2026\./)).toBeTruthy();
    expect(section.getByText("Are you a doctor?")).toBeTruthy();
  });

  it("lists listings nearest first, with Call only where there is a phone and a Google Maps link on each", async () => {
    const data = emptyVisits();
    data.choices = [];
    const open = jest.spyOn(Linking, "openURL").mockImplementation(async () => {});
    const { user } = await reachChoices(data);
    await screen.findByText("Nearest Clinic");
    const section = within(screen.getByTestId("clinic-section"));
    const names = section
      .getAllByText(/^(Nearest Clinic|Dental Point|Skin Centre)$/)
      .map((t) => String(t.props.children));
    expect(names).toEqual(["Nearest Clinic", "Dental Point", "Skin Centre"]);

    expect(section.getAllByText("No phone listed")).toHaveLength(1);
    await user.press(section.getByRole("button", { name: "Call +92 51 2606816" }));
    expect(open).toHaveBeenLastCalledWith("tel:+92512606816");
    await user.press(section.getAllByRole("button", { name: "Open in Google Maps" })[0]);
    expect(open).toHaveBeenLastCalledWith("https://www.google.com/maps/search/?api=1&query=33.705375,73.068264");
    open.mockRestore();
  });

  it("filters by specialty and shows 20 at a time", async () => {
    const data = emptyVisits();
    data.choices = [];
    data.clinics = Array.from({ length: 25 }, (_, i) =>
      aClinic({ id: 100 + i, name: `Clinic ${String(i).padStart(2, "0")}`, distance_km: 1 + i / 10 }),
    ).concat(aClinic({ id: 1, name: "Dental Point", specialty: "dental", specialty_label: "Dental", distance_km: 9 }));
    const { clinicQueries, user } = await reachChoices(data);
    await screen.findByText("Clinic 00");
    const section = within(screen.getByTestId("clinic-section"));
    expect(section.getAllByRole("button", { name: NOT_CONNECTED_LABEL })).toHaveLength(20);
    await user.press(section.getByRole("button", { name: "Show more (6 left)" }));
    await waitFor(() => expect(section.getAllByRole("button", { name: NOT_CONNECTED_LABEL })).toHaveLength(26));
    expect(clinicQueries.at(-1)?.get("offset")).toBe("20");

    await user.press(section.getByRole("button", { name: "Dental (1)" }));
    await waitFor(() => expect(section.getAllByRole("button", { name: NOT_CONNECTED_LABEL })).toHaveLength(1));
    expect(section.getByText("Dental Point")).toBeTruthy();
    expect(clinicQueries.at(-1)?.get("specialty")).toBe("dental");
    expect(section.getByRole("button", { name: "Dental (1)" })).toBeSelected();
  });

  it("shows no doctor or clinic list when the safety gate stops the request", async () => {
    const { clinicQueries } = await reachChoices(emptyVisits(), "I have chest pain since morning");
    expect(await screen.findByText("Nothing was saved from this request.")).toBeTruthy();
    expect(screen.queryByText(UNAVAILABLE)).toBeNull();
    expect(screen.queryByText(AVAILABLE)).toBeNull();
    expect(screen.queryByText(NOT_CONNECTED_LABEL)).toBeNull();
    expect(clinicQueries).toHaveLength(0);
  });
  it("asks before signing out to join as a doctor, and does nothing when the patient stays", async () => {
    const data = emptyVisits();
    data.choices = [];
    const spy = jest.spyOn(Alert, "alert").mockImplementation((_title, _message, buttons) => {
      buttons?.find((button) => button.style === "cancel")?.onPress?.();
    });
    const { backend, user } = await reachChoices(data);
    await screen.findByText("Nearest Clinic");
    await user.press(
      within(screen.getByTestId("clinic-section")).getByRole("button", { name: "Sign out and join as a doctor" }),
    );
    expect(spy).toHaveBeenCalledWith(
      "Sign out to join as a doctor?",
      expect.stringContaining("signed out of this patient account"),
      expect.any(Array),
    );
    expect(backend.calls.some((c) => c.path === "/auth/logout")).toBe(false);
    spy.mockRestore();
  });

  it("signs the patient out when they confirm", async () => {
    const data = emptyVisits();
    data.choices = [];
    const spy = confirmDialogs();
    const { backend, user } = await reachChoices(data);
    await screen.findByText("Nearest Clinic");
    await user.press(
      within(screen.getByTestId("clinic-section")).getByRole("button", { name: "Sign out and join as a doctor" }),
    );
    await waitFor(() => expect(backend.calls.some((c) => c.path === "/auth/logout")).toBe(true));
    spy.mockRestore();
  });
});
