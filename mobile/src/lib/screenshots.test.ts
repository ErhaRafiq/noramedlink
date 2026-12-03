import { screenshotsAllowed } from "./screenshots";

describe("screenshotsAllowed", () => {
  it("is off unless a build was made with the opt-in", () => {
    expect(screenshotsAllowed(undefined, "preview")).toBe(false);
    expect(screenshotsAllowed("0", "preview")).toBe(false);
    expect(screenshotsAllowed("true", "preview")).toBe(false);
  });
  it("honours the opt-in in a development or preview build", () => {
    expect(screenshotsAllowed("1", "preview")).toBe(true);
    expect(screenshotsAllowed("1", "development")).toBe(true);
  });
  it("never allows screenshots in a production build, whatever is set", () => {
    expect(screenshotsAllowed("1", "production")).toBe(false);
  });
});
