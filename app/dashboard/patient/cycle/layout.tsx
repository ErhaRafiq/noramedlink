import { Nunito } from "next/font/google";
import type { ReactNode } from "react";

// A rounded face for the cycle section only; the rest of the site stays on Inter.
const nunito = Nunito({ subsets: ["latin"], display: "swap", variable: "--font-cycle", weight: ["400", "600", "700", "800"] });

export default function CycleLayout({ children }: { children: ReactNode }) {
  return <div className={nunito.variable}>{children}</div>;
}
