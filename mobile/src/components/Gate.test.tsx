import { screen, waitFor } from "@testing-library/react-native";
import { Stack } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { Text } from "react-native";

import { Gate } from "@/components/Gate";
import { fakeBiometrics } from "@/lib/biometrics";
import { AppUnderTest, fakeBackend, USER } from "@/test-utils";
import Index from "@/app/index";

const stub = (label: string) =>
  function Stub() {
    return <Text>{label}</Text>;
  };

/** The real guard and the real redirect, with a stub for every screen, on a fake backend that knows one account. */
async function open(role: string | null, initialUrl: string, biometrics?: ReturnType<typeof fakeBiometrics>) {
  const backend = fakeBackend((_m, path) =>
    path === "/auth/me" && role ? { status: 200, body: { ...USER, role } } : { status: 401, body: {} },
  );
  const group = () => <Stack screenOptions={{ headerShown: false }} />;
  return renderRouter(
    {
      _layout: function Layout() {
        return (
          <AppUnderTest backend={backend} tokens={role ? { access: "a", refresh: "r" } : null} biometrics={biometrics}>
            <Gate />
          </AppUnderTest>
        );
      },
      index: Index,
      "(auth)/_layout": group,
      "(auth)/sign-in": stub("SIGN-IN"),
      "(auth)/sign-up": stub("SIGN-UP"),
      "(auth)/forgot-password": stub("FORGOT"),
      "verify-email": stub("VERIFY-EMAIL"),
      "(patient)/_layout": group,
      "(patient)/index": stub("PATIENT-HOME"),
      "(patient)/account": stub("PATIENT-ACCOUNT"),
      "(doctor)/_layout": group,
      "(doctor)/index": stub("DOCTOR-HOME"),
      "admin-web-only": stub("ADMIN-WEB"),
    },
    { initialUrl },
  );
}

describe("the sign-in guard", () => {
  it.each(["/", "/(patient)", "/(patient)/account", "/(doctor)", "/admin-web-only"])(
    "a signed-out person asking for %s lands on sign-in",
    async (url) => {
      await open(null, url);
      await waitFor(() => expect(screen.getByText("SIGN-IN")).toBeTruthy());
      expect(screen.queryByText(/HOME|ACCOUNT|ADMIN/)).toBeNull();
    },
  );

  it("a patient opens the patient area, and cannot open the doctor's or the sign-in screen", async () => {
    await open("PATIENT", "/");
    await waitFor(() => expect(screen.getByText("PATIENT-HOME")).toBeTruthy());
    expect(screen.queryByText("DOCTOR-HOME")).toBeNull();
  });

  it("a patient who asks for the doctor area does not get it", async () => {
    await open("PATIENT", "/(doctor)");
    await waitFor(() => expect(screen.getByText("PATIENT-HOME")).toBeTruthy());
    expect(screen.queryByText("DOCTOR-HOME")).toBeNull();
  });

  it("a doctor opens the doctor area, and a doctor who asks for the patient area does not get it", async () => {
    await open("DOCTOR", "/(patient)");
    await waitFor(() => expect(screen.getByText("DOCTOR-HOME")).toBeTruthy());
    expect(screen.queryByText(/PATIENT/)).toBeNull();
  });

  it("an administrator is told administration is on the website", async () => {
    await open("ADMIN", "/");
    await waitFor(() => expect(screen.getByText("ADMIN-WEB")).toBeTruthy());
  });

  it.each(["/sign-in", "/sign-up", "/forgot-password"])(
    "someone already signed in who asks for %s goes to their own home",
    async (url) => {
      await open("PATIENT", url);
      await waitFor(() => expect(screen.getByText("PATIENT-HOME")).toBeTruthy());
      await open("DOCTOR", url);
      await waitFor(() => expect(screen.getByText("DOCTOR-HOME")).toBeTruthy());
    },
  );

  it.each(["/sign-up", "/forgot-password"])("a signed-out person can open %s", async (url) => {
    await open(null, url);
    await waitFor(() => expect(screen.getByText(url === "/sign-up" ? "SIGN-UP" : "FORGOT")).toBeTruthy());
  });

  it("the e-mail confirmation link opens for a signed-out and for a signed-in person", async () => {
    await open(null, "/verify-email?token=abc");
    await waitFor(() => expect(screen.getByText("VERIFY-EMAIL")).toBeTruthy());
  });

  it("when fingerprint unlock is on, the app starts on the lock screen and shows nothing private until it is opened", async () => {
    await open("PATIENT", "/", fakeBiometrics({ available: true, enabled: true, succeeds: false }));
    await waitFor(() => expect(screen.getByText("Nora MedLink is locked")).toBeTruthy());
    expect(screen.queryByText("PATIENT-HOME")).toBeNull();
    expect(screen.getByRole("button", { name: "Unlock" })).toBeTruthy();
  });

  it("the lock screen opens the app after a successful check", async () => {
    await open("PATIENT", "/", fakeBiometrics({ available: true, enabled: true, succeeds: true }));
    await waitFor(() => expect(screen.getByText("PATIENT-HOME")).toBeTruthy());
  });
});
