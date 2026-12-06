import {NavigationFeedback} from '@/components/navigation-feedback'
import {ModeProvider} from '@/components/mode-provider'
import {viewerMode} from '@/lib/mode'
import {MODE_THEMES} from '@shared/modeThemes'
import type { Metadata, Viewport } from "next";
import "./globals.css";
import "../../../shared/listingAvailabilityDetail.css";

export const metadata: Metadata = {
  title: {
    default: "Rural Connections — Web console",
    template: "%s | Rural Connections",
  },
  description:
    "Post jobs, discover local listings, and manage messages, bookings and your Rural Connections profile.",
  applicationName: "Rural Connections",
};

// The browser's theme colour follows the member's Home mode (its dark shade, as
// on the sidebar); signed out, the brand's deep green.
export async function generateViewport(): Promise<Viewport> {
  const { owner, mode } = await viewerMode();
  return { themeColor: owner ? MODE_THEMES[mode].dark : "#153e30", colorScheme: "light" };
}

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // The mode cookie is the provider's server snapshot, so hydration matches.
  const { owner, mode, at } = await viewerMode();
  return (
    <html lang="en-NZ">
      <body><ModeProvider owner={owner} initial={mode} initialAt={at}><NavigationFeedback>{children}</NavigationFeedback></ModeProvider></body>
    </html>
  );
}
