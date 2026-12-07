import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { getEventBySlug } from "@/lib/database/events";
import { GuestCapture } from "@/components/guest/guest-capture";

type Props = { params: Promise<{ eventSlug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { eventSlug } = await params;
  const event = await getEventBySlug(eventSlug).catch(() => null);
  return { title: event ? `Add photos · ${event.name}` : "Add photos", robots: { index: false } };
}

export async function generateViewport({ params }: Props): Promise<Viewport> {
  const { eventSlug } = await params;
  const event = await getEventBySlug(eventSlug).catch(() => null);
  return { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: event?.branding.background_color };
}

export default async function GuestEventPage({ params }: Props) {
  const { eventSlug } = await params;
  const event = await getEventBySlug(eventSlug);
  if (!event) notFound();

  const gate = event.status === "ended" || event.status === "archived"
    ? "ended"
    : event.status !== "active" || !event.uploads_enabled
      ? "paused"
      : "open";
  const canUpload = Boolean(process.env.UPLOADTHING_TOKEN && process.env.NEXT_PUBLIC_SUPABASE_URL);

  return <GuestCapture event={event} gate={gate} canUpload={canUpload} />;
}
