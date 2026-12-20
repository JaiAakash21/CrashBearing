import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CrashBearing operator console (simulation)",
  description: "Decision support for reconciling conflicting incident-location evidence. Simulation only.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
