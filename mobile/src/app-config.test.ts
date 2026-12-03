/** The settings that decide what a built app is allowed to do. Each is read from app.config.ts as a build would. */
type Config = {
  extra?: { variant?: string };
  ios?: { infoPlist?: Record<string, unknown> };
  android?: { allowBackup?: boolean; blockedPermissions?: string[] };
  plugins?: unknown[];
};

function build(variant: string): Config {
  const previous = process.env.APP_VARIANT;
  process.env.APP_VARIANT = variant;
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
});
