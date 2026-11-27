import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Caveat } from "next/font/google";
import { connection } from "next/server";
import type { ReactNode } from "react";

import { ToastProvider } from "@/components/ui/toast";

import "./globals.css";

// One typeface for the interface, one for handwriting. The second appears in exactly one place:
// names written on slips of paper.
const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-bricolage",
  display: "swap",
});

const caveat = Caveat({
  subsets: ["latin"],
  weight: ["600"],
  variable: "--font-caveat",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Grab Bag: draw names for your gift exchange",
    template: "%s | Grab Bag",
  },
  description:
    "Add everyone, draw names, and send each person a private link. Nobody sees who drew whom, not even the organizer.",
  applicationName: "Grab Bag",
  openGraph: {
    type: "website",
    siteName: "Grab Bag",
    title: "Grab Bag: draw names for your gift exchange",
    description:
      "Add everyone, draw names, and send each person a private link. Nobody sees who drew whom, not even the organizer.",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f3f6f4" },
    { media: "(prefers-color-scheme: dark)", color: "#0b1b16" },
  ],
};

interface RootLayoutProps {
  readonly children: ReactNode;
}

export default async function RootLayout({ children }: RootLayoutProps) {
  // The Content-Security-Policy nonce is per request (see src/proxy.ts), so every page has to
  // be rendered per request too. A prerendered page would carry no nonce and its scripts would
  // be blocked.
  await connection();

  return (
    <html lang="en" className={`${bricolage.variable} ${caveat.variable}`}>
      <body>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
