import { render, screen, userEvent, waitFor } from "@testing-library/react-native";
import { act } from "react";
import { AppState, Pressable, Text } from "react-native";

import { fakeBiometrics } from "@/lib/biometrics";

import { memoryTokenStore } from "@/lib/api/token-store";
import { AppUnderTest, fakeBackend, tokenReply, USER } from "@/test-utils";
import { useSession } from "./session";

function Probe() {
  const { state, signIn, signOut, retry, unlock, biometric, setBiometricEnabled } = useSession();
  return (
    <>
      <Text testID="status">{state.status}</Text>
      <Text testID="role">{state.status === "signedIn" ? state.user.role : "-"}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="sign in"
        onPress={() => signIn("a@b.co", "pw").catch(() => {})}
      />
      <Pressable accessibilityRole="button" accessibilityLabel="sign out" onPress={signOut} />
      <Pressable accessibilityRole="button" accessibilityLabel="retry" onPress={retry} />
      <Pressable accessibilityRole="button" accessibilityLabel="unlock" onPress={() => unlock()} />
      <Pressable accessibilityRole="button" accessibilityLabel="turn on" onPress={() => setBiometricEnabled(true)} />
      <Pressable accessibilityRole="button" accessibilityLabel="turn off" onPress={() => setBiometricEnabled(false)} />
      <Text testID="ended">{state.status === "signedOut" ? String(state.ended) : "-"}</Text>
      <Text testID="bio">{`${biometric.available}/${biometric.enabled}`}</Text>
    </>
  );
}

const status = () => screen.getByTestId("status").props.children;

describe("SessionProvider", () => {
  it("starts signed out when nothing is stored, without calling the server", async () => {
    const backend = fakeBackend(() => ({ status: 500 }));
    await render(
      <AppUnderTest backend={backend}>
        <Probe />
      </AppUnderTest>,
    );
    await waitFor(() => expect(status()).toBe("signedOut"));
    expect(backend.calls).toHaveLength(0);
  });

  it("restores a stored session and lower-cases the role", async () => {
    const backend = fakeBackend((_m, path) =>
      path === "/auth/me" ? { status: 200, body: { ...USER, role: "DOCTOR" } } : { status: 404 },
    );
    await render(
      <AppUnderTest backend={backend} tokens={{ access: "a", refresh: "r" }}>
        <Probe />
      </AppUnderTest>,
    );
    await waitFor(() => expect(status()).toBe("signedIn"));
    expect(screen.getByTestId("role").props.children).toBe("doctor");
  });

  it("signs out and forgets the tokens when the server refuses the stored session", async () => {
    const store = memoryTokenStore({ access: "a", refresh: "r" });
    const backend = fakeBackend(() => ({ status: 401, body: { detail: "Sign in again." } }));
    await render(
      <AppUnderTest backend={backend} store={store}>
        <Probe />
      </AppUnderTest>,
    );
    await waitFor(() => expect(status()).toBe("signedOut"));
    expect(await store.read()).toBeNull();
  });

  it("keeps the person signed in when the server cannot be reached at start, and recovers on retry", async () => {
    const store = memoryTokenStore({ access: "a", refresh: "r" });
    let up = false;
    const backend = fakeBackend((_m, path) => {
      if (!up) throw new TypeError("Network request failed");
      return path === "/auth/me" ? { status: 200, body: USER } : { status: 404 };
    });
    await render(
      <AppUnderTest backend={backend} store={store}>
        <Probe />
      </AppUnderTest>,
    );
    await waitFor(() => expect(status()).toBe("unavailable"));
    expect(await store.read()).toEqual({ access: "a", refresh: "r" }); // bad Wi-Fi never signs anyone out
    up = true;
    await userEvent.setup().press(screen.getByRole("button", { name: "retry" }));
    await waitFor(() => expect(status()).toBe("signedIn"));
  });

  it("signs in, then signs out: tokens are stored, then removed, and the server is told", async () => {
    const store = memoryTokenStore(null);
    const backend = fakeBackend((method, path) => {
      if (path === "/auth/login") return tokenReply();
      if (path === "/auth/logout") return { status: 200, body: { message: "Signed out." } };
      return { status: 404 };
    });
    await render(
      <AppUnderTest backend={backend} store={store}>
        <Probe />
      </AppUnderTest>,
    );
    await waitFor(() => expect(status()).toBe("signedOut"));
    const user = userEvent.setup();

    await user.press(screen.getByRole("button", { name: "sign in" }));
    await waitFor(() => expect(status()).toBe("signedIn"));
    expect(await store.read()).toEqual({ access: "A2", refresh: "R2" });

    await user.press(screen.getByRole("button", { name: "sign out" }));
    await waitFor(() => expect(status()).toBe("signedOut"));
    expect(await store.read()).toBeNull();
    const logout = backend.calls.find((call) => call.path === "/auth/logout");
    expect(logout?.body).toEqual({ refresh_token: "R2" });
  });

  describe("the session-ended flag", () => {
    it("is false when nobody was signed in", async () => {
      await render(
        <AppUnderTest backend={fakeBackend(() => ({ status: 500 }))}>
          <Probe />
        </AppUnderTest>,
      );
      await waitFor(() => expect(status()).toBe("signedOut"));
      expect(screen.getByTestId("ended").props.children).toBe("false");
    });

    it("is true when the server ended the session", async () => {
      await render(
        <AppUnderTest backend={fakeBackend(() => ({ status: 401, body: {} }))} tokens={{ access: "a", refresh: "r" }}>
          <Probe />
        </AppUnderTest>,
      );
      await waitFor(() => expect(status()).toBe("signedOut"));
      expect(screen.getByTestId("ended").props.children).toBe("true");
    });
  });

  describe("fingerprint or face unlock", () => {
    const signedInBackend = () =>
      fakeBackend((_m, path) =>
        path === "/auth/me"
          ? { status: 200, body: USER }
          : path === "/auth/logout"
            ? { status: 200, body: {} }
            : { status: 404 },
      );
    const stored = { access: "a", refresh: "r" };

    it("starts locked when it is on, and opens after a successful check", async () => {
      const bio = fakeBiometrics({ available: true, enabled: true, succeeds: true });
      await render(
        <AppUnderTest backend={signedInBackend()} tokens={stored} biometrics={bio}>
          <Probe />
        </AppUnderTest>,
      );
      await waitFor(() => expect(status()).toBe("locked"));
      await userEvent.setup().press(screen.getByRole("button", { name: "unlock" }));
      await waitFor(() => expect(status()).toBe("signedIn"));
    });

    it("stays locked when the check fails", async () => {
      const bio = fakeBiometrics({ available: true, enabled: true, succeeds: false });
      await render(
        <AppUnderTest backend={signedInBackend()} tokens={stored} biometrics={bio}>
          <Probe />
        </AppUnderTest>,
      );
      await waitFor(() => expect(status()).toBe("locked"));
      await userEvent.setup().press(screen.getByRole("button", { name: "unlock" }));
      expect(bio.prompts).toBe(1);
      expect(status()).toBe("locked");
    });

    it("does not lock when it is switched off, or when the phone has no fingerprint or face", async () => {
      await render(
        <AppUnderTest
          backend={signedInBackend()}
          tokens={stored}
          biometrics={fakeBiometrics({ available: true, enabled: false })}
        >
          <Probe />
        </AppUnderTest>,
      );
      await waitFor(() => expect(status()).toBe("signedIn"));
    });

    it("does not lock when the phone has none, even if the setting was left on", async () => {
      await render(
        <AppUnderTest
          backend={signedInBackend()}
          tokens={stored}
          biometrics={fakeBiometrics({ available: false, enabled: true })}
        >
          <Probe />
        </AppUnderTest>,
      );
      await waitFor(() => expect(status()).toBe("signedIn"));
    });

    it("turns on only after one successful check, and not when the check fails", async () => {
      const failing = fakeBiometrics({ available: true, enabled: false, succeeds: false });
      await render(
        <AppUnderTest backend={signedInBackend()} tokens={stored} biometrics={failing}>
          <Probe />
        </AppUnderTest>,
      );
      await waitFor(() => expect(status()).toBe("signedIn"));
      await waitFor(() => expect(screen.getByTestId("bio").props.children).toBe("true/false"));
      await userEvent.setup().press(screen.getByRole("button", { name: "turn on" }));
      expect(screen.getByTestId("bio").props.children).toBe("true/false");
    });

    it("turns on after a successful check and off again", async () => {
      const bio = fakeBiometrics({ available: true, enabled: false, succeeds: true });
      await render(
        <AppUnderTest backend={signedInBackend()} tokens={stored} biometrics={bio}>
          <Probe />
        </AppUnderTest>,
      );
      await waitFor(() => expect(status()).toBe("signedIn"));
      const user = userEvent.setup();
      await waitFor(() => expect(screen.getByTestId("bio").props.children).toBe("true/false"));
      await user.press(screen.getByRole("button", { name: "turn on" }));
      await waitFor(() => expect(screen.getByTestId("bio").props.children).toBe("true/true"));
      await user.press(screen.getByRole("button", { name: "turn off" }));
      await waitFor(() => expect(screen.getByTestId("bio").props.children).toBe("true/false"));
    });

    it("signing out turns it off, so the next person on this phone is not locked out by it", async () => {
      const bio = fakeBiometrics({ available: true, enabled: true, succeeds: true });
      await render(
        <AppUnderTest backend={signedInBackend()} tokens={stored} biometrics={bio}>
          <Probe />
        </AppUnderTest>,
      );
      await waitFor(() => expect(status()).toBe("locked"));
      await userEvent.setup().press(screen.getByRole("button", { name: "unlock" }));
      await waitFor(() => expect(status()).toBe("signedIn"));
      await userEvent.setup().press(screen.getByRole("button", { name: "sign out" }));
      await waitFor(() => expect(status()).toBe("signedOut"));
      expect(await bio.isEnabled()).toBe(false);
    });

    it("locks again when the app returns after a long time in the background, and not after a short one", async () => {
      let handler: (state: string) => void = () => {};
      jest.spyOn(AppState, "addEventListener").mockImplementation(((
        _event: string,
        listener: (state: string) => void,
      ) => {
        handler = listener;
        return { remove: () => {} };
      }) as never);
      const bio = fakeBiometrics({ available: true, enabled: true, succeeds: true });
      await render(
        <AppUnderTest backend={signedInBackend()} tokens={stored} biometrics={bio} lockAfterMs={5000}>
          <Probe />
        </AppUnderTest>,
      );
      await waitFor(() => expect(status()).toBe("locked"));
      await userEvent.setup().press(screen.getByRole("button", { name: "unlock" }));
      await waitFor(() => expect(status()).toBe("signedIn"));

      await act(async () => handler("background"));
      await act(async () => handler("active")); // straight back: no lock
      expect(status()).toBe("signedIn");

      await act(async () => handler("background"));
      const real = Date.now();
      const clock = jest.spyOn(Date, "now").mockReturnValue(real + 10_000); // ten seconds away, over the 5 s limit
      await act(async () => handler("active"));
      clock.mockRestore();
      await waitFor(() => expect(status()).toBe("locked"));
    });
  });

  it("asks the server again when the app returns and the e-mail was not confirmed yet", async () => {
    let handler: (state: string) => void = () => {};
    jest.spyOn(AppState, "addEventListener").mockImplementation(((
      _event: string,
      listener: (state: string) => void,
    ) => {
      handler = listener;
      return { remove: () => {} };
    }) as never);
    let confirmed = false;
    const backend = fakeBackend((_m, path) =>
      path === "/auth/me" ? { status: 200, body: { ...USER, is_email_verified: confirmed } } : { status: 404 },
    );
    await render(
      <AppUnderTest backend={backend} tokens={{ access: "a", refresh: "r" }}>
        <Probe />
      </AppUnderTest>,
    );
    await waitFor(() => expect(status()).toBe("signedIn"));
    const asked = () => backend.calls.filter((call) => call.path === "/auth/me").length;
    expect(asked()).toBe(1);
    confirmed = true;
    await act(async () => handler("background"));
    await act(async () => handler("active"));
    await waitFor(() => expect(asked()).toBe(2));
  });
});
