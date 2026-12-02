import { screen, userEvent, waitFor } from "@testing-library/react-native";

import { stub } from "@/features/health/screens/screen-test-helpers";
import { useRecordingFormData } from "@/test-utils";
import { fakePicker, type PickResult } from "../picker";
import { emptyReports } from "../test-backend";
import { MAX_UPLOAD_BYTES } from "../upload";
import { openReportScreen, reportCalls } from "./report-test-helpers";
import { UploadScreen } from "./UploadScreen";

const detail = { "reports/[id]": stub("REPORT-DETAIL") };
const photo = (over = {}): PickResult => ({
  kind: "picked",
  file: { uri: "file:///cache/blood.jpg", name: "blood.jpg", mimeType: "image/jpeg", size: 250 * 1024, ...over },
});

async function open(answers: Parameters<typeof fakePicker>[0], data = emptyReports()) {
  const opened = await openReportScreen(UploadScreen, data, { picker: fakePicker(answers), extraRoutes: detail });
  await screen.findByRole("button", { name: "Take a photo" });
  return { ...opened, user: userEvent.setup() };
}

describe("UploadScreen", () => {
  useRecordingFormData();

  it("explains what may be uploaded, and who can see it", async () => {
    await open({});
    expect(screen.getByText(/PDF, Word \(\.docx\), JPG, PNG, WebP, HEIC and TIFF files up to 10 MB/)).toBeTruthy();
    expect(screen.getByText(/Only you, and a doctor you give your one-time code/)).toBeTruthy();
  });

  it("cannot upload before a file is chosen", async () => {
    await open({});
    expect(screen.getByRole("button", { name: "Upload and read the report" })).toBeDisabled();
  });

  it.each([
    ["Take a photo", "camera"],
    ["Choose a photo", "library"],
    ["Choose a file", "document"],
  ] as const)("%s: shows the chosen file with its size", async (button, source) => {
    const { user } = await open({ [source]: photo() });
    await user.press(screen.getByRole("button", { name: button }));
    await waitFor(() => expect(screen.getByText("blood.jpg")).toBeTruthy());
    expect(screen.getByText("250 KB")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Upload and read the report" })).toBeEnabled();
  });

  it("says how to turn the camera on when it is refused, and keeps the other choices", async () => {
    const { user } = await open({ camera: { kind: "denied", what: "camera" } });
    await user.press(screen.getByRole("button", { name: "Take a photo" }));
    await waitFor(() => expect(screen.getByText(/Camera access is off/)).toBeTruthy());
    expect(screen.getByRole("button", { name: "Choose a file" })).toBeEnabled();
  });

  it("says when a file could not be opened, and does nothing when the person cancels", async () => {
    const { user } = await open({ library: { kind: "failed" } });
    await user.press(screen.getByRole("button", { name: "Choose a photo" }));
    await waitFor(() => expect(screen.getByText("That could not be opened. Try another file.")).toBeTruthy());
    await user.press(screen.getByRole("button", { name: "Take a photo" })); // the fake picker cancels
    expect(screen.queryByText("blood.jpg")).toBeNull();
  });

  it("refuses an unsupported file and a file that is too large, before any request", async () => {
    const { user, backend } = await open({
      document: { kind: "picked", file: { uri: "file:///x/run.exe", name: "run.exe", size: 100 } },
      library: photo({ size: MAX_UPLOAD_BYTES + 1 }),
    });
    await user.press(screen.getByRole("button", { name: "Choose a file" }));
    await waitFor(() => expect(screen.getByText(/not supported. Use PDF, Word/)).toBeTruthy());
    await user.press(screen.getByRole("button", { name: "Choose a photo" }));
    await waitFor(() => expect(screen.getByText(/too large. The limit is 10 MB/)).toBeTruthy());
    expect(reportCalls(backend, "POST", "/patient/reports/upload")).toHaveLength(0);
  });

  it("uploads with the title and department, then opens the new report", async () => {
    const { user, backend, uploads } = await open({ camera: photo() });
    await user.press(screen.getByRole("button", { name: "Take a photo" }));
    await screen.findByText("blood.jpg");
    await user.type(screen.getByLabelText("Title"), "Blood test, March");
    await user.press(await screen.findByRole("button", { name: "Blood tests" }));
    await user.press(screen.getByRole("button", { name: "Upload and read the report" }));
    await waitFor(() => expect(reportCalls(backend, "POST", "/patient/reports/upload")).toHaveLength(1));
    expect(uploads[0]).toEqual({
      file: { uri: "file:///cache/blood.jpg", name: "blood.jpg", type: "image/jpeg" },
      title: "Blood test, March",
      department: "blood",
    });
    await waitFor(() => expect(screen.getByText("REPORT-DETAIL")).toBeTruthy());
  });

  it("sends only the file when no details were given, and gives a camera photo an extension", async () => {
    const { user, uploads } = await open({ camera: photo({ name: "IMG_0042", mimeType: "image/jpeg" }) });
    await user.press(screen.getByRole("button", { name: "Take a photo" }));
    await screen.findByText("IMG_0042.jpg");
    await user.press(screen.getByRole("button", { name: "Upload and read the report" }));
    await waitFor(() => expect(uploads).toHaveLength(1));
    expect(Object.keys(uploads[0])).toEqual(["file"]);
    expect((uploads[0].file as { name: string }).name).toBe("IMG_0042.jpg");
  });

  it("opens a report that could not be read, so the person can fix it there", async () => {
    const { user } = await open({
      document: {
        kind: "picked",
        file: { uri: "file:///x/unreadable.pdf", name: "unreadable.pdf", mimeType: "application/pdf", size: 1000 },
      },
    });
    await user.press(screen.getByRole("button", { name: "Choose a file" }));
    await screen.findByText("unreadable.pdf");
    await user.press(screen.getByRole("button", { name: "Upload and read the report" }));
    await waitFor(() => expect(screen.getByText("REPORT-DETAIL")).toBeTruthy());
  });

  it("shows the server's words when the upload is refused, and keeps the file so the person can try again", async () => {
    const data = emptyReports();
    data.failing = ["/patient/reports/upload"];
    const { user } = await open({ camera: photo() }, data);
    await user.press(screen.getByRole("button", { name: "Take a photo" }));
    await screen.findByText("blood.jpg");
    await user.press(screen.getByRole("button", { name: "Upload and read the report" }));
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy(), { timeout: 8000 });
    expect(screen.getByText("blood.jpg")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Upload and read the report" })).toBeEnabled();
  });

  it("tells the person about the upload limit in the server's words", async () => {
    const data = emptyReports();
    data.limited = ["/patient/reports/upload"];
    const { user } = await open({ camera: photo() }, data);
    await user.press(screen.getByRole("button", { name: "Take a photo" }));
    await screen.findByText("blood.jpg");
    await user.press(screen.getByRole("button", { name: "Upload and read the report" }));
    await waitFor(() => expect(screen.getByText(/Try again in 30 seconds/)).toBeTruthy());
  });

  it("lets the person remove the chosen file", async () => {
    const { user } = await open({ camera: photo() });
    await user.press(screen.getByRole("button", { name: "Take a photo" }));
    await screen.findByText("blood.jpg");
    await user.press(screen.getByRole("button", { name: "Remove" }));
    expect(screen.queryByText("blood.jpg")).toBeNull();
    expect(screen.getByRole("button", { name: "Upload and read the report" })).toBeDisabled();
  });
});
