import { screen, waitFor } from "@testing-library/react-native";

import { fakeBackend, renderScreen, USER } from "@/test-utils";
import { VerifyEmailScreen } from "./VerifyEmailScreen";

const TOKEN = "t".repeat(30);
const open = (
  backend: ReturnType<typeof fakeBackend>,
  query: string,
  tokens = null as { access: string; refresh: string } | null,
) => renderScreen(VerifyEmailScreen, backend, { route: "verify-email", initialUrl: `/verify-email${query}`, tokens });

describe("VerifyEmailScreen", () => {
  it("says so when the link has no code, and offers a way forward", async () => {
    const backend = fakeBackend(() => ({ status: 500 }));
    await open(backend, "");
    expect(screen.getByText("This link has no confirmation code. Open the link from the e-mail again.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign in to get a new link" })).toBeTruthy();
    expect(backend.calls).toHaveLength(0);
  });

  it("confirms the address with the code from the link, once", async () => {
    const backend = fakeBackend((_m, path) =>
      path === "/auth/verify-email"
        ? { status: 200, body: { message: "Your email address is confirmed." } }
        : { status: 404 },
    );
    await open(backend, `?token=${TOKEN}`);
    await waitFor(() => expect(screen.getByText("E-mail confirmed")).toBeTruthy());
    expect(screen.getByRole("button", { name: "Continue to sign in" })).toBeTruthy();
    expect(backend.calls.filter((call) => call.path === "/auth/verify-email")).toHaveLength(1);
    expect(backend.calls[0].body).toEqual({ token: TOKEN });
    expect(backend.calls[0].auth).toBeNull(); // works signed out
  });

  it("explains a link that was used or has expired", async () => {
    const backend = fakeBackend(() => ({
      status: 400,
      body: { detail: "This link has already been used or has expired. Sign in and ask for a new one." },
    }));
    await open(backend, `?token=${TOKEN}`);
    await waitFor(() => expect(screen.getByText("This link did not work")).toBeTruthy());
    expect(screen.getByText(/already been used or has expired/)).toBeTruthy();
  });

  it("when signed in, refreshes the account afterwards and offers to go on", async () => {
    let confirmed = false;
    const backend = fakeBackend((_m, path) => {
      if (path === "/auth/verify-email") {
        confirmed = true;
        return { status: 200, body: { message: "Your email address is confirmed." } };
      }
      return path === "/auth/me" ? { status: 200, body: { ...USER, is_email_verified: confirmed } } : { status: 404 };
    });
    await open(backend, `?token=${TOKEN}`, { access: "a", refresh: "r" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Continue" })).toBeTruthy());
    await waitFor(() =>
      expect(backend.calls.filter((call) => call.path === "/auth/me").length).toBeGreaterThanOrEqual(2),
    );
  });
});
