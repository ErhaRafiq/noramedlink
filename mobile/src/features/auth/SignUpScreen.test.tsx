import { screen, userEvent, waitFor } from "@testing-library/react-native";

import { fakeBackend, renderScreen, tokenReply } from "@/test-utils";
import { SignUpScreen } from "./SignUpScreen";

async function setup(handler: Parameters<typeof fakeBackend>[0]) {
  const backend = fakeBackend(handler);
  await renderScreen(SignUpScreen, backend);
  await waitFor(() => expect(screen.getByRole("button", { name: "Create account" })).toBeTruthy());
  return { backend, user: userEvent.setup() };
}

// The phone's own date picker, replaced by a button that picks 30 April 1995.
jest.mock("@react-native-community/datetimepicker", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- jest.mock factories run before imports
  const React = require("react");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Pressable, Text } = require("react-native");
  return {
    __esModule: true,
    default: ({ onChange }: { onChange: (event: { type: string }, date: Date) => void }) =>
      React.createElement(
        Pressable,
        {
          accessibilityRole: "button",
          accessibilityLabel: "Pick 30 April 1995",
          onPress: () => onChange({ type: "set" }, new Date(1995, 3, 30)),
        },
        React.createElement(Text, null, "pick"),
      ),
  };
});

const signups = (backend: ReturnType<typeof fakeBackend>) =>
  backend.calls.filter((call) => call.path === "/auth/signup");

async function fillCommon(user: ReturnType<typeof userEvent.setup>, email = "New.Person@Example.com") {
  await user.type(screen.getByLabelText("Full name"), "New Person");
  await user.type(screen.getByLabelText("Email"), email);
  await user.type(screen.getByLabelText("Phone number"), "0300 1234567");
  await user.type(screen.getByLabelText("Password"), "longenough");
  await user.type(screen.getByLabelText("Confirm password"), "longenough");
}

async function fillPatient(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("CNIC number"), "12345-1234567-1");
  await user.press(screen.getByRole("button", { name: /^Date of birth/ }));
  await user.press(screen.getByRole("button", { name: "Pick 30 April 1995" }));
  await user.press(screen.getByRole("radio", { name: "Female" }));
}

describe("SignUpScreen", () => {
  it("starts as a patient with the patient's fields, and a doctor gets the doctor's instead", async () => {
    const { user } = await setup(() => ({ status: 500 }));
    expect(screen.getByLabelText("CNIC number")).toBeTruthy();
    expect(screen.queryByLabelText("PMDC/PMC registration number")).toBeNull();
    await user.press(screen.getByRole("radio", { name: "Doctor" }));
    expect(screen.getByLabelText("PMDC/PMC registration number")).toBeTruthy();
    expect(screen.getByLabelText("Specialization")).toBeTruthy();
    expect(screen.queryByLabelText("CNIC number")).toBeNull();
    expect(screen.getByText(/administrator checks your registration/)).toBeTruthy();
  });

  it("shows what is wrong, field by field, and sends nothing", async () => {
    const { backend, user } = await setup(() => ({ status: 500 }));
    await user.press(screen.getByRole("button", { name: "Create account" }));
    expect(screen.getByText("Please fix the highlighted fields.")).toBeTruthy();
    expect(screen.getByText("Enter your full name.")).toBeTruthy();
    expect(screen.getByText("Enter a valid email address.")).toBeTruthy();
    expect(screen.getByText("Use 13 digits, for example 12345-1234567-1.")).toBeTruthy();
    expect(screen.getByText("Select an option.")).toBeTruthy();
    expect(signups(backend)).toHaveLength(0);
  });

  it("says when the passwords differ", async () => {
    const { backend, user } = await setup(() => ({ status: 500 }));
    await fillCommon(user);
    await user.clear(screen.getByLabelText("Confirm password"));
    await user.type(screen.getByLabelText("Confirm password"), "different1");
    await fillPatient(user);
    await user.press(screen.getByRole("button", { name: "Create account" }));
    expect(screen.getByText("Passwords do not match.")).toBeTruthy();
    expect(signups(backend)).toHaveLength(0);
  });

  it("creates a patient account: sends only the patient's fields, with the e-mail in lower case", async () => {
    const { backend, user } = await setup((_m, path) =>
      path === "/auth/signup" ? tokenReply("PATIENT") : { status: 404 },
    );
    await fillCommon(user);
    await fillPatient(user);
    await user.press(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(signups(backend)).toHaveLength(1));
    expect(signups(backend)[0].body).toEqual({
      role: "patient",
      full_name: "New Person",
      email: "new.person@example.com",
      password: "longenough",
      confirm_password: "longenough",
      phone: "0300 1234567",
      cnic: "12345-1234567-1",
      date_of_birth: "1995-04-30",
      gender: "female",
    });
  });

  it("writes a doctor's PMDC number in the register's form before sending it", async () => {
    const { backend, user } = await setup((_m, path) =>
      path === "/auth/signup" ? tokenReply("DOCTOR") : { status: 404 },
    );
    await user.press(screen.getByRole("radio", { name: "Doctor" }));
    await fillCommon(user, "doc@example.com");
    await user.type(screen.getByLabelText("PMDC/PMC registration number"), "pmdc no. 1815 ajk");
    await user.type(screen.getByLabelText("Specialization"), "Cardiology");
    await user.type(screen.getByLabelText("Hospital or clinic"), "City Hospital");
    await user.press(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(signups(backend)).toHaveLength(1));
    expect(signups(backend)[0].body).toMatchObject({
      role: "doctor",
      pmdc_number: "1815-AJK",
      specialization: "Cardiology",
    });
    expect(signups(backend)[0].body).not.toHaveProperty("cnic");
  });

  it("does not refuse a PMDC number for its form: any text is sent and the server decides", async () => {
    const { backend, user } = await setup(() => ({ status: 500 }));
    await user.press(screen.getByRole("radio", { name: "Doctor" }));
    await fillCommon(user, "doc@example.com");
    await user.type(screen.getByLabelText("PMDC/PMC registration number"), "12345");
    await user.type(screen.getByLabelText("Specialization"), "Cardiology");
    await user.type(screen.getByLabelText("Hospital or clinic"), "City Hospital");
    await user.press(screen.getByRole("button", { name: "Create account" }));
    expect(screen.queryByText(/not in a recognised form/)).toBeNull();
    expect(signups(backend)).toHaveLength(1);
  });

  it("refuses an e-mail that is already registered, in the server's words, and lets the person fix it", async () => {
    const { user } = await setup(() => ({ status: 409, body: { detail: "Email already registered" } }));
    await fillCommon(user);
    await fillPatient(user);
    await user.press(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(screen.getByText("Email already registered")).toBeTruthy());
    expect(screen.getByRole("button", { name: "Create account" })).toBeEnabled();
  });

  it("forgets a field's error as soon as the person edits that field", async () => {
    const { user } = await setup(() => ({ status: 500 }));
    await user.press(screen.getByRole("button", { name: "Create account" }));
    expect(screen.getByText("Enter your full name.")).toBeTruthy();
    await user.type(screen.getByLabelText("Full name"), "Ab");
    expect(screen.queryByText("Enter your full name.")).toBeNull();
  });
});
