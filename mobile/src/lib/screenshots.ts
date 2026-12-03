import Constants from "expo-constants";

/**
 * Health screens block screenshots. To take the store's screenshots a build can be made with EXPO_PUBLIC_ALLOW_SCREENSHOTS=1,
 * but only a development or preview build honours it: a production build always blocks them, whatever is set.
 */
export function screenshotsAllowed(
  flag: string | undefined = process.env.EXPO_PUBLIC_ALLOW_SCREENSHOTS,
  variant: string | undefined = (Constants.expoConfig?.extra as { variant?: string } | undefined)?.variant,
): boolean {
  return flag === "1" && variant !== "production";
}
