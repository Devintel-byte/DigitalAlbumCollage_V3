import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque } from "next/font/google";
import "./globals.css";

const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  axes: ["opsz", "wdth"],
  variable: "--font-bricolage",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"),
  title: { default: "Keepsake — live photo walls for events", template: "%s · Keepsake" },
  description:
    "Guests scan a code and add photos from their phones. Keepsake turns them into a live collage on your venue screen.",
  applicationName: "Keepsake",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover", // lets the capture page use the notch / home-bar safe areas
  themeColor: "#f3f4f7",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={bricolage.variable}>
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
