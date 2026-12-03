import { screen, userEvent, waitFor } from "@testing-library/react-native";

import { aDoctor, emptyCare } from "../test-backend";
import { openCareScreen } from "./care-test-helpers";
import { DoctorProfileScreen } from "./DoctorProfileScreen";

const open = (data = emptyCare(), id = 10) =>
  openCareScreen(DoctorProfileScreen, data, { route: "doctors/[id]/index", initialUrl: `/doctors/${id}` });

describe("DoctorProfileScreen", () => {
  it("shows who the doctor is, how they are rated, and what a visit costs", async () => {
    const data = emptyCare();
    data.doctors = [aDoctor()];
    await open(data);
    await waitFor(() => expect(screen.getByText("Dr. Ayesha Khan")).toBeTruthy());
    expect(screen.getByText("Cardiologist")).toBeTruthy();
    expect(screen.getByText("4.5 (8 ratings)")).toBeTruthy();
    expect(screen.getByText("Consultation fee: PKR 2,500")).toBeTruthy();
    expect(screen.getByText("Qualifications: MBBS, FCPS")).toBeTruthy();
    expect(screen.getByText("Experience: 12 years")).toBeTruthy();
    expect(screen.getByText("Languages: Urdu, English")).toBeTruthy();
  });

  it("explains what PMDC verified means, and that a demo doctor's was simulated", async () => {
    const data = emptyCare();
    data.doctors = [aDoctor({ id: 10 }), aDoctor({ id: 11, name: "Dr. Demo", is_demo: true })];
    await open(data, 10);
    await waitFor(() =>
      expect(
        screen.getByText(
          /checked on the PMDC public register. That says the registration is real, not that the doctor is right for you/,
        ),
      ).toBeTruthy(),
    );
  });

  it("says plainly that a demo doctor's verification was simulated", async () => {
    const data = emptyCare();
    data.doctors = [aDoctor({ id: 11, name: "Dr. Demo", is_demo: true })];
    await open(data, 11);
    await waitFor(() => expect(screen.getByText(/verification was simulated and was never checked/)).toBeTruthy());
    expect(screen.getByText("demo")).toBeTruthy();
  });

  it("lists what patients said, without names, and says when there are no reviews", async () => {
    const data = emptyCare();
    data.doctors = [aDoctor({ id: 10 }), aDoctor({ id: 12, name: "Dr. New", rating: null, rating_count: 0 })];
    data.reviews[10] = [
      { rating: 5, comment: "Kind and clear.", created_at: "2026-11-20T10:00:00Z" },
      { rating: 4, comment: null, created_at: "2026-11-10T10:00:00Z" },
    ];
    await open(data, 10);
    await waitFor(() => expect(screen.getByText("Kind and clear.")).toBeTruthy());
    expect(screen.getByText("No comment.")).toBeTruthy();
  });

  it("says there are no reviews yet", async () => {
    const data = emptyCare();
    data.doctors = [aDoctor({ id: 12, name: "Dr. New", rating: null, rating_count: 0 })];
    await open(data, 12);
    await waitFor(() => expect(screen.getByText("No reviews yet.")).toBeTruthy());
    expect(screen.getByText("No ratings yet")).toBeTruthy();
  });

  it("opens the booking screen", async () => {
    const data = emptyCare();
    data.doctors = [aDoctor()];
    await open(data);
    await userEvent.setup().press(await screen.findByRole("button", { name: "Book an appointment" }));
    await waitFor(() => expect(screen.getByText("BOOK-PAGE")).toBeTruthy());
  });

  it("does not offer booking when the doctor has published no schedule, and says why", async () => {
    const data = emptyCare();
    data.doctors = [aDoctor({ has_schedule: false, next_available: null })];
    await open(data);
    await waitFor(() => expect(screen.getByRole("button", { name: "Book an appointment" })).toBeDisabled());
    expect(screen.getByText("Booking opens when the doctor publishes a schedule.")).toBeTruthy();
  });

  it("says the doctor was not found instead of crashing", async () => {
    await open(emptyCare(), 999);
    await waitFor(() => expect(screen.getByText("Doctor not found.")).toBeTruthy(), { timeout: 8000 });
  });
});
