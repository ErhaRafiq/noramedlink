/** The settings that decide what a built app is allowed to do. Each is read from app.config.ts as a build would. */
type Config = {
  extra?: { variant?: string; eas?: { projectId?: string } };
  updates?: { url?: string; enabled?: boolean };
  ios?: { infoPlist?: Record<string, unknown> };
  android?: { allowBackup?: boolean; blockedPermissions?: string[]; googleServicesFile?: string };
  plugins?: unknown[];
};

function build(variant: string, projectId?: string): Config {
  const previous = process.env.APP_VARIANT;
  const previousProject = process.env.EAS_PROJECT_ID;
  process.env.APP_VARIANT = variant;
  if (projectId === undefined) delete process.env.EAS_PROJECT_ID;
  else process.env.EAS_PROJECT_ID = projectId;
  try {
    let result: Config = {};
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const make = require("../app.config").default as (c: { config: object }) => Config;
      result = make({ config: {} });
    });
    return result;
  } finally {
    if (previous === undefined) delete process.env.APP_VARIANT;
    else process.env.APP_VARIANT = previous;
    if (previousProject === undefined) delete process.env.EAS_PROJECT_ID;
    else process.env.EAS_PROJECT_ID = previousProject;
  }
}

describe("app.config.ts", () => {
  it("a production build refuses plain-http traffic on both phones", () => {
    const config = build("production");
    expect(config.extra?.variant).toBe("production");
    expect(config.ios?.infoPlist).not.toHaveProperty("NSAppTransportSecurity");
    const buildProps = (config.plugins ?? []).find((p) => Array.isArray(p) && p[0] === "expo-build-properties") as [
      string,
      { android: { usesCleartextTraffic: boolean } },
    ];
    expect(buildProps[1].android.usesCleartextTraffic).toBe(false);
  });

  it("a development build may talk to a laptop on the local network", () => {
    const buildProps = (build("development").plugins ?? []).find(
      (p) => Array.isArray(p) && p[0] === "expo-build-properties",
    ) as [string, { android: { usesCleartextTraffic: boolean } }];
    expect(buildProps[1].android.usesCleartextTraffic).toBe(true);
  });

  it.each(["development", "preview", "production"])(
    "the %s build keeps the app's data out of the phone's cloud backup",
    (variant) => {
      expect(build(variant).android?.allowBackup).toBe(false);
    },
  );

  it("refuses permissions the app never uses", () => {
    const blocked = build("production").android?.blockedPermissions ?? [];
    expect(blocked).toEqual(
      expect.arrayContaining(["android.permission.RECORD_AUDIO", "android.permission.SYSTEM_ALERT_WINDOW"]),
    );
  });

  it("asks for location only while the app is in use, with a reason in the person's words", () => {
    const plugins = build("production").plugins ?? [];
    const location = plugins.find((p) => Array.isArray(p) && p[0] === "expo-location") as [
      string,
      { locationWhenInUsePermission: string },
    ];
    expect(location[1].locationWhenInUsePermission).toMatch(/only while you ask for a home visit/);
    expect(Object.keys(location[1])).toEqual(["locationWhenInUsePermission"]); // no "always" or background location
  });

  it("has updates and the push address off until the Expo project id is known", () => {
    const config = build("production");
    expect(config.updates).toEqual({ enabled: false });
    expect(config.extra).not.toHaveProperty("eas");
  });

  it("turns over-the-air updates and the push address on once the project id is set", () => {
    const config = build("production", "11111111-2222-3333-4444-555555555555");
    expect(config.updates).toEqual({ url: "https://u.expo.dev/11111111-2222-3333-4444-555555555555", enabled: true });
    expect(config.extra?.eas?.projectId).toBe("11111111-2222-3333-4444-555555555555");
  });

  it("uses Firebase's push file only when EAS provides one", () => {
    expect(build("production").android).not.toHaveProperty("googleServicesFile");
    process.env.GOOGLE_SERVICES_JSON = "/tmp/google-services.json";
    try {
      expect(build("production").android?.googleServicesFile).toBe("/tmp/google-services.json");
    } finally {
      delete process.env.GOOGLE_SERVICES_JSON;
    }
  });
});
