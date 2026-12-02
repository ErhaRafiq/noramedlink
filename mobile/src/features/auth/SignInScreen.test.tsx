import { screen, userEvent, waitFor } from "@testing-library/react-native";

import { fakeBackend, renderScreen, tokenReply } from "@/test-utils";
import { SignInScreen } from "./SignInScreen";

async function setup(handler: Parameters<typeof fakeBackend>[0]) {
  const backend = fakeBackend(handler);
  await renderScreen(SignInScreen, backend);
  await waitFor(() => expect(screen.getByRole("button", { name: "Sign in" })).toBeTruthy());
  return { backend, user: userEvent.setup() };
}

const logins = (backend: ReturnType<typeof fakeBackend>) => backend.calls.filter((call) => call.path === "/auth/login");

describe("SignInScreen", () => {
  it("asks for both fields and sends nothing when they are empty", async () => {
    const { backend, user } = await setup(() => ({ status: 500 }));
    await user.press(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.getByText("Enter your e-mail address.")).toBeTruthy();
    expect(screen.getByText("Enter your password.")).toBeTruthy();
    expect(logins(backend)).toHaveLength(0);
  });

  it("rejects an address that is not an e-mail address before asking the server", async () => {
    const { backend, user } = await setup(() => ({ status: 500 }));
    await user.type(screen.getByLabelText("Email"), "not-an-email");
    await user.type(screen.getByLabelText("Password"), "secret");
    await user.press(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.getByText("Enter your e-mail address.")).toBeTruthy();
    expect(logins(backend)).toHaveLength(0);
  });

  it("shows the server's message for a wrong password and lets the person try again", async () => {
    const { backend, user } = await setup(() => ({ status: 401, body: { detail: "Invalid email or password." } }));
    await user.type(screen.getByLabelText("Email"), "  a@b.co ");
    await user.type(screen.getByLabelText("Password"), "wrong");
    await user.press(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(screen.getByText("Invalid email or password.")).toBeTruthy());
    expect(logins(backend)[0].body).toEqual({ email: "a@b.co", password: "wrong" }); // the address is trimmed
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled(); // and the form is usable again
  });

  it("explains a rate limit in the server's words", async () => {
    const { user } = await setup(() => ({
      status: 429,
      body: { detail: "Too many sign-in attempts. Try again in 30 seconds." },
    }));
    await user.type(screen.getByLabelText("Email"), "a@b.co");
    await user.type(screen.getByLabelText("Password"), "x");
    await user.press(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(screen.getByText(/Try again in 30 seconds/)).toBeTruthy());
  });

  it("does not send the sign-in twice when the button is pressed twice quickly", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const backend = fakeBackend((_m, path) => (path === "/auth/login" ? tokenReply() : { status: 404 }));
    const slowFetch = (async (...args: Parameters<typeof fetch>) => {
      await gate;
      return backend.fetchImpl(...args);
    }) as typeof fetch;
    await renderScreen(SignInScreen, { ...backend, fetchImpl: slowFetch });
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Email"), "a@b.co");
    await user.type(screen.getByLabelText("Password"), "secret");
    await user.press(screen.getByRole("button", { name: "Sign in" }));
    await user.press(screen.getByRole("button", { name: "Sign in" }));
    release();
    await waitFor(() => expect(logins(backend)).toHaveLength(1));
  });

  it("hides the password until asked", async () => {
    const { user } = await setup(() => ({ status: 500 }));
    expect(screen.getByLabelText("Password").props.secureTextEntry).toBe(true);
    await user.press(screen.getByRole("button", { name: "Show password" }));
    expect(screen.getByLabelText("Password").props.secureTextEntry).toBe(false);
    expect(screen.getByRole("button", { name: "Hide password" })).toBeTruthy();
  });

  it("links to sign-up and to the password reset", async () => {
    await setup(() => ({ status: 500 }));
    expect(screen.getByRole("link", { name: "Create an account" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Forgot your password?" })).toBeTruthy();
  });

  it("says the session ended when the server ended it, and not when the person simply opened the app", async () => {
    await setup(() => ({ status: 500 }));
    expect(screen.queryByText("Your session ended")).toBeNull();
  });
});

describe("SignInScreen after the session was ended by the server", () => {
  it("shows the session-ended notice", async () => {
    const backend = fakeBackend(() => ({ status: 401, body: { detail: "Sign in again." } }));
    await renderScreen(SignInScreen, backend, { tokens: { access: "a", refresh: "r" } });
    await waitFor(() => expect(screen.getByText("Your session ended")).toBeTruthy());
    expect(screen.getByText("Sign in again to continue.")).toBeTruthy();
  });
});
