"use client";

import { useState } from "react";
import { Download, ExternalLink } from "lucide-react";
import { strToU8, zipSync } from "fflate";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SwitchRow } from "@/components/ui/switch";
import { api } from "@/lib/admin/api";
import type { ConsoleEvent } from "../event-console";

interface ManifestPhoto {
  id: string; guest_name: string | null; guest_table: string | null; original_url: string | null; display_url: string;
  thumbnail_url: string | null; width: number; height: number; orientation: string; status: string; created_at: string;
}

const csv = (v: string | number | null) => `"${String(v ?? "").replaceAll('"', '""')}"`;
const extOf = (type: string) => (type.includes("png") ? "png" : type.includes("webp") ? "webp" : "jpg");

async function pool<T>(items: T[], size: number, fn: (item: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => { while (i < items.length) await fn(items[i++]); }));
}

export function AlbumTab({ event, onChange }: { event: ConsoleEvent; onChange: (p: Partial<ConsoleEvent>) => void }) {
  const [approved, setApproved] = useState(true);
  const [rejected, setRejected] = useState(false);
  const [removed, setRemoved] = useState(false);
  const [originals, setOriginals] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const setGallery = async (v: boolean) => {
    try {
      await api(`/api/admin/events/${event.id}`, { method: "PATCH", body: { gallery_public: v } });
      onChange({ gallery_public: v });
      toast.success(v ? "Album page is public" : "Album page is private");
    } catch (e) { toast.error((e as Error).message); }
  };

  const build = async () => {
    const statuses = [approved && "approved", rejected && "rejected", removed && "removed"].filter(Boolean) as string[];
    if (!statuses.length) return toast.error("Choose at least one group of photos.");
    setProgress({ done: 0, total: 0 });
    try {
      // The zip is assembled here in the browser, so a big album never hits serverless limits.
      const { photos, event: ev } = await api<{ photos: ManifestPhoto[]; event: { slug: string } }>(`/api/admin/events/${event.id}/manifest?statuses=${statuses.join(",")}`);
      if (!photos.length) { toast.error("There are no photos in those groups yet."); setProgress(null); return; }
      const files: Record<string, Uint8Array> = {};
      const failed: string[] = [];
      let done = 0;
      setProgress({ done, total: photos.length });
      await pool(photos, 4, async (p) => {
        const grab = async (url: string | null, folder: string) => {
          if (!url) return;
          // Direct from storage when it allows cross-origin reads; otherwise through the owner-only relay.
          const via = `/api/admin/events/${event.id}/image?photoId=${p.id}&kind=${folder === "originals" ? "original" : "display"}`;
          const res = await fetch(url).catch(() => fetch(via));
          if (!res.ok) throw new Error(String(res.status));
          const blob = await res.blob();
          files[`${folder}/${p.id}.${extOf(blob.type)}`] = new Uint8Array(await blob.arrayBuffer());
        };
        try {
          await grab(p.display_url, "photos");
          if (originals && p.original_url && p.original_url !== p.display_url) await grab(p.original_url, "originals");
        } catch { failed.push(p.id); }
        setProgress({ done: ++done, total: photos.length });
      });
      const header = ["photo_id", "guest_name", "guest_table", "uploaded_at", "status", "width", "height", "orientation", "display_url", "original_url"];
      files["manifest.csv"] = strToU8([header.join(","), ...photos.map((p) => [p.id, p.guest_name, p.guest_table, p.created_at, p.status, p.width, p.height, p.orientation, p.display_url, p.original_url].map((v) => csv(v as string)).join(","))].join("\r\n"));
      files["manifest.json"] = strToU8(JSON.stringify(photos, null, 2));
      const zip = zipSync(files, { level: 0 }); // images are already compressed
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([zip.buffer as ArrayBuffer], { type: "application/zip" }));
      a.download = `${ev.slug}-album.zip`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
      failed.length ? toast.warning(`Downloaded, but ${failed.length} photo${failed.length > 1 ? "s" : ""} couldn't be fetched. They're still listed in the manifest.`) : toast.success("Album downloaded");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setProgress(null);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Download the album</CardTitle>
          <CardDescription>A ZIP of the photos plus a CSV and JSON list with guest, table, time, size and links.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          <div className="divide-y divide-line">
            <SwitchRow label="Photos on the wall" checked={approved} onCheckedChange={setApproved} />
            <SwitchRow label="Rejected photos" hint="Left out unless you choose them." checked={rejected} onCheckedChange={setRejected} />
            <SwitchRow label="Removed photos" hint="Left out unless you choose them." checked={removed} onCheckedChange={setRemoved} />
            {event.keep_originals && <SwitchRow label="Include originals" hint="Full-resolution files, where guests' phones sent them." checked={originals} onCheckedChange={setOriginals} />}
          </div>
          <Button onClick={build} loading={!!progress} size="lg"><Download />{progress ? (progress.total ? `Preparing ${progress.done} of ${progress.total}` : "Preparing…") : "Download .zip"}</Button>
          {progress && progress.total > 0 && (
            <div className="h-1.5 overflow-hidden rounded-full bg-paper-2" role="progressbar" aria-valuenow={progress.done} aria-valuemax={progress.total}><div className="h-full bg-cyano transition-[width]" style={{ width: `${(progress.done / progress.total) * 100}%` }} /></div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Shareable album page</CardTitle>
          <CardDescription>A simple gallery guests can browse and download from after the event.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          <SwitchRow label="Make the album page public" hint="Anyone with the link can see photos that were on the wall." checked={event.gallery_public} onCheckedChange={(v) => void setGallery(v)} />
          <Button asChild variant="outline" className="w-fit"><a href={`/g/${event.slug}`} target="_blank" rel="noreferrer"><ExternalLink />Open album page</a></Button>
        </CardContent>
      </Card>
    </div>
  );
}
