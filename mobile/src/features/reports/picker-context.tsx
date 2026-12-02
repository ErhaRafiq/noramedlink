import { createContext, useContext, type ReactNode } from "react";

import { devicePicker, type FilePicker } from "./picker";

const PickerContext = createContext<FilePicker>(devicePicker);

export function PickerProvider({ picker, children }: { picker: FilePicker; children: ReactNode }) {
  return <PickerContext.Provider value={picker}>{children}</PickerContext.Provider>;
}

export function usePicker(): FilePicker {
  return useContext(PickerContext);
}
