import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Tinuon — Phase 0 Hello World",
  description: "Teacher productivity and classroom management portal (Phase 0 setup).",
  manifest: "/manifest.json",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased min-h-screen">{children}</body>
    </html>
  );
}
