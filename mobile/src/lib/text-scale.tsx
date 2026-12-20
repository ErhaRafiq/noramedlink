import * as SecureStore from "expo-secure-store";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

/** The app's own text size, on top of the phone's: three steps like the website's control. */
export const TEXT_SCALES = [
  { id: "normal", label: "Default", scale: 1 },
  { id: "large", label: "Larger", scale: 1.125 },
  { id: "larger", label: "Largest", scale: 1.25 },
] as const;
export type TextScaleId = (typeof TEXT_SCALES)[number]["id"];

const KEY = "nora_text_size";
type Value = { id: TextScaleId; scale: number; setId(id: TextScaleId): void };
const Ctx = createContext<Value>({ id: "normal", scale: 1, setId: () => undefined });

export const useTextScale = () => useContext(Ctx);

export function scaleOf(id: string | null): TextScaleId {
  return TEXT_SCALES.some((s) => s.id === id) ? (id as TextScaleId) : "normal";
}

export function TextScaleProvider({ children }: { children: ReactNode }) {
  const [id, setIdState] = useState<TextScaleId>("normal");
  useEffect(() => {
    let live = true;
    SecureStore.getItemAsync(KEY)
      .then((stored) => live && setIdState(scaleOf(stored)))
      .catch(() => undefined); // not readable: the default size
    return () => {
      live = false;
    };
  }, []);
  const value = useMemo<Value>(
    () => ({
      id,
      scale: TEXT_SCALES.find((s) => s.id === id)?.scale ?? 1,
      setId: (next) => {
        setIdState(next);
        SecureStore.setItemAsync(KEY, next).catch(() => undefined);
      },
    }),
    [id],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
