import { isApiError } from "./api/errors";

/** One sentence for a failed action: the server's own wording when there is one. */
export function errorText(error: unknown, fallback = "That did not work. Try again."): string {
  return isApiError(error) ? error.message : fallback;
}
