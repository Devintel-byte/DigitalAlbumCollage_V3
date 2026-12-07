import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { getApprovedPhotos, getEventBySlug } from "@/lib/database/events";
import { LiveWall } from "@/components/wall/live-wall";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Live wall", robots: { index: false } };

export default async function WallPage({ params }: { params: Promise<{ eventSlug: string }> }) {
  const { eventSlug } = await params;
  const event = await getEventBySlug(eventSlug, { fresh: true });
  if (!event) notFound();
  const photos = await getApprovedPhotos(event.id);

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  const base = process.env.NEXT_PUBLIC_APP_URL || (host ? `${proto}://${host}` : "");
  const qrSvg = base
    ? await QRCode.toString(`${base}/e/${event.slug}`, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#0b1020", light: "#ffffff" } })
    : null;

  return <LiveWall initialEvent={event} initialPhotos={photos} qrSvg={qrSvg} />;
}
