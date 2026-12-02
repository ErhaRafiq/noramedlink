// Runs only the live contract test (src/lib/api/live*.test.ts) in plain Node, so it uses Node's real fetch.
// Usage: LIVE_API_URL=http://127.0.0.1:8000 LIVE_EMAIL=... LIVE_PASSWORD=... npm run test:live
module.exports = {
  testEnvironment: "node",
  testMatch: ["**/live*.test.ts"],
  moduleNameMapper: { "^@/(.*)$": "<rootDir>/src/$1" },
  transform: { "\.[jt]sx?$": ["babel-jest", { presets: ["babel-preset-expo"] }] },
};
