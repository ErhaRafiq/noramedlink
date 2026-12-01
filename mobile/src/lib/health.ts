export type BackendStatus = { reachable: true; service: string } | { reachable: false; reason: string };

/** Asks the backend's public /health endpoint, with a timeout. Phase 2 builds the full API client on top of fetch. */
export async function checkBackend(apiUrl: string, timeoutMs = 6000): Promise<BackendStatus> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${apiUrl}/health`, { signal: controller.signal });
    if (!response.ok) return { reachable: false, reason: `The server answered with status ${response.status}.` };
    const body = (await response.json()) as { service?: string };
    return { reachable: true, service: body.service ?? "Nora MedLink API" };
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "AbortError";
    return {
      reachable: false,
      reason: timedOut
        ? "The server did not answer in time."
        : "The server could not be reached. Check the address and the Wi-Fi.",
    };
  } finally {
    clearTimeout(timer);
  }
}
