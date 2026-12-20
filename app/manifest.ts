import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Nora MedLink",
    short_name: "Nora MedLink",
    description: "Patient records, OCR report summaries, appointments and medicine reminders in one place.",
    start_url: "/",
    display: "standalone",
    background_color: "#FFF7FA",
    theme_color: "#C42F7A",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
