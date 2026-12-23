import type { Metadata, Viewport } from "next";
import { Chivo, Chivo_Mono } from "next/font/google";
import type { ReactNode } from "react";
import { Header } from "@/components/Header";
import { Providers } from "@/components/Providers";
import "./globals.css";

const text = Chivo({ subsets: ["latin"], weight: "variable", display: "swap" });
const display = Chivo_Mono({ subsets: ["latin"], weight: "800", display: "swap" });

const description =
  "Assize pays public agencies back when a supplier breaks its lowest-price promise, without showing anyone’s price.";
const title = "Assize: refunds for broken lowest-price promises";

/** Where share previews point. Vercel names its own address while it builds. */
const VERCEL = process.env.VERCEL_PROJECT_PRODUCTION_URL;
const SITE = process.env.NEXT_PUBLIC_SITE_URL || (VERCEL ? `https://${VERCEL}` : "http://localhost:3010");

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: title, template: "%s | Assize" },
  description,
  manifest: "/site.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "32x32" },
      { url: "/favicon.svg", type: "image/svg+xml" },
    ],
    apple: "/apple-touch-icon.png",
  },
  openGraph: { title, description, type: "website", siteName: "Assize", url: "/", images: [{ url: "/og-image.png", width: 1200, height: 630 }] },
  twitter: { card: "summary_large_image", title, description, images: ["/og-image.png"] },
};

export const viewport: Viewport = { themeColor: "#07261D" };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${text.className} ${display.className}`}>
      <body>
        <a className="skip" href="#main">
          Skip to the content
        </a>
        <Providers>
          <Header />
          <main id="main">{children}</main>
        </Providers>
      </body>
    </html>
  );
}
