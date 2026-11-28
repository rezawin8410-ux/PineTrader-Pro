import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "@fontsource-variable/vazirmatn";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";

const interSans = Inter({
  variable: "--font-app-sans",
  subsets: ["latin"],
});

const jetMono = JetBrains_Mono({
  variable: "--font-app-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "PineTrader Pro — Pine Script Studio & Trading Charts",
  description:
    "Professional mobile app for building, running and backtesting TradingView Pine Script v5 indicators with live Binance charts, alerts, drawing tools and watchlist. Installable as an Android PWA.",
  keywords: [
    "Pine Script",
    "TradingView",
    "trading",
    "indicators",
    "Binance",
    "PWA",
    "crypto",
    "chart",
  ],
  applicationName: "PineTrader Pro",
  manifest: process.env.NEXT_PUBLIC_BASE_PATH
    ? `${process.env.NEXT_PUBLIC_BASE_PATH}/manifest.json`
    : "/manifest.json",
  icons: {
    icon: "/icons/icon-192.png",
    apple: "/icons/icon-192.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "PineTrader",
  },
};

export const viewport: Viewport = {
  themeColor: "#131722",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fa" dir="rtl" suppressHydrationWarning>
      <body
        className={`${interSans.variable} ${jetMono.variable} antialiased bg-background text-foreground`}
      >
        {children}
        <Toaster />
      </body>
    </html>
  );
}
