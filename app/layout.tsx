import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { SessionWatcher } from "@/components/auth/SessionWatcher";
import { APPLY_TEXT_SIZE_SCRIPT } from "@/components/ui/TextSizeControl";
import { NotificationsProvider } from "@/components/notifications/NotificationsProvider";

// Inter for the interface (weights 400 to 600), JetBrains Mono for figures and meta.
const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-sans" });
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
  themeColor: "#f5f7fa",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${mono.variable} h-full antialiased`} suppressHydrationWarning>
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
