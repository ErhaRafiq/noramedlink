import { dehydrate, hydrate, type QueryClient } from "@tanstack/react-query";
import { File, Paths } from "expo-file-system";

/**
 * A copy of the patient's own record, kept on the phone so it can still be read with no connection.
 *
 * What is kept: the profile, health record, weight and height, blood pressure and sugar, medicines and prescriptions. What
 * is never kept: reports and their text, anything a doctor sees about patients, notifications, appointments, payments.
 * Where: one file in the app's private cache folder (not in a backup, not readable by other apps, encrypted at rest by
 * the phone's own file encryption), written only for a signed-in patient. It is deleted when the person signs out or the
 * session ends, ignored when it belongs to someone else or is older than a day, and a locked app still needs the unlock.
 */
export type CacheStore = {
  read(): Promise<string | null>;
  write(text: string): Promise<void>;
  clear(): Promise<void>;
};

export const CACHE_VERSION = 1;
export const MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** How long after a change the copy is written. Tests shorten it. */
export const cacheTiming = { writeDelayMs: 2000 };

/** Query keys (their first part) that are kept. Everything else stays in memory only. */
const KEPT = new Set(["profile", "health-record", "body", "vitals", "medications", "prescriptions"]);

export function isKept(queryKey: readonly unknown[]): boolean {
  return typeof queryKey[0] === "string" && KEPT.has(queryKey[0]);
}

const deviceStore: CacheStore = {
  async read() {
    const file = new File(Paths.cache, "nora-record-cache.json");
    return file.exists ? await file.text() : null;
  },
  async write(text) {
    const file = new File(Paths.cache, "nora-record-cache.json");
    if (!file.exists) file.create();
    file.write(text);
  },
  async clear() {
    const file = new File(Paths.cache, "nora-record-cache.json");
    if (file.exists) file.delete();
  },
};

let store: CacheStore = deviceStore;
/** For tests. */
export function setCacheStore(next: CacheStore): void {
  store = next;
}

type Envelope = { version: number; userId: number; savedAt: number; state: ReturnType<typeof dehydrate> };

/** Deletes the saved copy. Never throws: signing out must not depend on it. */
export async function clearOfflineCache(): Promise<void> {
  try {
    await store.clear();
  } catch {
    // nothing more can be done; the copy is also ignored when it is old or someone else's
  }
}

export async function saveOfflineCache(client: QueryClient, userId: number, now = Date.now()): Promise<void> {
  const state = dehydrate(client, {
    shouldDehydrateQuery: (query) => query.state.status === "success" && isKept(query.queryKey),
  });
  try {
    if (state.queries.length === 0) await store.clear();
    else await store.write(JSON.stringify({ version: CACHE_VERSION, userId, savedAt: now, state } satisfies Envelope));
  } catch {
    // a full disk or a missing folder only means no offline copy
  }
}

/** Puts the saved copy back into the app's memory, if it is this person's, current, and whole. Returns whether it did. */
export async function restoreOfflineCache(client: QueryClient, userId: number, now = Date.now()): Promise<boolean> {
  try {
    const text = await store.read();
    if (!text) return false;
    const saved = JSON.parse(text) as Partial<Envelope>;
    const usable =
      saved.version === CACHE_VERSION &&
      saved.userId === userId &&
      typeof saved.savedAt === "number" &&
      now - saved.savedAt <= MAX_AGE_MS &&
      saved.savedAt <= now + 60_000 &&
      !!saved.state &&
      Array.isArray(saved.state.queries);
    if (!usable) {
      await clearOfflineCache();
      return false;
    }
    // only the kept kinds go back, whatever the file says
    saved.state!.queries = saved.state!.queries.filter((q) => isKept(q.queryKey));
    hydrate(client, saved.state!);
    return true;
  } catch {
    await clearOfflineCache();
    return false;
  }
}

/** Saves a little after the record changes (not on every change). Returns the function that stops watching. */
export function watchOfflineCache(client: QueryClient, userId: number): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const unsubscribe = client.getQueryCache().subscribe((event) => {
    if (!isKept(event.query.queryKey) || (event.type !== "updated" && event.type !== "removed")) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void saveOfflineCache(client, userId), cacheTiming.writeDelayMs);
  });
  return () => {
    if (timer) clearTimeout(timer);
    unsubscribe();
  };
}

/** For tests: a store that lives in memory. */
export function memoryCacheStore(initial: string | null = null): CacheStore & { text: string | null } {
  const mem = {
    text: initial,
    async read() {
      return mem.text;
    },
    async write(text: string) {
      mem.text = text;
    },
    async clear() {
      mem.text = null;
    },
  };
  return mem;
}
