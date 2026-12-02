/** What may be uploaded, mirrored from the backend (services/file_service.py), which checks again. */

export const MAX_UPLOAD_MB = 10;
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;

const TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
  tif: "image/tiff",
  tiff: "image/tiff",
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

export const ALLOWED_TEXT = "PDF, Word (.docx), JPG, PNG, WebP, HEIC and TIFF";

export type PickedFile = { uri: string; name: string; mimeType?: string | null; size?: number | null };

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot < 0 ? "" : name.slice(dot + 1).toLowerCase();
}

/** The type to send for a file, from its extension (a phone sometimes gives none, or a generic one). */
export function mimeFor(file: PickedFile): string {
  return TYPES[extensionOf(file.name)] ?? file.mimeType ?? "application/octet-stream";
}

/** A file name the server accepts: the camera and gallery sometimes give a name with no extension. */
export function nameFor(file: PickedFile): string {
  if (extensionOf(file.name) in TYPES) return file.name;
  const fromType = Object.entries(TYPES).find(([, type]) => type === file.mimeType)?.[0];
  return fromType ? `${file.name.replace(/\.+$/, "") || "report"}.${fromType}` : file.name;
}

export function validateFile(file: PickedFile | null): string | null {
  if (!file) return "Choose a report to upload.";
  const name = nameFor(file);
  if (!(extensionOf(name) in TYPES)) return `That kind of file is not supported. Use ${ALLOWED_TEXT}.`;
  if (file.size === 0) return "That file is empty.";
  if (file.size && file.size > MAX_UPLOAD_BYTES) return `That file is too large. The limit is ${MAX_UPLOAD_MB} MB.`;
  return null;
}

export function isImage(file: Pick<PickedFile, "name" | "mimeType">): boolean {
  return mimeFor({ uri: "", name: file.name, mimeType: file.mimeType }).startsWith("image/");
}

/** The multipart body for POST /patient/reports/upload. On a phone a file part is `{ uri, name, type }`. */
export function buildUploadForm(file: PickedFile, fields: { title: string; department: string }): FormData {
  const form = new FormData();
  form.append("file", { uri: file.uri, name: nameFor(file), type: mimeFor(file) } as unknown as Blob);
  if (fields.title.trim()) form.append("title", fields.title.trim());
  if (fields.department) form.append("department", fields.department);
  return form;
}

export function sizeText(bytes: number | null | undefined): string {
  if (!bytes) return "";
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
