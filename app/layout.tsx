import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible, JetBrains_Mono, Lora, Nunito, Poppins } from "next/font/google";
import "./globals.css";
import "@/styles/fun.css";
import { TapFx } from "@/components/fun/TapFx";
import { SessionWatcher } from "@/components/auth/SessionWatcher";
import { APPLY_FONT_SCRIPT, APPLY_TEXT_SIZE_SCRIPT } from "@/lib/display-prefs";
import { NotificationsProvider } from "@/components/notifications/NotificationsProvider";

// Nunito for the interface (rounded, friendly), JetBrains Mono for figures and meta.
const nunito = Nunito({ subsets: ["latin"], display: "swap", variable: "--font-sans", weight: ["400", "500", "600", "700", "800"] });
// The other font styles a person can pick (components/ui/FontPicker.tsx). Not preloaded: a browser downloads a face only when it is used.
const poppins = Poppins({ subsets: ["latin"], display: "swap", variable: "--font-poppins", weight: ["500", "600", "700"], preload: false });
const lora = Lora({ subsets: ["latin"], display: "swap", variable: "--font-lora", weight: ["500", "600", "700"], preload: false });
const atkinson = Atkinson_Hyperlegible({ subsets: ["latin"], display: "swap", variable: "--font-atkinson", weight: ["400", "700"], preload: false });
const mono = JetBrains_Mono({ subsets: ["latin"], display: "swap", variable: "--font-mono" });

export const metadata: Metadata = {
  title: {
    default: "Nora MedLink",
    template: "%s · Nora MedLink",
  },
  description:
    "Patient records, OCR report summaries, appointments and medicine reminders in one place. An academic prototype; advisory only.",
  applicationName: "Nora MedLink",
};

export const viewport: Viewport = {
  themeColor: "#FFF7FA",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${nunito.variable} ${poppins.variable} ${lora.variable} ${atkinson.variable} ${mono.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: APPLY_TEXT_SIZE_SCRIPT + APPLY_FONT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">
        <NotificationsProvider>{children}</NotificationsProvider>
        <SessionWatcher />
        <TapFx />
      </body>
    </html>
  );
}
