import type { ConfigContext, ExpoConfig } from "expo/config";

/**
 * App configuration. EAS sets APP_VARIANT per build profile (eas.json): "development", "preview" or "production".
 * Only non-production builds may talk to a plain-http server (a laptop on the local network); the production
 * build refuses cleartext traffic on both platforms.
 */
const variant = process.env.APP_VARIANT ?? "development";
const production = variant === "production";

/**
 * The Expo project's id. `eas init` prints it once the account is signed in; put it in EAS_PROJECT_ID (an EAS environment
 * variable or the shell) or paste it here. Until it is set the app still builds, but over-the-air updates and push
 * notifications are off, because both need it.
 */
const projectId = process.env.EAS_PROJECT_ID ?? "";

/** Android push needs Firebase's google-services.json; EAS provides it as a file variable named GOOGLE_SERVICES_JSON. */
const googleServicesFile = process.env.GOOGLE_SERVICES_JSON ?? "";

const BLUE = "#2563EB";
const IDENTIFIER = "com.noramedlink.app";

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: production ? "Nora MedLink" : `Nora MedLink (${variant})`,
  slug: "nora-medlink",
  owner: "irhaakhawajas-team",
  version: "1.0.0",
  orientation: "portrait",
  icon: "./assets/images/icon.png",
  scheme: "noramedlink",
  userInterfaceStyle: "automatic",
  runtimeVersion: { policy: "appVersion" },
  extra: { variant, ...(projectId ? { eas: { projectId } } : {}) }, // read at run time (https rule, push address)
  // Over-the-air updates for JavaScript-only changes, from the channel named in eas.json. Off until the project id is known.
  updates: projectId ? { url: `https://u.expo.dev/${projectId}`, enabled: true } : { enabled: false },
  ios: {
    bundleIdentifier: production ? IDENTIFIER : `${IDENTIFIER}.${variant}`,
    supportsTablet: false,
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      ...(production ? {} : { NSAppTransportSecurity: { NSAllowsLocalNetworking: true } }),
    },
  },
  android: {
    package: production ? IDENTIFIER : `${IDENTIFIER}.${variant}`,
    ...(googleServicesFile ? { googleServicesFile } : {}),
    adaptiveIcon: {
      backgroundColor: BLUE,
      foregroundImage: "./assets/images/android-icon-foreground.png",
      monochromeImage: "./assets/images/android-icon-monochrome.png",
    },
    predictiveBackGestureEnabled: false,
    // permissions the app never uses are refused even if a library asks for them
    blockedPermissions: [
      "android.permission.RECORD_AUDIO",
      "android.permission.SYSTEM_ALERT_WINDOW",
      "android.permission.WRITE_EXTERNAL_STORAGE",
    ],
    allowBackup: false, // the phone's cloud backup never copies the app's saved data
  },
  web: { bundler: "metro", output: "single", favicon: "./assets/images/favicon.png" },
  plugins: [
    "expo-router",
    [
      "expo-splash-screen",
      {
        backgroundColor: "#FFFFFF",
        dark: { backgroundColor: "#0F1115" },
        image: "./assets/images/splash-icon.png",
        imageWidth: 96,
      },
    ],
    ["expo-local-authentication", { faceIDPermission: "Nora MedLink uses Face ID to unlock the app." }],
    [
      "expo-image-picker",
      {
        photosPermission: "Nora MedLink needs your photos so you can upload a report.",
        cameraPermission: "Nora MedLink uses the camera so you can photograph a report.",
        microphonePermission: false,
      },
    ],
    [
      "expo-location",
      {
        locationWhenInUsePermission:
          "Nora MedLink uses your location only while you ask for a home visit, to find doctors near you.",
      },
    ],
    ["expo-notifications", { color: "#2563EB", defaultChannel: "medicine-reminders" }],
    ["expo-build-properties", { android: { usesCleartextTraffic: !production } }],
  ],
  experiments: { typedRoutes: true, reactCompiler: true },
});
