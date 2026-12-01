/**
 * Every failure of a request becomes an ApiError with a `kind` the screens can switch on and a `message` that is safe
 * to show to a person. The backend always answers errors as JSON with a `detail` that is either a sentence or, for
 * validation failures (422), a list of problems.
 */

export type ApiErrorKind =
  | "network" // no answer: offline, wrong address, server down
  | "timeout"
  | "unauthorized" // 401: the session is over
  | "forbidden" // 403
  | "notFound" // 404
  | "conflict" // 409
  | "validation" // 400 and 422
  | "rateLimited" // 429
  | "server"; // 5xx and anything unexpected

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number;
  /** Seconds to wait, from Retry-After, when kind is "rateLimited". */
  readonly retryAfter?: number;

  constructor(kind: ApiErrorKind, status: number, message: string, retryAfter?: number) {
    super(message);
    this.name = "ApiError";
    this.kind = kind;
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

export function isApiError(value: unknown): value is ApiError {
  return value instanceof ApiError;
}

const GENERIC: Record<ApiErrorKind, string> = {
  network: "The server could not be reached. Check your internet connection and try again.",
  timeout: "The server took too long to answer. Try again.",
  unauthorized: "Your session has ended. Sign in again.",
  forbidden: "You do not have access to this.",
  notFound: "That could not be found.",
  conflict: "That already exists.",
  validation: "Some of the details are not valid.",
  rateLimited: "Too many attempts. Wait a moment and try again.",
  server: "Something went wrong on our side. Try again in a moment.",
};

export function kindForStatus(status: number): ApiErrorKind {
  if (status === 401) return "unauthorized";
  if (status === 403) return "forbidden";
  if (status === 404) return "notFound";
  if (status === 409) return "conflict";
  if (status === 429) return "rateLimited";
  if (status >= 400 && status < 500) return "validation";
  return "server";
}

/** One readable sentence from whatever shape `detail` has. Never returns raw JSON or a stack trace. */
export function messageFromDetail(detail: unknown): string | null {
  if (typeof detail === "string" && detail.trim()) return detail.trim();
  if (Array.isArray(detail)) {
    const first = detail.find(
      (item) => item && typeof item === "object" && typeof (item as { msg?: unknown }).msg === "string",
    ) as { msg: string; loc?: unknown[] } | undefined;
    if (first) {
      const text = first.msg.replace(/^Value error,\s*/i, "");
      const field = Array.isArray(first.loc) ? String(first.loc[first.loc.length - 1] ?? "") : "";
      return field && !/^\d+$/.test(field) && !text.toLowerCase().includes(field.toLowerCase())
        ? `${field.replace(/_/g, " ")}: ${text}`
        : text;
    }
  }
  return null;
}

export function errorFromResponse(status: number, body: unknown, retryAfterHeader?: string | null): ApiError {
  const kind = kindForStatus(status);
  const detail = body && typeof body === "object" ? (body as { detail?: unknown }).detail : undefined;
  const message = (kind === "server" ? null : messageFromDetail(detail)) ?? GENERIC[kind];
  const retry = retryAfterHeader ? Number.parseInt(retryAfterHeader, 10) : NaN;
  return new ApiError(kind, status, message, Number.isFinite(retry) ? retry : undefined);
}

export function networkError(timedOut: boolean): ApiError {
  return new ApiError(timedOut ? "timeout" : "network", 0, GENERIC[timedOut ? "timeout" : "network"]);
}
