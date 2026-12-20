import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Nunito } from "next/font/google";
import "./globals.css";
import { SessionWatcher } from "@/components/auth/SessionWatcher";
import { APPLY_TEXT_SIZE_SCRIPT } from "@/components/ui/TextSizeControl";
import { NotificationsProvider } from "@/components/notifications/NotificationsProvider";

// Nunito for the interface (rounded, friendly), JetBrains Mono for figures and meta.
const nunito = Nunito({ subsets: ["latin"], display: "swap", variable: "--font-sans", weight: ["400", "500", "600", "700", "800"] });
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
    <html lang="en" className={`${nunito.variable} ${mono.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: APPLY_TEXT_SIZE_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">
        <NotificationsProvider>{children}</NotificationsProvider>
        <SessionWatcher />
      </body>
    </html>
  );
}
