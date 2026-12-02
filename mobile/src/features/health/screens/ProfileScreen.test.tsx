import { fireEvent, screen, userEvent, waitFor } from "@testing-library/react-native";

import { emptyData } from "../test-backend";
import { ProfileScreen } from "./ProfileScreen";
import { calls, openPatientScreen } from "./screen-test-helpers";

describe("ProfileScreen", () => {
  it("shows the saved details and never the CNIC in full", async () => {
    await openPatientScreen(ProfileScreen, emptyData());
    await waitFor(() => expect(screen.getByLabelText("Full name").props.value).toBe("Test Person"));
    expect(screen.getByLabelText("Phone number").props.value).toBe("0300 1234567");
    expect(screen.getByLabelText("City").props.value).toBe("Islamabad");
    expect(screen.getByLabelText("Contact name").props.value).toBe("Sara");
    expect(screen.getByRole("button", { name: "B+", selected: true })).toBeTruthy();
    expect(screen.getByText(/CNIC: \*+-\*+67-1 \(never shown in full\)/)).toBeTruthy();
  });

  it("refuses an empty name, a short phone and a half-written emergency number, without calling the server", async () => {
    const backend = await openPatientScreen(ProfileScreen, emptyData());
    const user = userEvent.setup();
    await user.clear(await screen.findByLabelText("Full name"));
    await user.clear(screen.getByLabelText("Phone number"));
    await user.clear(screen.getByLabelText("Contact phone"));
    await user.type(screen.getByLabelText("Contact phone"), "123");
    await user.press(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByText("Enter your full name.")).toBeTruthy();
    expect(screen.getByText("Enter a phone number.")).toBeTruthy();
    expect(screen.getByText("Enter a full phone number, or leave it empty.")).toBeTruthy();
    expect(calls(backend, "PATCH", "/profile/account")).toHaveLength(0);
  });

  it("saves the account and the patient details, then says so", async () => {
    const backend = await openPatientScreen(ProfileScreen, emptyData());
    const user = userEvent.setup();
    await user.clear(await screen.findByLabelText("City"));
    await user.type(screen.getByLabelText("City"), "Rawalpindi");
    await user.press(screen.getByRole("button", { name: "O-" }));
    await user.press(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(calls(backend, "PUT", "/patient/profile")).toHaveLength(1));
    expect(calls(backend, "PATCH", "/profile/account")).toHaveLength(1);
    expect(calls(backend, "PUT", "/patient/profile")[0].body).toMatchObject({
      city: "Rawalpindi",
      blood_group: "O-",
      gender: "Female",
      date_of_birth: "1990-05-20",
    });
    await waitFor(() => expect(screen.getByText("Your details were saved.")).toBeTruthy());
  });

  it("switches the e-mail reminders and sends the choice", async () => {
    const backend = await openPatientScreen(ProfileScreen, emptyData());
    await fireEvent(await screen.findByLabelText("E-mail reminders"), "valueChange", false);
    await userEvent.setup().press(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(calls(backend, "PATCH", "/profile/account")).toHaveLength(1));
    expect(calls(backend, "PATCH", "/profile/account")[0].body).toMatchObject({ email_reminders: false });
  });

  it("shows the server's message when saving fails, and keeps what was typed", async () => {
    const data = emptyData();
    data.failing = ["/profile/account"];
    await openPatientScreen(ProfileScreen, data);
    const user = userEvent.setup();
    await user.clear(await screen.findByLabelText("City"));
    await user.type(screen.getByLabelText("City"), "Lahore");
    await user.press(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy(), { timeout: 8000 });
    expect(screen.getByLabelText("City").props.value).toBe("Lahore");
  });
});
