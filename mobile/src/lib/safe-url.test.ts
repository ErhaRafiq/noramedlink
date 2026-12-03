import { Linking } from "react-native";

import { dialLink, isSafeWebUrl, openWebUrl } from "./safe-url";

describe("isSafeWebUrl", () => {
  it.each(["https://meet.example.com/abc", "https://zoom.us/j/123?pwd=x", "  https://a.example/b  "])(
    "accepts %s",
    (url) => {
      expect(isSafeWebUrl(url)).toBe(true);
    },
  );
  it.each([
    "http://meet.example.com/abc",
    "javascript:alert(1)",
    "intent://scan/#Intent;scheme=zxing;end",
    "file:///etc/passwd",
    "tel:+923001234567",
    "https://trusted.example@evil.example/x",
    "https://user:pass@evil.example/x",
    "noramedlink://verify-email?token=x",
    "not a url",
    "",
    null,
    undefined,
  ])("refuses %s", (url) => {
    expect(isSafeWebUrl(url as string | null | undefined)).toBe(false);
  });
  it("accepts plain http only when told to (a development server)", () => {
    expect(isSafeWebUrl("http://192.168.1.5:8000/files/1", { allowHttp: true })).toBe(true);
    expect(isSafeWebUrl("ftp://x.example/", { allowHttp: true })).toBe(false);
  });
});

describe("openWebUrl", () => {
  it("opens a safe link, and opens nothing for an unsafe one", async () => {
    const open = jest.spyOn(Linking, "openURL").mockResolvedValue();
    expect(await openWebUrl("https://meet.example.com/abc")).toBe(true);
    expect(open).toHaveBeenCalledWith("https://meet.example.com/abc");
    open.mockClear();
    expect(await openWebUrl("javascript:alert(1)")).toBe(false);
    expect(await openWebUrl(null)).toBe(false);
    expect(open).not.toHaveBeenCalled();
    open.mockRestore();
  });
});

describe("dialLink", () => {
  it("keeps digits and a leading plus only", () => {
    expect(dialLink("0300 123-4567")).toBe("tel:03001234567");
    expect(dialLink("+92 (300) 1234567")).toBe("tel:+923001234567");
  });
  it("refuses what is not a number, so nothing else can ride in a tel: link", () => {
    expect(dialLink("abc")).toBeNull();
    expect(dialLink("123")).toBeNull();
    expect(dialLink("0300;DROP")).toBe("tel:0300");
  });
});
