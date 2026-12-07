"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Flag, ImageOff, RotateCcw, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api, type AdminPhoto, type PhotoAction } from "@/lib/admin/api";
import { cn } from "@/lib/utils";
import type { ConsoleEvent } from "../event-console";

type Status = AdminPhoto["status"];
const TABS: { id: Status; label: string }[] = [
  { id: "pending", label: "Waiting" },
  { id: "approved", label: "On the wall" },
  { id: "rejected", label: "Rejected" },
  { id: "removed", label: "Removed" },
];

const ago = (iso: string) => {
  const s = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
};

export function ModerationTab({ event }: { event: ConsoleEvent }) {
  const [status, setStatus] = useState<Status>(event.moderation_required ? "pending" : "approved");
  const [query, setQuery] = useState("");
  const [orientation, setOrientation] = useState("");
  const [photos, setPhotos] = useState<AdminPhoto[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<AdminPhoto | null>(null);
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);

  const load = useCallback(async (quiet = false) => {
    const mine = ++seq.current;
    if (!quiet) setLoading(true);
    try {
      const p = new URLSearchParams({ status });
      if (query.trim()) p.set("q", query.trim());
      if (orientation) p.set("orientation", orientation);
      const res = await api<{ photos: AdminPhoto[]; counts: Record<string, number> }>(`/api/admin/events/${event.id}/photos?${p}`);
      if (mine !== seq.current) return;
      setPhotos(res.photos);
      setCounts(res.counts);
      setSelected((s) => new Set([...s].filter((id) => res.photos.some((ph) => ph.id === id))));
    } catch (e) {
      if (!quiet) toast.error((e as Error).message);
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [event.id, status, query, orientation]);

  useEffect(() => {
    const t = setTimeout(() => void load(), query ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, query]);

  // New uploads show up without a manual refresh.
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === "visible") void load(true); }, 6000);
    return () => clearInterval(t);
  }, [load]);

  const act = async (ids: string[], action: PhotoAction, extra: { slot?: number; flag?: "duplicate" | "inappropriate" } = {}) => {
    if (!ids.length) return;
    setBusy(true);
    try {
      await api(`/api/admin/events/${event.id}/photos`, { method: "PATCH", body: { photoIds: ids, action, ...extra } });
      toast.success(
        { approve: "On the wall", reject: "Rejected", remove: "Removed from the wall", restore: "Restored", flag: "Flagged", unflag: "Flag cleared", feature: "Featured", unfeature: "Unfeatured" }[action],
      );
      setSelected(new Set());
      setOpen(null);
      await load(true);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const ids = useMemo(() => [...selected], [selected]);
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <div role="tablist" aria-label="Photo status" className="inline-flex rounded-control border border-line bg-surface p-1">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={status === t.id} onClick={() => { setStatus(t.id); setSelected(new Set()); }}
              className={cn("rounded-md px-3 py-1.5 text-sm font-medium transition-colors", status === t.id ? "bg-ink text-paper" : "text-mute hover:text-ink")}>
              {t.label}
              <span className={cn("ml-1.5 tabular-nums", status === t.id ? "text-paper/70" : "text-mute/70")}>{counts[t.id] ?? 0}</span>
            </button>
          ))}
        </div>
        <div className="relative min-w-44 flex-1 sm:max-w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-mute" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name or table" className="pl-9" aria-label="Search by guest name or table" />
        </div>
        <select value={orientation} onChange={(e) => setOrientation(e.target.value)} aria-label="Orientation" className="h-10 rounded-control border border-line bg-surface px-3 text-sm">
          <option value="">Any shape</option><option value="portrait">Portrait</option><option value="landscape">Landscape</option><option value="square">Square</option>
        </select>
        {photos.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => setSelected(selected.size === photos.length ? new Set() : new Set(photos.map((p) => p.id)))}>
            {selected.size === photos.length ? "Clear selection" : "Select all"}
          </Button>
        )}
      </div>

      {loading ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">{Array.from({ length: 10 }, (_, i) => <li key={i} className="aspect-square animate-pulse rounded-panel bg-paper-2" />)}</ul>
      ) : photos.length === 0 ? (
        <div className="grid place-items-center gap-2 rounded-panel border border-dashed border-line bg-surface px-6 py-16 text-center">
          <ImageOff className="size-7 text-mute" />
          <p className="font-semibold">{status === "pending" ? "Nothing waiting for approval" : "No photos here"}</p>
          <p className="max-w-sm text-sm text-mute">{status === "pending" ? "New photos from guests will appear here as soon as they arrive." : "Photos you move here will show up in this list."}</p>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {photos.map((p) => {
            const on = selected.has(p.id);
            return (
              <li key={p.id} className={cn("group relative overflow-hidden rounded-panel border bg-surface shadow-lift", on ? "border-cyano ring-2 ring-cyano/40" : "border-line")}>
                <button className="block aspect-square w-full bg-paper-2" onClick={() => setOpen(p)} aria-label={`Open photo${p.guest_name ? ` from ${p.guest_name}` : ""}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.thumbnail_url ?? p.display_url} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
                </button>
                <label className="absolute left-2 top-2 grid size-7 cursor-pointer place-items-center rounded-md bg-white/90 shadow backdrop-blur">
                  <input type="checkbox" checked={on} onChange={() => toggle(p.id)} className="size-4 accent-[#2b4bff]" aria-label="Select photo" />
                </label>
                <div className="absolute right-2 top-2 flex gap-1">
                  {p.featured && <Badge tone="live">Featured</Badge>}
                  {p.flag && <Badge tone="bad"><Flag className="size-3" />{p.flag === "duplicate" ? "Duplicate" : "Inappropriate"}</Badge>}
                </div>
                <div className="flex items-center justify-between gap-2 p-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{p.guest_name || "Guest"}</p>
                    <p className="truncate text-xs text-mute">{[p.guest_table, ago(p.created_at)].filter(Boolean).join(" · ")}</p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    {(p.status === "pending" || p.status === "rejected" || p.status === "removed") && (
                      <Button size="icon" variant="subtle" aria-label={p.status === "pending" ? "Approve" : "Restore"} disabled={busy} onClick={() => act([p.id], p.status === "pending" ? "approve" : "restore")}>
                        {p.status === "pending" ? <Check /> : <RotateCcw />}
                      </Button>
                    )}
                    {p.status === "pending" && <Button size="icon" variant="ghost" aria-label="Reject" disabled={busy} onClick={() => act([p.id], "reject")}><X /></Button>}
                    {p.status === "approved" && <Button size="icon" variant="ghost" aria-label="Remove from wall" disabled={busy} onClick={() => act([p.id], "remove")}><Trash2 /></Button>}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {ids.length > 0 && (
        <div className="sticky bottom-4 z-20 mx-auto flex w-fit max-w-full flex-wrap items-center gap-2 rounded-full border border-line bg-ink px-3 py-2 text-paper shadow-2xl">
          <span className="px-2 text-sm font-medium">{ids.length} selected</span>
          {status !== "approved" && status !== "removed" && <Button size="sm" variant="primary" disabled={busy} onClick={() => act(ids, "approve")}><Check />Approve</Button>}
          {(status === "rejected" || status === "removed") && <Button size="sm" variant="primary" disabled={busy} onClick={() => act(ids, "restore")}><RotateCcw />Restore</Button>}
          {(status === "pending" || status === "approved") && <Button size="sm" variant="outline" className="border-white/20 bg-white/10 text-paper hover:bg-white/20" disabled={busy} onClick={() => act(ids, "reject")}><X />Reject</Button>}
          {status === "approved" && <Button size="sm" variant="outline" className="border-white/20 bg-white/10 text-paper hover:bg-white/20" disabled={busy} onClick={() => act(ids, "remove")}><Trash2 />Remove</Button>}
          <Button size="sm" variant="ghost" className="text-paper hover:bg-white/10" onClick={() => setSelected(new Set())}>Cancel</Button>
        </div>
      )}

      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        {open && (
          <DialogContent title={open.guest_name || "Guest photo"} description={[open.guest_table, `Sent ${new Date(open.created_at).toLocaleString()}`].filter(Boolean).join(" · ")} className="max-w-xl">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={open.display_url} alt="" className="max-h-[55dvh] w-full rounded-control bg-paper-2 object-contain" />
            <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-mute">
              <div>{open.width}×{open.height}px</div><div className="capitalize">{open.orientation}</div><div className="capitalize">{open.status === "pending" ? "Waiting for approval" : open.status}</div>
            </dl>
            <div className="mt-4 flex flex-wrap gap-2">
              {open.status === "pending" && <Button disabled={busy} onClick={() => act([open.id], "approve")}><Check />Approve</Button>}
              {open.status === "pending" && <Button variant="outline" disabled={busy} onClick={() => act([open.id], "reject")}><X />Reject</Button>}
              {open.status === "approved" && <Button variant="outline" disabled={busy} onClick={() => act([open.id], "remove")}><Trash2 />Remove from wall</Button>}
              {(open.status === "rejected" || open.status === "removed") && <Button disabled={busy} onClick={() => act([open.id], "restore")}><RotateCcw />Restore</Button>}
              {open.flag
                ? <Button variant="ghost" disabled={busy} onClick={() => act([open.id], "unflag")}>Clear flag</Button>
                : <>
                    <Button variant="ghost" disabled={busy} onClick={() => act([open.id], "flag", { flag: "duplicate" })}><Flag />Mark duplicate</Button>
                    <Button variant="ghost" disabled={busy} onClick={() => act([open.id], "flag", { flag: "inappropriate" })}><Flag />Mark inappropriate</Button>
                  </>}
            </div>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
