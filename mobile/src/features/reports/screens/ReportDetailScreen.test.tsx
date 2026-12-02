import { fireEvent, screen, userEvent, waitFor } from "@testing-library/react-native";
import * as WebBrowser from "expo-web-browser";

import { confirmDialogs, stub } from "@/features/health/screens/screen-test-helpers";
import { aReport, anExplanation, emptyReports, type ReportsData } from "../test-backend";
import { openReportScreen, reportCalls } from "./report-test-helpers";
import { ReportDetailScreen } from "./ReportDetailScreen";

jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn(async () => ({ type: "opened" })) }));

async function open(over: Parameters<typeof aReport>[0] = {}, data: ReportsData = emptyReports()) {
  data.reports = [aReport({ id: 1, ...over })];
  const opened = await openReportScreen(ReportDetailScreen, data, {
    route: "reports/[id]",
    initialUrl: "/reports/1",
    extraRoutes: { reports: stub("REPORT-LIST") },
  });
  await screen.findByText(data.reports[0].title);
  return { ...opened, data, user: userEvent.setup() };
}

describe("ReportDetailScreen", () => {
  it("shows the report's name, department, date and both statuses in words", async () => {
    await open({ validation_status: "CAUTION" });
    expect(screen.getByText("Blood tests · uploaded 20 Nov 2026")).toBeTruthy();
    expect(screen.getByText("Caution")).toBeTruthy();
    expect(screen.getByText("Read")).toBeTruthy();
    expect(screen.getByText("JPG · reading confidence 92%")).toBeTruthy();
  });

  it("says a summary built by fixed rules is not AI and not a diagnosis", async () => {
    await open();
    expect(screen.getByText("Summary built by fixed rules")).toBeTruthy();
    expect(screen.getByText(/not by AI. Advisory only; this is not a diagnosis/)).toBeTruthy();
  });

  it("labels an AI-written summary as AI, with a warning that it can be wrong", async () => {
    await open({ patient_summary: "Your blood tests are mostly fine.", patient_summary_source: "gemini" });
    expect(screen.getByText("AI-generated summary (Gemini)")).toBeTruthy();
    expect(screen.getByText("Your blood tests are mostly fine.")).toBeTruthy();
    expect(screen.getByText(/can make mistakes/)).toBeTruthy();
  });

  describe("what needs attention", () => {
    it("puts a high-risk alert first, in everyday words, with the emergency number", async () => {
      await open({
        validation_status: "HIGH_RISK",
        rule_warnings: [
          {
            code: "HB_CRITICAL",
            severity: "HIGH_RISK",
            message: "Hb 6.1 g/dL critical",
            patient_message: "Your blood count is very low.",
          },
        ],
      });
      expect(screen.getByText("Needs prompt attention from a doctor")).toBeTruthy();
      expect(screen.getByText(/Your blood count is very low\./)).toBeTruthy();
      expect(screen.getByText(/call 1122/)).toBeTruthy();
      expect(screen.queryByText(/Hb 6.1 g\/dL critical/)).toBeNull(); // the clinical wording is for the doctor
    });

    it("lists caution points to go over with a doctor", async () => {
      await open({
        validation_status: "CAUTION",
        rule_warnings: [{ code: "LDL", severity: "CAUTION", message: "LDL is above range" }],
      });
      expect(screen.getByText("Points to go over with your doctor")).toBeTruthy();
      expect(screen.getByText(/LDL is above range/)).toBeTruthy();
    });

    it("lists the conditions the report mentions without diagnosing", async () => {
      await open({ conditions_mentioned: [{ name: "diabetes mellitus", plain: "diabetes", chronic: true }] });
      expect(screen.getByText("Diabetes · long-term")).toBeTruthy();
      expect(screen.getByText(/The app does not diagnose/)).toBeTruthy();
    });

    it("shows no attention box when there is nothing to show", async () => {
      await open();
      expect(screen.queryByText("Needs prompt attention from a doctor")).toBeNull();
      expect(screen.queryByText("Points to go over with your doctor")).toBeNull();
    });
  });

  it("lists numbers the app was unsure it read correctly", async () => {
    await open({ structured_data_json: { uncertain_values: [{ text: "13.2", line: "Hemoglobin 13.2", score: 0.6 }] } });
    expect(screen.getByText("Numbers to double-check")).toBeTruthy();
    expect(screen.getByText("• 13.2 (Hemoglobin 13.2)")).toBeTruthy();
  });

  describe("a report that could not be read", () => {
    it("says so, offers to read it again, and shows the new reading", async () => {
      const { backend, user } = await open({
        ocr_status: "FAILED",
        extracted_text: null,
        summary: null,
        title: "Scan",
      });
      expect(screen.getByText("The report could not be read")).toBeTruthy();
      expect(screen.queryByText("Your report in simple words")).toBeNull(); // nothing to explain yet
      await user.press(screen.getByRole("button", { name: "Read it again" }));
      await waitFor(() => expect(reportCalls(backend, "POST", "/patient/reports/1/regenerate-ocr")).toHaveLength(1));
      await waitFor(() => expect(screen.queryByText("The report could not be read")).toBeNull());
    });

    it("asks the person to check text the app was unsure about", async () => {
      await open({ ocr_status: "NEEDS_REVIEW" });
      expect(screen.getByText(/The app was not sure about some of the text/)).toBeTruthy();
    });
  });

  describe("the report in simple words", () => {
    it("explains each result with where it sits, and warns that a program wrote it", async () => {
      await open();
      await waitFor(() => expect(screen.getByText("Your report in simple words")).toBeTruthy());
      await waitFor(() => expect(screen.getByText("Written by a computer program, not a doctor")).toBeTruthy());
      expect(screen.getByText("Hemoglobin")).toBeTruthy();
      expect(screen.getByText("Inside the usual range")).toBeTruthy();
      expect(screen.getByLabelText("Hemoglobin: 13.2 g/dL is inside the usual range of 12 to 16.")).toBeTruthy(); // the gauge, in words
      expect(screen.getByText("• Should I repeat this test?")).toBeTruthy();
    });

    it("shows an urgent result with its note", async () => {
      const data = emptyReports();
      const base = anExplanation();
      data.explanations[1] = anExplanation({
        attention: [{ text: "One result needs a doctor soon.", urgent: true }],
        results: [
          { ...base.results[0], position: "below", urgent: true, urgent_note: "This is very low. See a doctor today." },
        ],
      });
      await open({}, data);
      await waitFor(() => expect(screen.getByText("One result needs a doctor soon.")).toBeTruthy());
      expect(screen.getByText("This is very low. See a doctor today.")).toBeTruthy();
      expect(screen.getByText("Lower than the usual range")).toBeTruthy();
    });

    it("does not repeat an alert that the page already shows above", async () => {
      const data = emptyReports();
      data.explanations[1] = anExplanation({
        attention: [
          { text: "Your blood count is very low.", urgent: true },
          { text: "A different point only the explanation makes.", urgent: false },
        ],
      });
      await open(
        {
          rule_warnings: [
            {
              code: "HB",
              severity: "HIGH_RISK",
              message: "Hb critical",
              patient_message: "Your blood count is very low.",
            },
          ],
        },
        data,
      );
      await waitFor(() => expect(screen.getByText("A different point only the explanation makes.")).toBeTruthy());
      expect(screen.getAllByText(/Your blood count is very low\./)).toHaveLength(1);
    });

    it("shows the words used in the report only when asked", async () => {
      const { user } = await open();
      const toggle = await screen.findByRole("button", { name: "Words used in the report" });
      expect(screen.queryByText("Carries oxygen in the blood.")).toBeNull();
      await user.press(toggle);
      expect(screen.getByText("Carries oxygen in the blood.")).toBeTruthy();
    });

    it("keeps the rest of the page working when the explanation cannot be made", async () => {
      const data = emptyReports();
      data.failing = ["/patient/reports/1/explanation"];
      await open({}, data);
      await waitFor(() => expect(screen.getAllByRole("button", { name: "Try again" }).length).toBeGreaterThan(0), {
        timeout: 10000,
      });
      expect(screen.getByText("Summary built by fixed rules")).toBeTruthy();
    });

    it("offers no question box when the report could not be understood", async () => {
      const data = emptyReports();
      data.explanations[1] = anExplanation({
        readable: false,
        results: [],
        headline: "The text of this report could not be understood.",
      });
      await open({}, data);
      await waitFor(() => expect(screen.getByText("The text of this report could not be understood.")).toBeTruthy());
      expect(screen.queryByText("Ask about this report")).toBeNull();
    });
  });

  describe("asking about the report", () => {
    it("sends a suggested question, shows the answer and offers follow-ups", async () => {
      const { user, asked } = await open();
      await user.press(await screen.findByRole("button", { name: "What does hemoglobin do?" }));
      await waitFor(() => expect(screen.getByText("Hemoglobin carries oxygen in your blood.")).toBeTruthy());
      expect(asked[0]).toEqual({ question: "What does hemoglobin do?", history: [] });
      expect(screen.getByRole("button", { name: "What is a normal level?" })).toBeTruthy(); // the follow-up
    });

    it("sends the earlier turns with the next question, so the answer has context", async () => {
      const { user, asked } = await open();
      await user.press(await screen.findByRole("button", { name: "What does hemoglobin do?" }));
      await screen.findByText("Hemoglobin carries oxygen in your blood.");
      await user.type(screen.getByLabelText("Your question"), "And what if it is low?");
      await user.press(screen.getByRole("button", { name: "Ask" }));
      await waitFor(() => expect(asked).toHaveLength(2));
      expect(asked[1].history).toEqual([
        { role: "patient", text: "What does hemoglobin do?" },
        { role: "assistant", text: "Hemoglobin carries oxygen in your blood." },
      ]);
    });

    it("cannot send a question that is too short", async () => {
      const { user } = await open();
      await screen.findByLabelText("Your question");
      expect(screen.getByRole("button", { name: "Ask" })).toBeDisabled();
      await user.type(screen.getByLabelText("Your question"), "hi");
      expect(screen.getByText("Write your question in a few words.")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Ask" })).toBeDisabled();
    });

    it("asks 'explain more' for one result, naming the result so the answer is about it", async () => {
      const { user, asked } = await open();
      await user.press(await screen.findByRole("button", { name: "Explain hemoglobin more" }));
      await waitFor(() => expect(asked).toHaveLength(1));
      expect(asked[0]).toMatchObject({ question: "Explain my Hemoglobin result in more detail", topic: "hemoglobin" });
    });

    it("shows the emergency notice when the answer says it may be urgent", async () => {
      const data = emptyReports();
      data.answer = { ...data.answer, answer: "Chest pain with these results needs urgent care.", emergency: true };
      const { user } = await open({}, data);
      await user.press(await screen.findByRole("button", { name: "What does hemoglobin do?" }));
      await waitFor(() => expect(screen.getByText("This may be urgent")).toBeTruthy());
      expect(screen.getByText(/call 1122/)).toBeTruthy();
    });

    it("says why when the question limit is reached, in the server's words", async () => {
      const data = emptyReports();
      data.limited = ["/patient/reports/1/ask"];
      const { user } = await open({}, data);
      await user.press(await screen.findByRole("button", { name: "What does hemoglobin do?" }));
      await waitFor(() => expect(screen.getByText(/Try again in 30 seconds/)).toBeTruthy());
    });
  });

  describe("the original file", () => {
    beforeEach(() => jest.mocked(WebBrowser.openBrowserAsync).mockClear());

    it("shows a picture for a photo, and opens the file with a fresh link", async () => {
      const { user, backend } = await open();
      expect(screen.getByLabelText("Uploaded file: Blood test, March")).toBeTruthy();
      await user.press(screen.getByRole("button", { name: "Open the original file" }));
      await waitFor(() => expect(WebBrowser.openBrowserAsync).toHaveBeenCalledTimes(1));
      expect(jest.mocked(WebBrowser.openBrowserAsync).mock.calls[0][0]).toBe(
        "http://api.test/files/7/blood/abc.jpg?exp=9999999999&uid=7&sig=ok",
      );
      expect(reportCalls(backend, "GET", "/patient/reports/1").length).toBeGreaterThanOrEqual(2); // the link was asked for again
    });

    it("shows no picture for a PDF, but still opens it", async () => {
      await open({
        file_type: "pdf",
        original_file_name: "blood.pdf",
        file_access_url: "files/7/blood/abc.pdf?exp=9999999999&uid=7&sig=ok",
      });
      expect(screen.queryByLabelText("Uploaded file: Blood test, March")).toBeNull();
      expect(screen.getByRole("button", { name: "Open the original file" })).toBeTruthy();
    });

    it("says when the file is not available", async () => {
      await open({ file_access_url: null });
      expect(screen.getByText("The original file is not available for this report.")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Open the original file" })).toBeNull();
    });
  });

  describe("the text of the report", () => {
    it("shows the text only when asked", async () => {
      const { user } = await open();
      expect(screen.queryByText("Hemoglobin 13.2 g/dL")).toBeNull();
      await user.press(screen.getByRole("button", { name: "Show the text" }));
      expect(screen.getByText("Hemoglobin 13.2 g/dL")).toBeTruthy();
    });

    it("lets the person correct the text, saves it, and marks the report as checked by them", async () => {
      const { user, backend } = await open();
      await user.press(screen.getByRole("button", { name: "Correct the text" }));
      expect(screen.getByText(/the summary and the explanation are rebuilt/)).toBeTruthy();
      await fireEvent.changeText(screen.getByLabelText("Report text"), "Hemoglobin 12.9 g/dL");
      await user.press(screen.getByRole("button", { name: "Save and read again" }));
      await waitFor(() => expect(reportCalls(backend, "PATCH", "/patient/reports/1")).toHaveLength(1));
      expect(reportCalls(backend, "PATCH", "/patient/reports/1")[0].body).toEqual({
        extracted_text: "Hemoglobin 12.9 g/dL",
      });
      await waitFor(() => expect(screen.getByText("Checked by you")).toBeTruthy());
    });

    it("offers to type the text when none was read", async () => {
      await open({ extracted_text: null, ocr_status: "FAILED" });
      expect(screen.getByText("No text was read from this file.")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Type the text yourself" })).toBeTruthy();
    });
  });

  describe("managing the report", () => {
    it("renames it and changes the department", async () => {
      const { user, backend } = await open();
      await user.press(screen.getByRole("button", { name: "Rename or change department" }));
      await fireEvent.changeText(screen.getByLabelText("Title"), "Blood test, April");
      await user.press(screen.getByRole("button", { name: "Heart" }));
      await user.press(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(reportCalls(backend, "PATCH", "/patient/reports/1")).toHaveLength(1));
      expect(reportCalls(backend, "PATCH", "/patient/reports/1")[0].body).toEqual({
        title: "Blood test, April",
        department: "heart",
      });
      await waitFor(() => expect(screen.getByText("Blood test, April")).toBeTruthy());
    });

    it("asks before deleting, deletes after the person agrees, and goes back to the list", async () => {
      const dialog = confirmDialogs();
      const { user, backend } = await open();
      await user.press(screen.getByRole("button", { name: "Delete this report" }));
      expect(dialog).toHaveBeenCalledWith(
        "Delete this report?",
        expect.stringContaining("cannot be undone"),
        expect.any(Array),
      );
      await waitFor(() => expect(reportCalls(backend, "DELETE", "/patient/reports/1")).toHaveLength(1));
      await waitFor(() => expect(screen.getByText("REPORT-LIST")).toBeTruthy());
      dialog.mockRestore();
    });
  });

  it("says the report was not found when it does not exist, instead of crashing", async () => {
    const data = emptyReports();
    await openReportScreen(ReportDetailScreen, data, { route: "reports/[id]", initialUrl: "/reports/999" });
    await waitFor(() => expect(screen.getByText("Report not found.")).toBeTruthy(), { timeout: 8000 });
  });
});
