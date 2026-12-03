/**
 * The one place the app writes to the console. Only while developing: a release build writes nothing, so no request,
 * address or health detail can end up in a device log. Callers pass short messages that never hold a token, a body or a name.
 */
export function devWarn(message: string): void {
  if (__DEV__) {
    // eslint-disable-next-line no-console
    console.warn(message);
  }
}
