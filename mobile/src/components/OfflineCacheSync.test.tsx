import { screen, waitFor } from "@testing-library/react-native";
import { useQuery } from "@tanstack/react-query";
import { Text } from "react-native";

import { CACHE_VERSION, memoryCacheStore, setCacheStore } from "@/lib/offline-cache";
import { fakeBackend, renderScreen, USER, WhenSignedIn } from "@/test-utils";
import { OfflineCacheSync } from "./OfflineCacheSync";

/** Shows the saved health record without ever asking the server: what an offline phone would do. */
function SavedRecord() {
  const record = useQuery<{ name: string }[]>({
    queryKey: ["health-record"],
    queryFn: () => new Promise(() => undefined),
    enabled: false,
  });
  return <Text>{record.data ? `saved: ${record.data[0].name}` : "nothing saved"}</Text>;
}
function Screen() {
  return (
    <WhenSignedIn>
      <OfflineCacheSync />
      <SavedRecord />
    </WhenSignedIn>
  );
}

const copy = (userId: number, savedAt = Date.now()) =>
  JSON.stringify({
    version: CACHE_VERSION,
    userId,
    savedAt,
    state: {
      mutations: [],
      queries: [
        {
          queryKey: ["health-record"],
          queryHash: '["health-record"]',
          state: {
            data: [{ name: "Penicillin" }],
            dataUpdateCount: 1,
            dataUpdatedAt: savedAt,
            error: null,
            errorUpdateCount: 0,
            errorUpdatedAt: 0,
            fetchFailureCount: 0,
            fetchFailureReason: null,
            fetchMeta: null,
            isInvalidated: false,
            status: "success",
            fetchStatus: "idle",
          },
        },
      ],
    },
  });

const backend = (role: string = USER.role) =>
  fakeBackend((_m, path) => (path === "/auth/me" ? { status: 200, body: { ...USER, role } } : { status: 404 }));
const tokens = { access: "a", refresh: "r" };

describe("OfflineCacheSync", () => {
  it("shows a patient's saved record without a connection", async () => {
    setCacheStore(memoryCacheStore(copy(USER.id)));
    await renderScreen(Screen, backend(), { tokens });
    await waitFor(() => expect(screen.getByText("saved: Penicillin")).toBeTruthy());
  });

  it("does not show a copy that belongs to someone else, and deletes it", async () => {
    const store = memoryCacheStore(copy(999));
    setCacheStore(store);
    await renderScreen(Screen, backend(), { tokens });
    await waitFor(() => expect(store.text).toBeNull());
    expect(screen.getByText("nothing saved")).toBeTruthy();
  });

  it("does nothing for a doctor: no patient data is kept on a doctor's phone", async () => {
    const store = memoryCacheStore(copy(USER.id));
    setCacheStore(store);
    await renderScreen(Screen, backend("DOCTOR"), { tokens });
    await waitFor(() => expect(screen.getByText("nothing saved")).toBeTruthy());
    expect(store.text).not.toBeNull(); // untouched: it was never read
  });
});
