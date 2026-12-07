import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Download } from "lucide-react";
import { getSupabaseAdmin } from "@/lib/database/server";
import { getEventBySlug } from "@/lib/database/events";
import { readableOn, withAlpha } from "@/lib/color";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Album", robots: { index: false } };

/** Public post-event album. Only exists when the host has switched it on; shows photos that were on the wall. */
export default async function GalleryPage({ params }: { params: Promise<{ eventSlug: string }> }) {
  const { eventSlug } = await params;
  const event = await getEventBySlug(eventSlug, { fresh: true });
  if (!event || !event.gallery_public) notFound();
  const supabase = getSupabaseAdmin();
  const { data } = supabase
    ? await supabase.from("photos").select("id, guest_name, display_url, thumbnail_url, width, height").eq("event_id", event.id).eq("status", "approved").not("display_url", "is", null).order("created_at").limit(600)
    : { data: [] };
  const photos = data ?? [];
  const b = event.branding;

  return (
    <main style={{ background: b.background_color, color: b.primary_color, minHeight: "100dvh" }}>
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-8">
        <header className="mb-8">
          <h1 className="text-4xl font-bold tracking-tight sm:text-6xl" style={{ fontVariationSettings: '"wdth" 84' }}>{event.name}</h1>
          <p className="mt-2" style={{ color: withAlpha(b.primary_color, 0.7) }}>
            {[event.event_date && new Date(`${event.event_date}T12:00:00`).toLocaleDateString(undefined, { dateStyle: "long" }), `${photos.length} photos`, b.hashtag].filter(Boolean).join(" · ")}
          </p>
        </header>
        {photos.length === 0 ? <p>No photos yet.</p> : (
          <ul className="columns-2 gap-3 sm:columns-3 lg:columns-4 [&>li]:mb-3 [&>li]:break-inside-avoid">
            {photos.map((p) => (
              <li key={p.id} className="group relative overflow-hidden" style={{ borderRadius: b.corner_radius }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.thumbnail_url ?? p.display_url} alt={p.guest_name ? `Photo by ${p.guest_name}` : "Event photo"} width={p.width} height={p.height} loading="lazy" decoding="async" className="h-auto w-full" />
                <a href={p.display_url} download target="_blank" rel="noreferrer" aria-label="Download this photo" className="absolute bottom-2 right-2 grid size-9 place-items-center rounded-full opacity-0 shadow transition-opacity focus-visible:opacity-100 group-hover:opacity-100 max-sm:opacity-100" style={{ background: b.accent_color, color: readableOn(b.accent_color) }}>
                  <Download className="size-4" />
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
