import { readFileSync } from "fs";
import { join } from "path";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { checks, pngSize } = require("../scripts/preflight.cjs") as {
  checks: (
    config: object,
    env: Record<string, string | undefined>,
    files: object,
  ) => { name: string; status: string; detail: string }[];
  pngSize: (b: Buffer | null) => { width: number; height: number } | null;
};

const PROJECT = "11111111-2222-3333-4444-555555555555";
const eas = JSON.parse(readFileSync(join(__dirname, "..", "eas.json"), "utf8"));
const read = (p: string) => {
  try {
    return readFileSync(join(__dirname, "..", p));
  } catch {
    return null;
  }
};
const config = {
  name: "Nora MedLink",
  slug: "nora-medlink",
  owner: "irhaakhawajas-team",
  version: "1.0.0",
  icon: "./assets/images/icon.png",
  ios: { bundleIdentifier: "com.noramedlink.app", infoPlist: {} },
  android: {
    package: "com.noramedlink.app",
    allowBackup: false,
    blockedPermissions: ["android.permission.RECORD_AUDIO"],
    adaptiveIcon: { foregroundImage: "./assets/images/android-icon-foreground.png" },
  },
  extra: { eas: { projectId: PROJECT } },
  updates: { url: `https://u.expo.dev/${PROJECT}`, enabled: true },
  plugins: [
    ["expo-splash-screen", { image: "./assets/images/splash-icon.png" }],
    ["expo-local-authentication", { faceIDPermission: "x" }],
    ["expo-image-picker", { photosPermission: "x", cameraPermission: "x" }],
    ["expo-location", { locationWhenInUsePermission: "x" }],
    ["expo-build-properties", { android: { usesCleartextTraffic: false } }],
  ],
};
const readyEnv = {
  EXPO_PUBLIC_API_URL: "https://api.example.com",
  PRIVACY_POLICY_URL: "https://example.com/privacy",
  FCM_CONFIGURED: "1",
};
const status = (results: ReturnType<typeof checks>, name: string) => results.find((r) => r.name === name)?.status;

describe("release preflight", () => {
  it("says READY for every item when the project and the account are set up", () => {
    const results = checks(config, readyEnv, { eas, read });
    expect(results.filter((r) => r.status !== "READY")).toEqual([]);
  });

  it("names what only the account owner can supply, instead of passing it", () => {
    const results = checks({ ...config, extra: {}, updates: { enabled: false } }, {}, { eas, read });
    expect(status(results, "Expo project id")).toBe("NEEDS YOU");
    expect(status(results, "Server address (https)")).toBe("NEEDS YOU");
    expect(status(results, "Privacy policy page")).toBe("NEEDS YOU");
    expect(status(results, "Android push credentials")).toBe("NEEDS YOU");
    expect(status(results, "Updates channel")).toBe("NEEDS YOU");
  });

  it("fails a plain-http server address, a development identifier and an open backup", () => {
    const results = checks(
      {
        ...config,
        ios: { bundleIdentifier: "com.noramedlink.app.development", infoPlist: {} },
        android: { ...config.android, allowBackup: true },
      },
      { ...readyEnv, EXPO_PUBLIC_API_URL: "http://192.168.1.5:8000" },
      { eas, read },
    );
    expect(status(results, "Server address (https)")).toBe("FAILS");
    expect(status(results, "Bundle identifiers")).toBe("FAILS");
    expect(status(results, "Backup and permissions")).toBe("FAILS");
  });

  it("fails a missing icon and a wrong-sized one", () => {
    expect(
      status(
        checks({ ...config, icon: "./assets/images/nope.png" }, readyEnv, { eas, read }),
        "App icon (1024 x 1024)",
      ),
    ).toBe("FAILS");
    expect(
      status(
        checks({ ...config, icon: "./assets/images/favicon.png" }, readyEnv, { eas, read }),
        "App icon (1024 x 1024)",
      ),
    ).toBe("FAILS");
  });

  it("reads a PNG's size from its header, and refuses anything else", () => {
    expect(pngSize(read("assets/images/icon.png"))).toEqual({ width: 1024, height: 1024 });
    expect(pngSize(Buffer.from("not a png at all, just text........"))).toBeNull();
    expect(pngSize(null)).toBeNull();
  });

  it("the production profile has its own update channel and a production variant", () => {
    expect(eas.build.production.channel).toBe("production");
    expect(eas.build.production.env.APP_VARIANT).toBe("production");
    expect(eas.build.preview.channel).toBe("preview");
  });
});
