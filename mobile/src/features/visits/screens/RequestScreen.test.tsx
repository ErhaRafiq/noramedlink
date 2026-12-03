import { screen, userEvent, waitFor, within } from "@testing-library/react-native";

import { fakeLocation, type DeviceLocation } from "../location";
import { aChoice, CHECKLIST, emptyVisits } from "../test-backend";
import { openVisitScreen } from "./visit-test-helpers";
import { RequestScreen } from "./RequestScreen";

const HERE: DeviceLocation = fakeLocation({
  kind: "found",
  place: { latitude: 33.69, longitude: 73.06, accuracy_m: 42.4, source: "device" },
});

const open = (location: DeviceLocation = HERE, data = emptyVisits()) =>
  openVisitScreen(RequestScreen, data, {
    route: "doctors/home-visits/request",
    initialUrl: "/doctors/home-visits/request",
    location,
  });

const answerAll = async (user: ReturnType<typeof userEvent.setup>, value: "Yes" | "No" = "No") => {
  for (const q of CHECKLIST.questions) {
    const group = await screen.findByLabelText(q.question);
    await user.press(within(group).getByRole("radio", { name: value }));
  }
};

async function fill(user: ReturnType<typeof userEvent.setup>, reason = "Fever and body ache for two days") {
  await user.type(screen.getByLabelText("What is the problem?"), reason);
  await user.type(screen.getByLabelText("Address for the visit"), "House 4, Street 9, F-7");
  await user.type(screen.getByLabelText("Phone number"), "0300 1234567");
}

describe("RequestScreen", () => {
  it("sends the reason, answers, place, address and phone, then returns to the visits page", async () => {
    const { created } = await open();
    const user = userEvent.setup();
    await fill(user);
    await answerAll(user);
    await user.press(screen.getByRole("button", { name: "Use my location" }));
    await waitFor(() => expect(screen.getByText("Your phone's location, accurate to about 42 m.")).toBeTruthy());
    await user.press(screen.getByRole("button", { name: "Send request" }));
    await waitFor(() => expect(created).toHaveLength(1));
    expect(created[0]).toMatchObject({
      reason: "Fever and body ache for two days",
      checklist: { q1: false, q2: false },
      location: { latitude: 33.69, longitude: 73.06, accuracy_m: 42.4, source: "device" },
      mode: "auto",
      phone: "0300 1234567",
      address_text: "House 4, Street 9, F-7",
    });
    expect(created[0]).not.toHaveProperty("doctor_gender");
    await waitFor(() => expect(screen.getByText("VISITS-PAGE")).toBeTruthy());
  });

  it("sends nothing until everything is filled in, and says what is missing", async () => {
    const { created } = await open();
    const user = userEvent.setup();
    await user.press(screen.getByRole("button", { name: "Send request" }));
    expect(await screen.findByText("Describe the problem in a few words.")).toBeTruthy();
    expect(screen.getByText("Answer every safety question.")).toBeTruthy();
    expect(screen.getByText("Share your location, or type it.")).toBeTruthy();
    expect(screen.getByText("Enter the address where the doctor should come.")).toBeTruthy();
    expect(screen.getByText("Enter a phone number the doctor can call.")).toBeTruthy();
    expect(created).toHaveLength(0);
  });

  it("shows only the emergency notice when a safety question is answered yes, and saves nothing", async () => {
    const { created, backend } = await open();
    const user = userEvent.setup();
    await fill(user);
    const first = await screen.findByLabelText(CHECKLIST.questions[0].question);
    await user.press(within(first).getByRole("radio", { name: "Yes" }));
    const second = screen.getByLabelText(CHECKLIST.questions[1].question);
    await user.press(within(second).getByRole("radio", { name: "No" }));
    await user.press(screen.getByRole("button", { name: "Use my location" }));
    await waitFor(() => expect(screen.getByText(/accurate to about 42 m/)).toBeTruthy());
    await user.press(screen.getByRole("button", { name: "Send request" }));
    await waitFor(() => expect(screen.getByText("This may be an emergency")).toBeTruthy());
    expect(screen.getByText("Call 1122 or go to the nearest emergency department.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Call 1122" })).toBeTruthy();
    expect(screen.getByText("Nothing was saved from this request.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Send request" })).toBeNull();
    expect(backend.calls.filter((c) => c.path === "/home-visits" && c.method === "GET")).toHaveLength(0);
    expect(created).toHaveLength(1); // the server's gate answered; it created no visit
  });

  it("shows the red flags found in the reason", async () => {
    await open();
    const user = userEvent.setup();
    await fill(user, "severe chest pain since morning");
    await answerAll(user);
    await user.press(screen.getByRole("button", { name: "Use my location" }));
    await waitFor(() => expect(screen.getByText(/accurate to about 42 m/)).toBeTruthy());
    await user.press(screen.getByRole("button", { name: "Send request" }));
    await waitFor(() => expect(screen.getByText("• chest pain")).toBeTruthy());
  });

  it("points a problem that suits a clinic to booking one", async () => {
    await open();
    const user = userEvent.setup();
    await fill(user, "I think I have a broken bone");
    await answerAll(user);
    await user.press(screen.getByRole("button", { name: "Use my location" }));
    await waitFor(() => expect(screen.getByText(/accurate to about 42 m/)).toBeTruthy());
    await user.press(screen.getByRole("button", { name: "Send request" }));
    await waitFor(() => expect(screen.getByText("A clinic visit is better")).toBeTruthy());
    await user.press(screen.getByRole("button", { name: "Find a doctor" }));
    await waitFor(() => expect(screen.getByText("DOCTORS-PAGE")).toBeTruthy());
  });

  it("explains a refused location and lets the coordinates be typed instead", async () => {
    const { created } = await open(fakeLocation({ kind: "denied" }));
    const user = userEvent.setup();
    await fill(user);
    await answerAll(user);
    await user.press(screen.getByRole("button", { name: "Use my location" }));
    await waitFor(() => expect(screen.getByText(/permission was refused/)).toBeTruthy());
    await user.press(screen.getByRole("button", { name: "Type latitude and longitude instead" }));
    await user.type(screen.getByLabelText("Latitude"), "91");
    await user.type(screen.getByLabelText("Longitude"), "73.06");
    await user.press(screen.getByRole("button", { name: "Send request" }));
    expect(await screen.findByText("Enter a valid latitude and longitude.")).toBeTruthy();
    expect(created).toHaveLength(0);
    await user.clear(screen.getByLabelText("Latitude"));
    await user.type(screen.getByLabelText("Latitude"), "33.69");
    await user.press(screen.getByRole("button", { name: "Send request" }));
    await waitFor(() => expect(created).toHaveLength(1));
    expect(created[0]).toMatchObject({
      location: { latitude: 33.69, longitude: 73.06, accuracy_m: null, source: "manual" },
    });
  });

  it("says when location is switched off", async () => {
    await open(fakeLocation({ kind: "unavailable" }));
    await userEvent.setup().press(screen.getByRole("button", { name: "Use my location" }));
    await waitFor(() => expect(screen.getByText(/switched off/)).toBeTruthy());
  });

  it("lets the patient choose a doctor from those found, and sends that doctor and the doctor's gender", async () => {
    const data = emptyVisits();
    data.choices = [aChoice(), aChoice({ doctor_id: 22, name: "Dr. Hira Noor", home_visit_fee: null, is_demo: false })];
    const { created, searched } = await open(HERE, data);
    const user = userEvent.setup();
    await fill(user);
    await answerAll(user);
    await user.press(screen.getByRole("button", { name: "Use my location" }));
    await waitFor(() => expect(screen.getByText(/accurate to about 42 m/)).toBeTruthy());
    await user.press(screen.getByRole("radio", { name: "Female" }));
    await user.press(screen.getByRole("radio", { name: "I will choose" }));
    await user.press(screen.getByRole("button", { name: "Send request" }));
    expect(await screen.findByText("Find doctors and choose one, or use automatic matching.")).toBeTruthy();
    await user.press(screen.getByRole("button", { name: "Find doctors near me" }));
    await waitFor(() => expect(searched).toHaveLength(1));
    expect(searched[0]).toMatchObject({ doctor_gender: "female" });
    expect(await screen.findByText("Home visit fee PKR 3,500")).toBeTruthy();
    expect(screen.getByText("Home visit fee not set")).toBeTruthy();
    expect(screen.getAllByText("PMDC verified")).toHaveLength(2);
    expect(screen.getByText("demo")).toBeTruthy();
    await user.press(screen.getByRole("radio", { name: /Dr\. Hira Noor/ }));
    await user.press(screen.getByRole("button", { name: "Send request" }));
    await waitFor(() => expect(created).toHaveLength(1));
    expect(created[0]).toMatchObject({ mode: "choose", doctor_id: 22, doctor_gender: "female" });
  });

  it("throws away the doctors found once the request changes", async () => {
    await open();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("What is the problem?"), "Fever and body ache");
    await answerAll(user);
    await user.press(screen.getByRole("button", { name: "Use my location" }));
    await waitFor(() => expect(screen.getByText(/accurate to about 42 m/)).toBeTruthy());
    await user.press(screen.getByRole("radio", { name: "I will choose" }));
    await user.press(screen.getByRole("button", { name: "Find doctors near me" }));
    await screen.findByText("Dr. Sana Malik");
    await user.press(screen.getByRole("radio", { name: "Male" }));
    await waitFor(() => expect(screen.queryByText("Dr. Sana Malik")).toBeNull());
  });

  it("shows the server's words when the request is refused", async () => {
    const data = emptyVisits();
    data.limited = ["/home-visits/requests"];
    await open(HERE, data);
    const user = userEvent.setup();
    await fill(user);
    await answerAll(user);
    await user.press(screen.getByRole("button", { name: "Use my location" }));
    await waitFor(() => expect(screen.getByText(/accurate to about 42 m/)).toBeTruthy());
    await user.press(screen.getByRole("button", { name: "Send request" }));
    await waitFor(() => expect(screen.getByText("Too many requests. Try again in 30 seconds.")).toBeTruthy());
  });
});
