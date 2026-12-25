import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Space_Grotesk } from "next/font/google";
import "./globals.css";

const sans = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
  display: "swap",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "ApexBuddy — YouTube Chat Soundboard for OBS",
  description:
    "Your YouTube chat controls your soundboard. Link your channel, add sounds, and drop one transparent URL into OBS Studio. Zero installs, zero always-on servers.",
  applicationName: "ApexBuddy",
  keywords: ["YouTube Live", "soundboard", "OBS Studio", "chat commands", "stream alerts", "OBS browser source"],
  openGraph: {
    title: "ApexBuddy — Your YouTube Chat. Your Sound Deck. Zero Installs.",
    description:
      "A sleek YouTube Live soundboard and chat command companion. Link YouTube, add sounds, drop one transparent Browser Source into OBS.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#0B0C0E",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      {/* No background on html/body — the OBS overlay must be transparent from first paint. */}
      <body className="font-sans text-ink antialiased">{children}</body>
    </html>
  );
}
