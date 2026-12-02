import { screen, userEvent, waitFor } from "@testing-library/react-native";

import { fakeBackend, renderScreen } from "@/test-utils";
import { ForgotPasswordScreen } from "./ForgotPasswordScreen";

const SAME_ANSWER = "If that email has an account, we sent a 6-digit code to it. It works for 10 minutes.";

async function setup(handler: Parameters<typeof fakeBackend>[0]) {
  const backend = fakeBackend(handler);
  await renderScreen(ForgotPasswordScreen, backend);
  await waitFor(() => expect(screen.getByRole("button", { name: "Send me a code" })).toBeTruthy());
  return { backend, user: userEvent.setup() };
}

async function toCodeStep(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Email"), "someone@example.com");
  await user.press(screen.getByRole("button", { name: "Send me a code" }));
  await waitFor(() => expect(screen.getByLabelText("6-digit code")).toBeTruthy());
}

describe("ForgotPasswordScreen", () => {
  it("asks for a valid address before calling the server", async () => {
    const { backend, user } = await setup(() => ({ status: 500 }));
    await user.type(screen.getByLabelText("Email"), "nope");
    await user.press(screen.getByRole("button", { name: "Send me a code" }));
    expect(screen.getByText("Enter the e-mail address of your account.")).toBeTruthy();
    expect(backend.calls).toHaveLength(0);
  });

  it("gives the same answer and moves on, so it cannot reveal who has an account", async () => {
    const { backend, user } = await setup(() => ({ status: 202, body: { message: SAME_ANSWER } }));
    await toCodeStep(user);
    expect(screen.getByText(new RegExp("we sent a 6-digit code"))).toBeTruthy();
    expect(backend.calls[0].body).toEqual({ email: "someone@example.com" });
  });

  it("checks the code step's form before calling the server", async () => {
    const { backend, user } = await setup(() => ({ status: 202, body: { message: SAME_ANSWER } }));
    await toCodeStep(user);
    await user.type(screen.getByLabelText("6-digit code"), "12ab");
    await user.press(screen.getByRole("button", { name: "Change password" }));
    expect(screen.getByText("Enter the 6 digits from the email.")).toBeTruthy();
    expect(screen.getByText("Use at least 8 characters.")).toBeTruthy();
    expect(backend.calls.filter((call) => call.path === "/auth/reset-password")).toHaveLength(0);
  });

  it("refuses a wrong code in the server's plain words", async () => {
    const { user } = await setup((_m, path) =>
      path === "/auth/forgot-password"
        ? { status: 202, body: { message: SAME_ANSWER } }
        : {
            status: 400,
            body: {
              detail: "That code is not right, or it has expired. Check the latest email or ask for a new code.",
            },
          },
    );
    await toCodeStep(user);
    await user.type(screen.getByLabelText("6-digit code"), "123456");
    await user.type(screen.getByLabelText("New password"), "longenough");
    await user.type(screen.getByLabelText("Confirm new password"), "longenough");
    await user.press(screen.getByRole("button", { name: "Change password" }));
    await waitFor(() => expect(screen.getByText(/That code is not right/)).toBeTruthy());
  });

  it("changes the password with the right code and says the person was signed out everywhere", async () => {
    const { backend, user } = await setup((_m, path) =>
      path === "/auth/forgot-password"
        ? { status: 202, body: { message: SAME_ANSWER } }
        : { status: 200, body: { message: "Your password was changed." } },
    );
    await toCodeStep(user);
    await user.type(screen.getByLabelText("6-digit code"), "123456");
    await user.type(screen.getByLabelText("New password"), "longenough");
    await user.type(screen.getByLabelText("Confirm new password"), "longenough");
    await user.press(screen.getByRole("button", { name: "Change password" }));
    await waitFor(() => expect(screen.getByText("Your password was changed")).toBeTruthy());
    expect(backend.calls.find((call) => call.path === "/auth/reset-password")?.body).toEqual({
      email: "someone@example.com",
      code: "123456",
      new_password: "longenough",
      confirm_password: "longenough",
    });
    expect(screen.getByRole("button", { name: "Go to sign in" })).toBeTruthy();
  });

  it("makes the person wait before asking for another code", async () => {
    const { user } = await setup(() => ({ status: 202, body: { message: SAME_ANSWER } }));
    await toCodeStep(user);
    const again = screen.getByRole("button", { name: /Send a new code in \d+ s/ });
    expect(again).toBeDisabled();
  });

  it("shows the server's wait when it says too many requests", async () => {
    const { user } = await setup(() => ({
      status: 429,
      body: { detail: "Too many requests. Try again in 40 seconds." },
    }));
    await user.type(screen.getByLabelText("Email"), "someone@example.com");
    await user.press(screen.getByRole("button", { name: "Send me a code" }));
    await waitFor(() => expect(screen.getByText(/Try again in 40 seconds/)).toBeTruthy());
  });
});
