import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "VisionBOT | Declarative Discord Infrastructure-as-Code",
  description:
    "Zero-Trust visual editor, snapshot manager, and real-time DAG reconciler for Discord servers.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-surface-950 text-slate-100 antialiased">
        {children}
      </body>
    </html>
  );
}
