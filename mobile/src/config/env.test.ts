import { readEnv } from "./env";

describe("readEnv", () => {
  it("accepts an http or https address and drops the trailing slash", () => {
    expect(readEnv({ EXPO_PUBLIC_API_URL: "http://192.168.1.10:8000/" })).toEqual({
      ok: true,
      env: { apiUrl: "http://192.168.1.10:8000" },
    });
    expect(readEnv({ EXPO_PUBLIC_API_URL: " https://api.example.com " })).toEqual({
      ok: true,
      env: { apiUrl: "https://api.example.com" },
    });
  });

  it.each([[undefined], [""], ["not a url"], ["ftp://host"], ["javascript:alert(1)"]])(
    "rejects %p with a clear problem",
    (value) => {
      const result = readEnv({ EXPO_PUBLIC_API_URL: value });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.problem).toContain("EXPO_PUBLIC_API_URL");
    },
  );

  it("lets a production build use https only, so health data never travels over a plain connection", () => {
    const refused = readEnv({ EXPO_PUBLIC_API_URL: "http://api.example.com" }, true);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.problem).toContain("https://");
    expect(readEnv({ EXPO_PUBLIC_API_URL: "https://api.example.com" }, true).ok).toBe(true);
    expect(readEnv({ EXPO_PUBLIC_API_URL: "http://192.168.1.10:8000" }, false).ok).toBe(true); // development
  });
});
