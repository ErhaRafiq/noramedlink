import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";

import type { PickedFile } from "./upload";

export type PickResult =
  | { kind: "picked"; file: PickedFile }
  | { kind: "cancelled" }
  | { kind: "denied"; what: "camera" | "photos" }
  | { kind: "failed" };

/** Where a report file comes from. Everything the upload screen needs from the phone goes through this interface. */
export interface FilePicker {
  camera(): Promise<PickResult>;
  library(): Promise<PickResult>;
  document(): Promise<PickResult>;
}

function fromImage(result: ImagePicker.ImagePickerResult): PickResult {
  const asset = result.assets?.[0];
  if (result.canceled || !asset) return { kind: "cancelled" };
  const fallback = `report-${Date.now()}`;
  return {
    kind: "picked",
    file: {
      uri: asset.uri,
      name: asset.fileName ?? fallback,
      mimeType: asset.mimeType ?? "image/jpeg",
      size: asset.fileSize ?? null,
    },
  };
}

export const devicePicker: FilePicker = {
  async camera() {
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) return { kind: "denied", what: "camera" };
      return fromImage(await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.85 }));
    } catch {
      return { kind: "failed" };
    }
  },
  async library() {
    try {
      // The phone's own photo chooser: it needs no permission, and the app sees only the photo that is chosen.
      return fromImage(await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.85 }));
    } catch {
      return { kind: "failed" };
    }
  },
  async document() {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "image/*"],
        copyToCacheDirectory: true,
        multiple: false,
      });
      const asset = result.assets?.[0];
      if (result.canceled || !asset) return { kind: "cancelled" };
      return {
        kind: "picked",
        file: { uri: asset.uri, name: asset.name, mimeType: asset.mimeType ?? null, size: asset.size ?? null },
      };
    } catch {
      return { kind: "failed" };
    }
  },
};

/** For tests: answers each source with what it was given. */
export function fakePicker(answers: Partial<Record<"camera" | "library" | "document", PickResult>> = {}): FilePicker {
  const cancelled: PickResult = { kind: "cancelled" };
  return {
    camera: async () => answers.camera ?? cancelled,
    library: async () => answers.library ?? cancelled,
    document: async () => answers.document ?? cancelled,
  };
}
