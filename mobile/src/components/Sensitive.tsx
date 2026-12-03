import { usePreventScreenCapture } from "expo-screen-capture";

/**
 * While this is on screen the phone refuses screenshots and screen recordings (and hides the screen in the app switcher on
 * Android). Mounted by `<Screen sensitive>` for screens that show health or contact information.
 */
export function Sensitive() {
  usePreventScreenCapture("nora-sensitive");
  return null;
}
