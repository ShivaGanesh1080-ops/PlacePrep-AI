import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "katex/dist/katex.min.css";
import "./globals.css";
import Providers from "@/components/providers";
import PwaManager from "@/components/PwaManager";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#382418",
};

export const metadata: Metadata = {
  title: "PlacePrep AI - Placement Preparation Portal",
  description:
    "AI-powered placement preparation portal with career guidance, aptitude tests, mock interviews, resume analysis, and company tracking to help students land their dream jobs.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "PlacePrep AI",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  authors: [
    {
      name: "Shiva Ganesh Akku",
      url: "https://github.com/ShivaGanesh1080-ops",
    },
  ],
  creator: "Shiva Ganesh Akku",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className={`${inter.variable} font-sans antialiased`}>
        <Providers>
          <PwaManager />
          {children}
        </Providers>
      </body>
    </html>
  );
}
