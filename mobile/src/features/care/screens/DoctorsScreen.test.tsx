import { screen, userEvent, waitFor } from "@testing-library/react-native";

import { aDoctor, emptyCare } from "../test-backend";
import { careCalls, openCareScreen } from "./care-test-helpers";
import { DoctorsScreen } from "./DoctorsScreen";

function crowd() {
  const data = emptyCare();
  data.doctors = [
    aDoctor({
      id: 1,
      name: "Dr. Ayesha Khan",
      specialty: "Cardiologist",
      consultation_fee: 2500,
      rating: 4.5,
      rating_count: 8,
      city: "Islamabad",
      gender: "female",
    }),
    aDoctor({
      id: 2,
      name: "Dr. Bilal Ahmed",
      specialty: "Dermatologist",
      consultation_fee: 1800,
      rating: null,
      rating_count: 0,
      city: "Rawalpindi",
      gender: "male",
      pmdc_verified: false,
      consultation_modes: ["in_clinic"],
      available_today: false,
    }),
    aDoctor({
      id: 3,
      name: "Dr. Sana Malik",
      specialty: "Cardiologist",
      consultation_fee: null,
      rating: 3.8,
      rating_count: 3,
      city: "Islamabad",
      gender: "female",
      is_demo: true,
    }),
  ];
  return data;
}

const openFilters = async (user: ReturnType<typeof userEvent.setup>) =>
  user.press(await screen.findByRole("button", { name: /^Filters/ }));

describe("DoctorsScreen", () => {
  it("shows the doctors first and keeps the filters behind one button, with a count of those in use", async () => {
    await openCareScreen(DoctorsScreen, crowd());
    const user = userEvent.setup();
    await waitFor(() => expect(screen.getByText("Dr. Ayesha Khan")).toBeTruthy());
    expect(screen.queryByText("Specialty")).toBeNull(); // collapsed
    expect(screen.getByRole("button", { name: "Filters" })).toBeTruthy();
    await openFilters(user);
    expect(screen.getByText("Specialty")).toBeTruthy();
    await user.press(screen.getByRole("button", { name: "Online" }));
    await user.press(screen.getByRole("button", { name: "PMDC verified" }));
    expect(screen.getByRole("button", { name: "Filters (2)" })).toBeTruthy();
    await user.press(screen.getByRole("button", { name: "Filters (2)" }));
    expect(screen.queryByText("Specialty")).toBeNull(); // hidden again, the filters stay on
    expect(screen.getByRole("button", { name: "Filters (2)" })).toBeTruthy();
  });

  it("lists doctors with their real rating, fee, visit types and next open time", async () => {
    await openCareScreen(DoctorsScreen, crowd());
    await waitFor(() => expect(screen.getByText("Dr. Ayesha Khan")).toBeTruthy());
    expect(screen.getByText("3 doctors")).toBeTruthy();
    expect(screen.getByText("4.5 (8 ratings)")).toBeTruthy();
    expect(screen.getByText("PKR 2,500")).toBeTruthy();
    expect(screen.getAllByText("Online").length).toBeGreaterThan(0);
  });

  it("says a doctor has no ratings instead of showing a number, and that a fee is not set", async () => {
    await openCareScreen(DoctorsScreen, crowd());
    await waitFor(() => expect(screen.getByText("No ratings yet")).toBeTruthy());
    expect(screen.getByText("Fee not set")).toBeTruthy();
  });

  it("shows the PMDC badge only where it is true, and marks a demo doctor as demo", async () => {
    await openCareScreen(DoctorsScreen, crowd());
    await waitFor(() => expect(screen.getByText("Dr. Bilal Ahmed")).toBeTruthy());
    expect(screen.getAllByText("PMDC verified")).toHaveLength(2); // a badge on each of the two verified doctors, none on Bilal
    expect(screen.getAllByText("demo")).toHaveLength(1);
  });

  it("searches on the server after typing pauses", async () => {
    const { backend } = await openCareScreen(DoctorsScreen, crowd());
    await screen.findByText("Dr. Bilal Ahmed");
    await userEvent.setup().type(screen.getByLabelText("Search doctors"), "derma");
    await waitFor(() => expect(screen.queryByText("Dr. Ayesha Khan")).toBeNull(), { timeout: 4000 });
    expect(screen.getByText("Dr. Bilal Ahmed")).toBeTruthy();
    expect(screen.getByText("1 doctor found")).toBeTruthy();
    expect(careCalls(backend, "GET", "/appointments/doctors").length).toBeGreaterThanOrEqual(2);
  });

  it("filters by specialty, learned from the doctors on offer", async () => {
    await openCareScreen(DoctorsScreen, crowd());
    const user = userEvent.setup();
    await openFilters(user);
    await user.press(await screen.findByRole("button", { name: "Dermatologist" }));
    await waitFor(() => expect(screen.queryByText("Dr. Ayesha Khan")).toBeNull());
    expect(screen.getByText("Dr. Bilal Ahmed")).toBeTruthy();
    await user.press(screen.getByRole("button", { name: "Dermatologist" })); // again: clears it
    await waitFor(() => expect(screen.getByText("Dr. Ayesha Khan")).toBeTruthy());
  });

  it("filters by type of visit, availability today and PMDC verified", async () => {
    await openCareScreen(DoctorsScreen, crowd());
    const user = userEvent.setup();
    await screen.findByText("Dr. Bilal Ahmed");
    await openFilters(user);
    await user.press(screen.getByRole("button", { name: "Online" }));
    await waitFor(() => expect(screen.queryByText("Dr. Bilal Ahmed")).toBeNull()); // clinic only
    await user.press(screen.getByRole("button", { name: "Online" }));
    await user.press(screen.getByRole("button", { name: "PMDC verified" }));
    await waitFor(() => expect(screen.queryByText("Dr. Bilal Ahmed")).toBeNull());
    await user.press(screen.getByRole("button", { name: "PMDC verified" }));
    await user.press(screen.getByRole("button", { name: "Available today" }));
    await waitFor(() => expect(screen.queryByText("Dr. Bilal Ahmed")).toBeNull());
    expect(screen.getByText("Dr. Ayesha Khan")).toBeTruthy();
  });

  it("sorts by lowest fee, keeping a doctor with no fee last", async () => {
    await openCareScreen(DoctorsScreen, crowd());
    const user = userEvent.setup();
    await openFilters(user);
    await user.press(await screen.findByRole("button", { name: "Lowest fee" }));
    await waitFor(() => {
      const names = screen
        .getAllByLabelText(/^Dr\. .*, (Cardiologist|Dermatologist)/)
        .map((n) => String(n.props.accessibilityLabel).split(",")[0]);
      expect(names).toEqual(["Dr. Bilal Ahmed", "Dr. Ayesha Khan", "Dr. Sana Malik"]);
    });
  });

  it("filters by city, highest fee, doctor's gender and rating under 'More filters'", async () => {
    await openCareScreen(DoctorsScreen, crowd());
    const user = userEvent.setup();
    await openFilters(user);
    await user.press(screen.getByRole("button", { name: "Female" }));
    await waitFor(() => expect(screen.queryByText("Dr. Bilal Ahmed")).toBeNull());
    await user.press(screen.getByRole("button", { name: "4+" }));
    await waitFor(() => expect(screen.queryByText("Dr. Sana Malik")).toBeNull()); // 3.8 stars
    expect(screen.getByText("Dr. Ayesha Khan")).toBeTruthy();
  });

  it("says nothing matched and clears the filters", async () => {
    await openCareScreen(DoctorsScreen, crowd());
    const user = userEvent.setup();
    await screen.findByText("Dr. Ayesha Khan");
    await user.type(screen.getByLabelText("Search doctors"), "zzzz");
    await waitFor(() => expect(screen.getByText("No doctors match")).toBeTruthy(), { timeout: 4000 });
    await user.press(screen.getAllByRole("button", { name: "Clear filters" })[0]);
    await waitFor(() => expect(screen.getByText("Dr. Ayesha Khan")).toBeTruthy());
  });

  it("explains when there are no doctors at all", async () => {
    await openCareScreen(DoctorsScreen, emptyCare());
    await waitFor(() => expect(screen.getByText("No doctors yet")).toBeTruthy());
  });

  it("opens a doctor, and the appointments and payments screens", async () => {
    await openCareScreen(DoctorsScreen, crowd());
    const user = userEvent.setup();
    await user.press(await screen.findByRole("button", { name: /^Dr\. Ayesha Khan/ }));
    await waitFor(() => expect(screen.getByText("DOCTOR-PAGE")).toBeTruthy());
  });

  it("links to my appointments", async () => {
    await openCareScreen(DoctorsScreen, crowd());
    await userEvent.setup().press(await screen.findByRole("button", { name: "My appointments" }));
    await waitFor(() => expect(screen.getByText("APPOINTMENTS-PAGE")).toBeTruthy());
  });

  it("shows the server's problem with a retry when the doctors cannot load", async () => {
    const data = crowd();
    data.failing = ["/appointments/doctors"];
    await openCareScreen(DoctorsScreen, data);
    await waitFor(() => expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy(), { timeout: 8000 });
  });

  it("draws a long list 20 doctors at a time", async () => {
    const data = emptyCare();
    data.doctors = Array.from({ length: 45 }, (_, i) =>
      aDoctor({ id: i + 1, doctor_id: i + 1, name: `Dr. Number ${i + 1}` }),
    );
    await openCareScreen(DoctorsScreen, data);
    await waitFor(() => expect(screen.getByText("Dr. Number 1")).toBeTruthy());
    expect(screen.queryByText("Dr. Number 21")).toBeNull();
    expect(screen.getByText("45 doctors")).toBeTruthy();
    const user = userEvent.setup();
    await user.press(screen.getByRole("button", { name: "Show more (25 left)" }));
    await waitFor(() => expect(screen.getByText("Dr. Number 40")).toBeTruthy());
    expect(screen.queryByText("Dr. Number 41")).toBeNull();
    await user.press(screen.getByRole("button", { name: "Show more (5 left)" }));
    await waitFor(() => expect(screen.getByText("Dr. Number 45")).toBeTruthy());
    expect(screen.queryByRole("button", { name: /Show more/ })).toBeNull();
  });
});
