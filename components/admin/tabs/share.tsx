"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Download, ExternalLink, Maximize } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/admin/api";
import type { ConsoleEvent } from "../event-console";

interface Qr { guestUrl: string; wallUrl: string; galleryUrl: string; qr: string; svg: string }

function CopyRow({ label, url, hint }: { label: string; url: string; hint: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setDone(true);
      setTimeout(() => setDone(false), 1800);
    } catch {
      toast.error("Couldn't copy. Select the link and copy it by hand.");
    }
  };
  return (
    <div className="grid gap-1.5">
      <div className="flex items-baseline justify-between"><span className="text-sm font-medium">{label}</span><span className="text-xs text-mute">{hint}</span></div>
      <div className="flex gap-2">
        <input readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="h-10 min-w-0 flex-1 rounded-control border border-line bg-paper px-3 font-mono text-xs" aria-label={`${label} link`} />
        <Button variant="outline" onClick={copy} aria-label={`Copy ${label} link`}>{done ? <Check /> : <Copy />}{done ? "Copied" : "Copy"}</Button>
      </div>
    </div>
  );
}

export function ShareTab({ event }: { event: ConsoleEvent }) {
  const [data, setData] = useState<Qr | null>(null);
  useEffect(() => {
    api<Qr>(`/api/admin/events/${event.id}/qr`).then(setData).catch((e: Error) => toast.error(e.message));
  }, [event.id]);

  const download = (kind: "png" | "svg") => {
    if (!data) return;
    const a = document.createElement("a");
    a.download = `${event.slug}-qr.${kind}`;
    a.href = kind === "png" ? data.qr : URL.createObjectURL(new Blob([data.svg], { type: "image/svg+xml" }));
    a.click();
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <Card>
        <CardHeader>
          <CardTitle>Guest QR code</CardTitle>
          <CardDescription>Print it for tables, put it on a slide, or show it on the wall footer.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="grid aspect-square w-full max-w-72 place-items-center overflow-hidden rounded-panel border border-line bg-white p-2">
            {data ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={data.qr} alt={`QR code that opens ${data.guestUrl}`} className="size-full" /> : <Skeleton className="size-full" />}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={!data} onClick={() => download("png")}><Download />PNG</Button>
            <Button variant="outline" disabled={!data} onClick={() => download("svg")}><Download />SVG for print</Button>
          </div>
        </CardContent>
      </Card>

      <div className="grid content-start gap-6">
        <Card>
          <CardHeader><CardTitle>Links</CardTitle></CardHeader>
          <CardContent className="grid gap-4">
            {data ? (
              <>
                <CopyRow label="Guest page" url={data.guestUrl} hint="What the QR code opens" />
                <CopyRow label="Live wall" url={data.wallUrl} hint="Open on the venue screen" />
                <CopyRow label="Album page" url={data.galleryUrl} hint={event.gallery_public ? "Public" : "Off until you turn it on in Album"} />
              </>
            ) : <Skeleton className="h-40" />}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>On the venue screen</CardTitle></CardHeader>
          <CardContent className="grid gap-3 text-sm text-mute">
            <p>Open the wall on the screen&apos;s computer, then press <kbd className="rounded border border-line bg-paper px-1.5 py-0.5 font-mono text-xs text-ink">F</kbd> or double-click for full screen. The display stays awake and reconnects by itself if the Wi-Fi drops.</p>
            <div className="flex gap-2">
              <Button asChild><a href={`/wall/${event.slug}`} target="_blank" rel="noreferrer"><Maximize />Open the wall</a></Button>
              <Button asChild variant="outline"><a href={`/e/${event.slug}`} target="_blank" rel="noreferrer"><ExternalLink />Preview guest page</a></Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
