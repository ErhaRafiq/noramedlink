import { fireEvent, screen, userEvent, waitFor } from "@testing-library/react-native";

import { confirmDialogs } from "@/features/health/screens/screen-test-helpers";
import { fakePush } from "@/features/notifications/push";
import { memoryCacheStore, setCacheStore } from "@/lib/offline-cache";
import { fakeBiometrics } from "@/lib/biometrics";
import { fakeBackend, renderScreen, USER, WhenSignedIn } from "@/test-utils";
import { AccountScreen } from "./AccountScreen";

function Account() {
  return (
    <WhenSignedIn>
      <AccountScreen />
    </WhenSignedIn>
  );
}

const backend = () =>
  fakeBackend((_m, path) =>
    path === "/auth/me"
      ? { status: 200, body: USER }
      : path === "/auth/logout"
        ? { status: 200, body: {} }
        : { status: 404 },
  );
const stored = { access: "a", refresh: "r" };

describe("AccountScreen", () => {
  it("shows who is signed in and the role", async () => {
    await renderScreen(Account, backend(), { tokens: stored });
    await waitFor(() => expect(screen.getByText("Test Person")).toBeTruthy());
    expect(screen.getByText("test@example.com")).toBeTruthy();
    expect(screen.getByText("Patient")).toBeTruthy();
  });

  it("offers fingerprint or face unlock only when the phone has it", async () => {
    await renderScreen(Account, backend(), { tokens: stored, biometrics: fakeBiometrics({ available: false }) });
    await waitFor(() => expect(screen.getByText("Test Person")).toBeTruthy());
    expect(screen.queryByLabelText("Unlock with fingerprint or face")).toBeNull();
  });

  it("turns unlock on after a successful check", async () => {
    await renderScreen(Account, backend(), {
      tokens: stored,
      biometrics: fakeBiometrics({ available: true, enabled: false, succeeds: true }),
    });
    const toggle = await screen.findByLabelText("Unlock with fingerprint or face");
    expect(toggle.props.value).toBe(false);
    await fireEvent(toggle, "valueChange", true);
    // the switch is controlled by the session: it reads "on" once the check passed
    await waitFor(() => expect(screen.getByLabelText("Unlock with fingerprint or face").props.value).toBe(true));
  });

  it("says why when the check fails and leaves unlock off", async () => {
    await renderScreen(Account, backend(), {
      tokens: stored,
      biometrics: fakeBiometrics({ available: true, enabled: false, succeeds: false }),
    });
    const toggle = await screen.findByLabelText("Unlock with fingerprint or face");
    await fireEvent(toggle, "valueChange", true);
    await waitFor(() => expect(screen.getByText(/could not be turned on/)).toBeTruthy());
    expect(screen.getByLabelText("Unlock with fingerprint or face").props.value).toBe(false);
  });

  it("stops push notifications and deletes the offline copy of the record when the person signs out", async () => {
    const spy = confirmDialogs();
    const push = fakePush();
    const api = backend();
    const saved = memoryCacheStore('{"saved":"record copy"}');
    setCacheStore(saved);
    await renderScreen(Account, api, { tokens: stored, push });
    await userEvent.setup().press(await screen.findByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(push.calls).toContain("release"));
    await waitFor(() => expect(api.calls.some((c) => c.path === "/auth/logout")).toBe(true));
    await waitFor(() => expect(saved.text).toBeNull()); // the offline copy of the record goes too
    spy.mockRestore();
  });
});
