import { useRecordingFormData, RecordingFormData } from "@/test-utils";
import { fileAddress } from "./api";
import { POSITION, readingLabel, summaryOrigin, validationLabel, warningText } from "./labels";
import {
  buildUploadForm,
  extensionOf,
  isImage,
  mimeFor,
  nameFor,
  sizeText,
  validateFile,
  MAX_UPLOAD_BYTES,
} from "./upload";

describe("validation wording", () => {
  it("never calls a report 'safe': no alerts only means no rule fired", () => {
    expect(validationLabel("SAFE").label).toBe("No rule alerts");
    for (const status of ["SAFE", "CAUTION", "HIGH_RISK", "NOT_VALIDATED", "anything", null, undefined]) {
      expect(validationLabel(status).label.toLowerCase()).not.toContain("safe");
    }
  });

  it("marks high risk as danger and caution as warning", () => {
    expect(validationLabel("HIGH_RISK")).toEqual({ label: "High risk", tone: "danger" });
    expect(validationLabel("caution")).toEqual({ label: "Caution", tone: "warning" });
    expect(validationLabel("nonsense").label).toBe("Not validated");
  });

  it("describes how well the text was read, in words", () => {
    expect(readingLabel("FAILED").label).toBe("Could not be read");
    expect(readingLabel("NEEDS_REVIEW").label).toBe("Please check the text");
    expect(readingLabel("SOMETHING_NEW").label).toBe("something new");
  });

  it("says who wrote a summary, and labels an AI one with its warning", () => {
    expect(summaryOrigin("gemini")).toMatchObject({ aiWritten: true, label: "AI-generated summary (Gemini)" });
    expect(summaryOrigin("gemini").note).toMatch(/can make mistakes/);
    expect(summaryOrigin("rule_based").aiWritten).toBe(false);
    expect(summaryOrigin(null).aiWritten).toBe(false);
    expect(summaryOrigin("unknown-ai").aiWritten).toBe(false);
  });

  it("prefers the everyday wording of an alert", () => {
    expect(warningText({ message: "Hb 6.1 g/dL critical", patient_message: "Your blood count is very low." })).toBe(
      "Your blood count is very low.",
    );
    expect(warningText({ message: "Hb 6.1 g/dL critical", patient_message: "  " })).toBe("Hb 6.1 g/dL critical");
  });

  it("has a label for every position a result can have", () => {
    for (const position of ["above", "below", "within", "unknown", "unreadable"])
      expect(POSITION[position].label).toBeTruthy();
  });
});

describe("what may be uploaded", () => {
  useRecordingFormData();

  it.each([["report.pdf"], ["scan.JPG"], ["photo.jpeg"], ["x.png"], ["x.webp"], ["x.heic"], ["x.tif"], ["notes.docx"]])(
    "accepts %s",
    (name) => {
      expect(validateFile({ uri: "file:///x", name, size: 1000 })).toBeNull();
    },
  );

  it.each([["virus.exe"], ["archive.zip"], ["noextension"], ["report.pdf.exe"], ["a.txt"]])(
    "refuses %s and lists what is allowed",
    (name) => {
      expect(validateFile({ uri: "file:///x", name, size: 1000 })).toContain("PDF, Word (.docx), JPG, PNG");
    },
  );

  it("refuses nothing chosen, an empty file and a file over the limit", () => {
    expect(validateFile(null)).toBe("Choose a report to upload.");
    expect(validateFile({ uri: "u", name: "a.pdf", size: 0 })).toBe("That file is empty.");
    expect(validateFile({ uri: "u", name: "a.pdf", size: MAX_UPLOAD_BYTES + 1 })).toContain("10 MB");
    expect(validateFile({ uri: "u", name: "a.pdf", size: MAX_UPLOAD_BYTES })).toBeNull();
  });

  it("accepts a file with no known size (some pickers do not say)", () => {
    expect(validateFile({ uri: "u", name: "a.pdf" })).toBeNull();
  });

  it("gives a camera photo with no extension the one its type says", () => {
    expect(nameFor({ uri: "u", name: "IMG_0042", mimeType: "image/jpeg" })).toBe("IMG_0042.jpg");
    expect(nameFor({ uri: "u", name: "scan.", mimeType: "image/png" })).toBe("scan.png");
    expect(validateFile({ uri: "u", name: "IMG_0042", mimeType: "image/jpeg", size: 500 })).toBeNull();
    expect(nameFor({ uri: "u", name: "keep.pdf", mimeType: "image/jpeg" })).toBe("keep.pdf");
  });

  it("chooses the type from the extension, not from a generic one the phone reports", () => {
    expect(mimeFor({ uri: "u", name: "r.pdf", mimeType: "application/octet-stream" })).toBe("application/pdf");
    expect(mimeFor({ uri: "u", name: "r.HEIC" })).toBe("image/heic");
    expect(extensionOf("a.b.c.PDF")).toBe("pdf");
    expect(isImage({ name: "r.png" })).toBe(true);
    expect(isImage({ name: "r.pdf" })).toBe(false);
  });

  it("builds the multipart body with the file and only the fields that were filled in", () => {
    const parts = (form: FormData) => (form as unknown as RecordingFormData).parts;
    const withBoth = parts(
      buildUploadForm(
        { uri: "file:///a.jpg", name: "a.jpg", mimeType: "image/jpeg" },
        { title: "  Blood test ", department: "heart" },
      ),
    );
    expect(withBoth.map(([key]) => key)).toEqual(["file", "title", "department"]);
    expect(withBoth[0][1]).toEqual({ uri: "file:///a.jpg", name: "a.jpg", type: "image/jpeg" });
    expect(withBoth[1][1]).toBe("Blood test");
    const bare = parts(buildUploadForm({ uri: "file:///a.pdf", name: "a.pdf" }, { title: " ", department: "" }));
    expect(bare.map(([key]) => key)).toEqual(["file"]);
  });

  it("writes sizes people can read", () => {
    expect(sizeText(500)).toBe("1 KB");
    expect(sizeText(250 * 1024)).toBe("250 KB");
    expect(sizeText(2.5 * 1024 * 1024)).toBe("2.5 MB");
    expect(sizeText(null)).toBe("");
  });
});

describe("file addresses", () => {
  it("makes the signed link a full address, and leaves embedded images alone", () => {
    expect(fileAddress("http://192.168.1.10:8000/", "files/7/lab/a.jpg?exp=1&uid=7&sig=ab")).toBe(
      "http://192.168.1.10:8000/files/7/lab/a.jpg?exp=1&uid=7&sig=ab",
    );
    expect(fileAddress("http://h:8000", "/files/x")).toBe("http://h:8000/files/x");
    expect(fileAddress("http://h", "data:image/png;base64,AAA")).toBe("data:image/png;base64,AAA");
    expect(fileAddress("http://h", "https://cdn.example.com/a.jpg")).toBe("https://cdn.example.com/a.jpg");
    expect(fileAddress("http://h", null)).toBeNull();
  });
});
