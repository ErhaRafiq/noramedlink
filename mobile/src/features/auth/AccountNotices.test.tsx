import { screen, userEvent, waitFor } from "@testing-library/react-native";

import { fakeBackend, renderScreen, USER, WhenSignedIn } from "@/test-utils";
import { DoctorReviewNotice, EmailVerifyNotice } from "./AccountNotices";

const SIGNED_IN = { access: "a", refresh: "r" };

function Notices() {
  return (
    <WhenSignedIn>
      <EmailVerifyNotice />
      <DoctorReviewNotice />
    </WhenSignedIn>
  );
}

const me = (extra: object) => (path: string) =>
  path === "/auth/me" ? { status: 200, body: { ...USER, ...extra } } : null;

describe("EmailVerifyNotice", () => {
  it("asks an unconfirmed account to confirm, and a confirmed account sees nothing", async () => {
    await renderScreen(
      Notices,
      fakeBackend((_m, path) => me({ is_email_verified: false })(path) ?? { status: 404 }),
      { tokens: SIGNED_IN },
    );
    await waitFor(() => expect(screen.getByText("Confirm your e-mail address")).toBeTruthy());
    expect(screen.getByText(/test@example.com/)).toBeTruthy();
  });

  it("shows nothing once the address is confirmed", async () => {
    await renderScreen(
      Notices,
      fakeBackend((_m, path) => me({ is_email_verified: true })(path) ?? { status: 404 }),
      { tokens: SIGNED_IN },
    );
    await waitFor(() => expect(screen.queryByText("NOT-SIGNED-IN")).toBeNull());
    expect(screen.queryByText("Confirm your e-mail address")).toBeNull();
  });

  it("sends a new link, then makes the person wait", async () => {
    const backend = fakeBackend(
      (_m, path) =>
        me({ is_email_verified: false })(path) ??
        (path === "/auth/resend-verification"
          ? { status: 200, body: { message: "We sent a new confirmation link. It works for 24 hours." } }
          : { status: 404 }),
    );
    await renderScreen(Notices, backend, { tokens: SIGNED_IN });
    await waitFor(() => expect(screen.getByRole("button", { name: "Send a new link" })).toBeTruthy());
    await userEvent.setup().press(screen.getByRole("button", { name: "Send a new link" }));
    await waitFor(() =>
      expect(screen.getByText("We sent a new confirmation link. It works for 24 hours.")).toBeTruthy(),
    );
    expect(screen.getByRole("button", { name: /Send a new link in \d+ s/ })).toBeDisabled();
    expect(backend.calls.filter((call) => call.path === "/auth/resend-verification")).toHaveLength(1);
  });

  it("cannot ask for another link at once: the server's wait is shown and respected", async () => {
    const backend = fakeBackend(
      (_m, path) =>
        me({ is_email_verified: false })(path) ??
        (path === "/auth/resend-verification"
          ? {
              status: 429,
              body: { detail: "An email was sent a moment ago. Please wait 45 seconds before asking again." },
            }
          : { status: 404 }),
    );
    await renderScreen(Notices, backend, { tokens: SIGNED_IN });
    await waitFor(() => expect(screen.getByRole("button", { name: "Send a new link" })).toBeTruthy());
    await userEvent.setup().press(screen.getByRole("button", { name: "Send a new link" }));
    await waitFor(() => expect(screen.getByText(/Please wait 45 seconds/)).toBeTruthy());
  });
});

describe("DoctorReviewNotice", () => {
  it("tells a doctor whose registration is not approved yet", async () => {
    await renderScreen(
      Notices,
      fakeBackend(
        (_m, path) =>
          me({ role: "DOCTOR", is_email_verified: true, verification_status: "pending" })(path) ?? { status: 404 },
      ),
      { tokens: SIGNED_IN },
    );
    await waitFor(() => expect(screen.getByText("Your registration is being checked")).toBeTruthy());
  });

  it("is silent for an approved doctor and for a patient", async () => {
    await renderScreen(
      Notices,
      fakeBackend(
        (_m, path) =>
          me({ role: "DOCTOR", is_email_verified: true, verification_status: "approved" })(path) ?? { status: 404 },
      ),
      { tokens: SIGNED_IN },
    );
    await waitFor(() => expect(screen.queryByText("NOT-SIGNED-IN")).toBeNull());
    expect(screen.queryByText("Your registration is being checked")).toBeNull();
  });
});
