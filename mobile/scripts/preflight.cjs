/**
 * Release preflight: `npm run preflight`. Reads the production configuration the way a build would and says, for each thing a
 * store build needs, whether it is READY, whether it NEEDS YOU (something only the account owner can supply), or FAILS
 * (something wrong in the project). It builds nothing and sends nothing. Exit code 1 when anything FAILS or NEEDS YOU.
 *
 *   EAS_PROJECT_ID=... EXPO_PUBLIC_API_URL=https://... npm run preflight
 */
const { execFileSync } = require("child_process");
const { readFileSync, existsSync } = require("fs");
const { join } = require("path");

const ROOT = join(__dirname, "..");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Width and height of a PNG from its header, or null. */
function pngSize(buffer) {
  if (!buffer || buffer.length < 24 || buffer.toString("ascii", 1, 4) !== "PNG") return null;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

/**
 * @param {object} config the resolved Expo config for the production variant
 * @param {Record<string,string|undefined>} env the environment the build will have
 * @param {{eas: any, read: (path: string) => Buffer | null}} files eas.json (parsed) and a reader for project files
 * @returns {{name: string, status: "READY"|"NEEDS YOU"|"FAILS", detail: string}[]}
 */
function checks(config, env, files) {
  const out = [];
  const add = (name, status, detail) => out.push({ name, status, detail });
  const android = config.android ?? {};
  const ios = config.ios ?? {};

  add(
    "App name and identity",
    config.name && config.slug === "nora-medlink" && config.owner ? "READY" : "FAILS",
    `${config.name} (${config.slug}), owner ${config.owner}`,
  );
  add(
    "Bundle identifiers",
    ios.bundleIdentifier === "com.noramedlink.app" && android.package === "com.noramedlink.app" ? "READY" : "FAILS",
    `iOS ${ios.bundleIdentifier}, Android ${android.package} (a production build uses the plain id)`,
  );
  add(
    "Version",
    /^\d+\.\d+\.\d+$/.test(config.version ?? "") ? "READY" : "FAILS",
    `${config.version} (the build number is raised by EAS on each production build)`,
  );

  const projectId = config.extra?.eas?.projectId;
  add(
    "Expo project id",
    projectId && UUID.test(projectId) ? "READY" : "NEEDS YOU",
    projectId
      ? projectId
      : "Run `eas login` and `eas init`, then set EAS_PROJECT_ID to the id it prints (push and updates need it)",
  );

  const api = (env.EXPO_PUBLIC_API_URL ?? "").trim();
  add(
    "Server address (https)",
    api.startsWith("https://") ? "READY" : api ? "FAILS" : "NEEDS YOU",
    api ? api : "Set EXPO_PUBLIC_API_URL to the hosted backend's https address as an EAS environment variable",
  );

  add(
    "Updates channel",
    config.updates?.enabled && config.updates?.url && files.eas?.build?.production?.channel === "production"
      ? "READY"
      : projectId
        ? "FAILS"
        : "NEEDS YOU",
    config.updates?.enabled
      ? `${config.updates.url}, channel ${files.eas?.build?.production?.channel}`
      : "Off until the project id is set",
  );

  for (const [label, path, want] of [
    ["App icon (1024 x 1024)", config.icon, 1024],
    [
      "Splash image",
      (config.plugins ?? []).find((p) => Array.isArray(p) && p[0] === "expo-splash-screen")?.[1]?.image,
      null,
    ],
    ["Android icon", android.adaptiveIcon?.foregroundImage, null],
  ]) {
    const size = path ? pngSize(files.read(path)) : null;
    const ok = size && (want === null || (size.width === want && size.height === want));
    add(
      label,
      ok ? "READY" : "FAILS",
      size ? `${size.width} x ${size.height}` : `${path ?? "not set"} is missing or is not a PNG`,
    );
  }

  const plugins = JSON.stringify(config.plugins ?? []);
  add(
    "Plain-http traffic refused",
    /"usesCleartextTraffic":false/.test(plugins) && !ios.infoPlist?.NSAppTransportSecurity ? "READY" : "FAILS",
    "production build: no cleartext on Android, no local-network exception on iOS",
  );
  add(
    "Backup and permissions",
    android.allowBackup === false && (android.blockedPermissions ?? []).includes("android.permission.RECORD_AUDIO")
      ? "READY"
      : "FAILS",
    "cloud backup off; microphone and draw-over-apps blocked",
  );
  add(
    "Permission texts",
    plugins.includes("locationWhenInUsePermission") &&
      plugins.includes("cameraPermission") &&
      plugins.includes("photosPermission") &&
      plugins.includes("faceIDPermission")
      ? "READY"
      : "FAILS",
    "location (while in use), camera, photos, Face ID each explain why",
  );
  add(
    "Privacy policy page",
    (env.PRIVACY_POLICY_URL ?? "").startsWith("https://") ? "READY" : "NEEDS YOU",
    env.PRIVACY_POLICY_URL ||
      "Deploy the website's /privacy page, then set PRIVACY_POLICY_URL to its address (both stores ask for it)",
  );
  add(
    "Android push credentials",
    env.FCM_CONFIGURED === "1" ? "READY" : "NEEDS YOU",
    "Upload the Firebase (FCM) credentials with `eas credentials`, then set FCM_CONFIGURED=1 to tick this off",
  );
  return out;
}

function main() {
  const env = { ...process.env, APP_VARIANT: "production" };
  let config;
  try {
    const json = execFileSync("npx", ["expo", "config", "--json"], {
      cwd: ROOT,
      env,
      encoding: "utf8",
      shell: process.platform === "win32",
    });
    config = JSON.parse(json.slice(json.indexOf("{")));
  } catch (error) {
    console.error("Could not read the Expo configuration:", error.message);
    process.exit(1);
  }
  const eas = JSON.parse(readFileSync(join(ROOT, "eas.json"), "utf8"));
  const read = (p) => (existsSync(join(ROOT, p)) ? readFileSync(join(ROOT, p)) : null);
  const results = checks(config, env, { eas, read });
  const width = Math.max(...results.map((r) => r.name.length));
  for (const r of results) console.log(`${r.status.padEnd(9)} ${r.name.padEnd(width)}  ${r.detail}`);
  const bad = results.filter((r) => r.status !== "READY");
  console.log(
    `\n${results.length - bad.length} of ${results.length} ready.${bad.length ? ` ${bad.length} still need attention.` : ""}`,
  );
  process.exit(bad.length ? 1 : 0);
}

module.exports = { checks, pngSize };
if (require.main === module) main();
