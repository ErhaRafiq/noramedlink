import { screen, userEvent, waitFor } from "@testing-library/react-native";

import { stub } from "@/features/health/screens/screen-test-helpers";
import { aReport, emptyReports } from "../test-backend";
import { openReportScreen, reportCalls } from "./report-test-helpers";
import { ReportsScreen } from "./ReportsScreen";

const detail = { "reports/[id]": stub("REPORT-DETAIL") };

describe("ReportsScreen", () => {
  it("invites the first upload when there are no reports", async () => {
    await openReportScreen(ReportsScreen, emptyReports());
    await waitFor(() => expect(screen.getByText("No reports yet")).toBeTruthy());
    expect(screen.getAllByRole("button", { name: "Upload a report" }).length).toBeGreaterThan(0);
  });

  it("lists reports with their department, date and status in words", async () => {
    const data = emptyReports();
    data.reports = [
      aReport({ id: 1, title: "Blood test", validation_status: "CAUTION" }),
      aReport({
        id: 2,
        title: "Chest scan",
        department_name: "Heart",
        department_slug: "heart",
        validation_status: "SAFE",
        ocr_status: "FAILED",
      }),
    ];
    await openReportScreen(ReportsScreen, data);
    await waitFor(() => expect(screen.getByText("Blood test")).toBeTruthy());
    expect(screen.getByText("Chest scan")).toBeTruthy();
    expect(screen.getByLabelText(/^Blood test\..*Caution/)).toBeTruthy();
    expect(screen.getByText("Could not be read")).toBeTruthy();
    expect(screen.getByText("2 reports")).toBeTruthy();
  });

  it("never describes a report with no alerts as safe", async () => {
    const data = emptyReports();
    data.reports = [aReport({ validation_status: "SAFE" })];
    await openReportScreen(ReportsScreen, data);
    await waitFor(() => expect(screen.getByText("No rule alerts")).toBeTruthy());
    expect(screen.queryByText(/\bsafe\b/i)).toBeNull();
  });

  it("opens a report", async () => {
    const data = emptyReports();
    data.reports = [aReport({ id: 7, title: "Liver panel" })];
    await openReportScreen(ReportsScreen, data, { extraRoutes: detail });
    await userEvent.setup().press(await screen.findByRole("button", { name: /^Liver panel/ }));
    await waitFor(() => expect(screen.getByText("REPORT-DETAIL")).toBeTruthy());
  });

  it("searches after typing pauses, on the server", async () => {
    const data = emptyReports();
    data.reports = [aReport({ id: 1, title: "Blood test" }), aReport({ id: 2, title: "Chest scan", summary: "clear" })];
    const { backend } = await openReportScreen(ReportsScreen, data);
    await screen.findByText("Blood test");
    await userEvent.setup().type(screen.getByLabelText("Search reports"), "chest");
    await waitFor(() => expect(screen.queryByText("Blood test")).toBeNull(), { timeout: 4000 });
    expect(screen.getByText("Chest scan")).toBeTruthy();
    expect(reportCalls(backend, "GET", "/patient/reports").length).toBeGreaterThanOrEqual(2);
  });

  it("filters by department and by status, and can clear the filters", async () => {
    const data = emptyReports();
    data.reports = [
      aReport({ id: 1, title: "Blood test", validation_status: "SAFE" }),
      aReport({
        id: 2,
        title: "Heart scan",
        department_name: "Heart",
        department_slug: "heart",
        validation_status: "HIGH_RISK",
      }),
    ];
    await openReportScreen(ReportsScreen, data);
    const user = userEvent.setup();
    await screen.findByText("Heart scan");
    await user.press(await screen.findByRole("button", { name: "Heart (1)" }));
    await waitFor(() => expect(screen.queryByText("Blood test")).toBeNull());
    await user.press(screen.getByRole("button", { name: "Heart (1)" })); // pressing it again clears it
    await waitFor(() => expect(screen.getByText("Blood test")).toBeTruthy());
    await user.press(screen.getByRole("button", { name: "High risk" }));
    await waitFor(() => expect(screen.queryByText("Blood test")).toBeNull());
    expect(screen.getByText("Heart scan")).toBeTruthy();
  });

  it("says nothing matched and offers to clear the filters", async () => {
    const data = emptyReports();
    data.reports = [aReport()];
    await openReportScreen(ReportsScreen, data);
    const user = userEvent.setup();
    await screen.findByText("Blood test, March");
    await user.press(screen.getByRole("button", { name: "Caution" }));
    await waitFor(() => expect(screen.getByText("No reports match")).toBeTruthy());
    await user.press(screen.getByRole("button", { name: "Clear filters" }));
    await waitFor(() => expect(screen.getByText("Blood test, March")).toBeTruthy());
  });

  it("loads the next page on request", async () => {
    const data = emptyReports();
    data.reports = Array.from({ length: 20 }, (_, i) =>
      aReport({ id: i + 1, title: `Report ${String(i + 1).padStart(2, "0")}` }),
    );
    await openReportScreen(ReportsScreen, data);
    await screen.findByText("Report 01");
    expect(screen.queryByText("Report 20")).toBeNull(); // the page size is 15
    await userEvent.setup().press(screen.getByRole("button", { name: "Show more" }));
    await waitFor(() => expect(screen.getByText("Report 20")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
  });

  it("shows the server's problem with a retry when the list cannot load", async () => {
    const data = emptyReports();
    data.failing = ["/patient/reports"];
    await openReportScreen(ReportsScreen, data);
    await waitFor(() => expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy(), { timeout: 8000 });
  });
});

describe("the health flags card on the reports screen", () => {
  it("says no rule alerts without saying the person is well", async () => {
    await openReportScreen(ReportsScreen, emptyReports());
    await waitFor(() => expect(screen.getByText(/No rule alerts in your reports/)).toBeTruthy());
    expect(screen.getByText(/only a doctor can say that/)).toBeTruthy();
  });

  it("warns about a high-risk report with the emergency number, and lists the flags", async () => {
    const data = emptyReports();
    data.reports = [aReport({ id: 3, title: "Blood test" })];
    data.flags = {
      reports: [
        {
          report_id: 3,
          report_title: "Blood test",
          upload_date: "2026-11-20T10:00:00Z",
          severity: "HIGH_RISK",
          messages: ["Your blood count is very low."],
        },
      ],
      high_risk_reports: 1,
      conditions_mentioned: [{ name: "anemia", plain: "low blood count", chronic: false, report_ids: [3] }],
    };
    await openReportScreen(ReportsScreen, data, { extraRoutes: detail });
    await waitFor(() => expect(screen.getByText("Needs prompt attention")).toBeTruthy());
    expect(screen.getByText(/call 1122/)).toBeTruthy();
    expect(screen.getByText("Your blood count is very low.")).toBeTruthy();
    expect(screen.getByText(/low blood count/)).toBeTruthy();
    expect(screen.getByText(/The app does not diagnose/)).toBeTruthy();
  });
});
