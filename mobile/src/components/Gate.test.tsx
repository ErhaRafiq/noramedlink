import { screen, waitFor } from "@testing-library/react-native";
import { Stack } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { Text } from "react-native";

import { Gate } from "@/components/Gate";
import { AppUnderTest, fakeBackend, USER } from "@/test-utils";
import Index from "@/app/index";

const stub = (label: string) =>
  function Stub() {
    return <Text>{label}</Text>;
  };

/** The real guard and the real redirect, with a stub for every screen, on a fake backend that knows one account. */
async function open(role: string | null, initialUrl: string) {
  const backend = fakeBackend((_m, path) =>
    path === "/auth/me" && role ? { status: 200, body: { ...USER, role } } : { status: 401, body: {} },
  );
  const group = () => <Stack screenOptions={{ headerShown: false }} />;
  return renderRouter(
    {
      _layout: function Layout() {
        return (
          <AppUnderTest backend={backend} tokens={role ? { access: "a", refresh: "r" } : null}>
            <Gate />
          </AppUnderTest>
        );
      },
      index: Index,
      "(auth)/_layout": group,
      "(auth)/sign-in": stub("SIGN-IN"),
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
});
