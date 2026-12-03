import { devWarn } from "./log";

/**
 * Where an unexpected error goes. The app ships with no outside crash service (that is a decision for the team: it sends
 * data to a third party). To add one, call `setErrorSink` once at start-up with a function that forwards the report.
 *
 * What is passed on is deliberately small: the error's name and a trimmed message, and where it was caught. Never a
 * request, a response, a token, or what was on screen.
 */
export type ErrorReport = { name: string; message: string; where: string };
export type ErrorSink = (report: ErrorReport) => void;

let sink: ErrorSink = (report) => devWarn(`[error] ${report.where}: ${report.name}`);

export function setErrorSink(next: ErrorSink): void {
  sink = next;
}

export function reportError(error: unknown, where: string): void {
  const e = error instanceof Error ? error : new Error(typeof error === "string" ? error : "Unknown error");
  try {
    sink({ name: e.name, message: e.message.slice(0, 200), where });
  } catch {
    // reporting must never be the thing that crashes the app
  }
}

type GlobalHandler = (error: unknown, isFatal?: boolean) => void;
type ErrorUtilsLike = { getGlobalHandler(): GlobalHandler; setGlobalHandler(handler: GlobalHandler): void };

/** Passes every uncaught error to the sink first, then to the handler that was there (which ends the app on a fatal one). */
export function installGlobalErrorHandler(
  utils: ErrorUtilsLike | undefined = (globalThis as { ErrorUtils?: ErrorUtilsLike }).ErrorUtils,
): void {
  if (!utils) return;
  const previous = utils.getGlobalHandler();
  utils.setGlobalHandler((error, isFatal) => {
    reportError(error, isFatal ? "fatal" : "uncaught");
    previous(error, isFatal);
  });
}
