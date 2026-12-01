import { render, screen, userEvent, waitFor } from "@testing-library/react-native";
import { Text, Pressable } from "react-native";

import { memoryTokenStore } from "@/lib/api/token-store";
import { AppUnderTest, fakeBackend, tokenReply, USER } from "@/test-utils";
import { useSession } from "./session";

function Probe() {
  const { state, signIn, signOut, retry } = useSession();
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
});
