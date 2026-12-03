import { QueryClient } from "@tanstack/react-query";

import {
  CACHE_VERSION,
  cacheTiming,
  clearOfflineCache,
  isKept,
  MAX_AGE_MS,
  memoryCacheStore,
  restoreOfflineCache,
  saveOfflineCache,
  setCacheStore,
  watchOfflineCache,
} from "./offline-cache";

const NOW = Date.parse("2026-12-01T10:00:00Z");
const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

function filled() {
  const c = client();
  c.setQueryData(["profile"], { account: { full_name: "Sara Ahmed" } });
  c.setQueryData(["health-record"], [{ name: "Penicillin" }]);
  c.setQueryData(["body", "summary"], { bmi: 22 });
  c.setQueryData(["vitals"], []);
  c.setQueryData(["medications"], [{ name: "Metformin" }]);
  // not kept: reports, doctor data, notifications, appointments
  c.setQueryData(["reports", "list"], [{ extracted_text: "lab values" }]);
  c.setQueryData(["doctor", "record", 7], [{ name: "someone else's allergy" }]);
  c.setQueryData(["notifications", "list"], []);
  c.setQueryData(["care", "appointments"], []);
  return c;
}

describe("offline cache", () => {
  let store: ReturnType<typeof memoryCacheStore>;
  beforeEach(() => {
    store = memoryCacheStore();
    setCacheStore(store);
  });

  it("keeps only the patient's own record, never reports or what a doctor sees", async () => {
    await saveOfflineCache(filled(), 7, NOW);
    const saved = JSON.parse(store.text!);
    const keys = saved.state.queries.map((q: { queryKey: unknown[] }) => q.queryKey[0]).sort();
    expect(keys).toEqual(["body", "health-record", "medications", "profile", "vitals"]);
    expect(store.text).not.toContain("lab values");
    expect(store.text).not.toContain("someone else");
  });

  it("does not keep a query that failed or is still loading", async () => {
    const c = client();
    c.setQueryData(["profile"], { ok: true });
    await c.prefetchQuery({ queryKey: ["vitals"], queryFn: () => Promise.reject(new Error("boom")) });
    await saveOfflineCache(c, 7, NOW);
    expect(JSON.parse(store.text!).state.queries.map((q: { queryKey: unknown[] }) => q.queryKey[0])).toEqual([
      "profile",
    ]);
  });

  it("puts the record back for the same person, so it can be read offline", async () => {
    await saveOfflineCache(filled(), 7, NOW);
    const fresh = client();
    expect(await restoreOfflineCache(fresh, 7, NOW + 3600_000)).toBe(true);
    expect(fresh.getQueryData(["health-record"])).toEqual([{ name: "Penicillin" }]);
    expect(fresh.getQueryData(["reports", "list"])).toBeUndefined();
  });

  it("ignores and deletes a copy that belongs to someone else", async () => {
    await saveOfflineCache(filled(), 7, NOW);
    const fresh = client();
    expect(await restoreOfflineCache(fresh, 8, NOW)).toBe(false);
    expect(fresh.getQueryData(["health-record"])).toBeUndefined();
    expect(store.text).toBeNull();
  });

  it("ignores and deletes a copy older than a day", async () => {
    await saveOfflineCache(filled(), 7, NOW);
    expect(await restoreOfflineCache(client(), 7, NOW + MAX_AGE_MS + 1)).toBe(false);
    expect(store.text).toBeNull();
  });

  it.each([
    ["not json"],
    [JSON.stringify({ version: 99 })],
    [JSON.stringify({ version: CACHE_VERSION, userId: 7 })],
    ["{}"],
  ])("ignores a damaged or unknown file (%s)", async (text) => {
    store.text = text;
    expect(await restoreOfflineCache(client(), 7, NOW)).toBe(false);
    expect(store.text).toBeNull();
  });

  it("restores only the kinds that are kept, even if the file holds more", async () => {
    store.text = JSON.stringify({
      version: CACHE_VERSION,
      userId: 7,
      savedAt: NOW,
      state: {
        mutations: [],
        queries: [
          {
            queryKey: ["profile"],
            queryHash: '["profile"]',
            state: {
              data: { a: 1 },
              dataUpdateCount: 1,
              dataUpdatedAt: NOW,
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
          {
            queryKey: ["reports", "one", 1],
            queryHash: '["reports","one",1]',
            state: {
              data: { text: "secret" },
              dataUpdateCount: 1,
              dataUpdatedAt: NOW,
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
    const fresh = client();
    expect(await restoreOfflineCache(fresh, 7, NOW)).toBe(true);
    expect(fresh.getQueryData(["profile"])).toEqual({ a: 1 });
    expect(fresh.getQueryData(["reports", "one", 1])).toBeUndefined();
  });

  it("is deleted on sign-out, and signing out does not fail if deleting does", async () => {
    await saveOfflineCache(filled(), 7, NOW);
    await clearOfflineCache();
    expect(store.text).toBeNull();
    setCacheStore({
      read: async () => null,
      write: async () => undefined,
      clear: async () => {
        throw new Error("disk");
      },
    });
    await expect(clearOfflineCache()).resolves.toBeUndefined();
  });

  it("saves a little after the record changes, not on every change", async () => {
    cacheTiming.writeDelayMs = 30;
    const c = client();
    const stop = watchOfflineCache(c, 7);
    c.setQueryData(["profile"], { a: 1 });
    c.setQueryData(["profile"], { a: 2 });
    c.setQueryData(["notifications", "list"], []); // not kept: no save of its own
    expect(store.text).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 150));
    const saved = JSON.parse(store.text!);
    expect(saved.state.queries).toHaveLength(1);
    expect(saved.state.queries[0].state.data).toEqual({ a: 2 });
    stop();
    cacheTiming.writeDelayMs = 2000;
  });

  it("knows which queries are kept", () => {
    expect(isKept(["profile"])).toBe(true);
    expect(isKept(["body", "history"])).toBe(true);
    expect(isKept(["reports", "list"])).toBe(false);
    expect(isKept(["doctor", "record", 1])).toBe(false);
    expect(isKept([])).toBe(false);
  });
});
