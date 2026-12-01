import { useColorScheme } from "react-native";

import { Colors, type Palette } from "@/constants/theme";

/** The palette for the device's light or dark setting. */
export function useTheme(): Palette {
  return useColorScheme() === "dark" ? Colors.dark : Colors.light;
}
