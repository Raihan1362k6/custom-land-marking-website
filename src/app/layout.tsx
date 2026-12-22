import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Dakshin Dinajpur Land Map",
  description:
    "Interactive land map of Dakshin Dinajpur, West Bengal, that opens on Chechra. Mark, highlight and annotate your land plots, markers and paths, with aerial imagery.",
};

export const viewport: Viewport = {
  themeColor: "#0b0d10",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
