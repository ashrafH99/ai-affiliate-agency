import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import "./globals.css";

const body = localFont({ src: "./fonts/instrument-sans-latin-wght-normal.woff2", variable: "--font-body", weight: "400 700" });
const head = localFont({ src: "./fonts/bricolage-grotesque-latin-wght-normal.woff2", variable: "--font-head", weight: "200 800" });
export const metadata: Metadata = { title: { default: "AI Affiliate Agency HQ", template: "%s | Agency HQ" }, robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: [{ media: "(prefers-color-scheme: light)", color: "#eef2ef" }, { media: "(prefers-color-scheme: dark)", color: "#0c1512" }] };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en" className={`${body.variable} ${head.variable}`}><body>{children}</body></html>;
}
