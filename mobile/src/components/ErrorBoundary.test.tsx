import { render, screen, userEvent } from "@testing-library/react-native";
import { Text } from "react-native";

import { installGlobalErrorHandler, reportError, setErrorSink, type ErrorReport } from "@/lib/report-error";
import { ErrorBoundary } from "./ErrorBoundary";

let broken = true;
function Bomb() {
  if (broken) throw new Error("secret detail: patient Sara Ahmed");
  return <Text>fine now</Text>;
}

describe("ErrorBoundary", () => {
  const reports: ErrorReport[] = [];
  beforeEach(() => {
    reports.length = 0;
    broken = true;
    setErrorSink((r) => reports.push(r));
    jest.spyOn(console, "error").mockImplementation(() => undefined); // React logs a caught render error; not our code
  });
  afterEach(() => jest.restoreAllMocks());

  it("shows a calm page without the error's details, and reports the error once", async () => {
    await render(
      <ErrorBoundary>
        <Bomb />
      </ErrorBoundary>,
    );
    expect(screen.getByText("Something went wrong")).toBeTruthy();
    expect(screen.queryByText(/Sara/)).toBeNull();
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({ name: "Error", where: "screen" });
  });

  it("lets the person try again", async () => {
    await render(
      <ErrorBoundary>
        <Bomb />
      </ErrorBoundary>,
    );
    broken = false;
    await userEvent.setup().press(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByText("fine now")).toBeTruthy();
  });
});

describe("reportError", () => {
  it("passes on a trimmed message, and never throws if the sink does", () => {
    const seen: ErrorReport[] = [];
    setErrorSink((r) => seen.push(r));
    reportError(new Error("x".repeat(500)), "test");
    expect(seen[0].message).toHaveLength(200);
    setErrorSink(() => {
      throw new Error("sink broke");
    });
    expect(() => reportError("plain text", "test")).not.toThrow();
  });
});

describe("installGlobalErrorHandler", () => {
  it("reports an uncaught error and then lets the previous handler run", () => {
    const seen: ErrorReport[] = [];
    setErrorSink((r) => seen.push(r));
    const previous = jest.fn();
    let installed: (e: unknown, fatal?: boolean) => void = () => undefined;
    installGlobalErrorHandler({ getGlobalHandler: () => previous, setGlobalHandler: (h) => (installed = h) });
    installed(new Error("boom"), true);
    expect(seen[0]).toMatchObject({ where: "fatal" });
    expect(previous).toHaveBeenCalledWith(expect.any(Error), true);
  });
  it("does nothing where there is no error handler (the web preview)", () => {
    expect(() => installGlobalErrorHandler(undefined)).not.toThrow();
  });
});
