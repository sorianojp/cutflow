import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CutFlow — Web Video Editor",
  description: "CapCut-style multi-track video editor running in your browser with FFmpeg.wasm",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="antialiased select-none">{children}</body>
    </html>
  );
}
