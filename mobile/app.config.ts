import type { ConfigContext, ExpoConfig } from "expo/config";

/**
 * App configuration. EAS sets APP_VARIANT per build profile (eas.json): "development", "preview" or "production".
 * Only non-production builds may talk to a plain-http server (a laptop on the local network); the production
 * build refuses cleartext traffic on both platforms.
 */
const variant = process.env.APP_VARIANT ?? "development";
const production = variant === "production";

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
  extra: { variant }, // read at run time: a production build refuses a plain-http server address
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
