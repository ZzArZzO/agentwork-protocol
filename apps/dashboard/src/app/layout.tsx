import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Solana Agent Payments",
  description: "Multi-agent job queue & payment dashboard",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
