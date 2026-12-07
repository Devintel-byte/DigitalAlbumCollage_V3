"use client";

import { useCallback, useEffect, useState } from "react";
import { Pin, PinOff, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { SwitchRow } from "@/components/ui/switch";
import { api, type AdminPhoto } from "@/lib/admin/api";
import type { ConsoleEvent } from "../event-console";

export function FeaturedTab({ event, onChange }: { event: ConsoleEvent; onChange: (p: Partial<ConsoleEvent>) => void }) {
  const [photos, setPhotos] = useState<AdminPhoto[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api<{ photos: AdminPhoto[] }>(`/api/admin/events/${event.id}/photos?status=approved&limit=200`);
      setPhotos(res.photos);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [event.id]);
  useEffect(() => {
    void load();
    const t = setInterval(() => { if (document.visibilityState === "visible") void load(); }, 8000);
    return () => clearInterval(t);
  }, [load]);

  const patchEvent = async (patch: Record<string, unknown>) => {
    try {
      await api(`/api/admin/events/${event.id}`, { method: "PATCH", body: patch });
      onChange(patch as Partial<ConsoleEvent>);
      toast.success("Saved");
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const feature = async (id: string, slot: number) => {
    setBusy(true);
    try {
      await api(`/api/admin/events/${event.id}/photos`, { method: "PATCH", body: { photoIds: [id], action: "feature", slot } });
      toast.success(`Pinned to slot ${slot} for ${event.feature_duration_s} seconds`);
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const unfeature = async (id: string) => {
    setBusy(true);
    try {
      await api(`/api/admin/events/${event.id}/photos`, { method: "PATCH", body: { photoIds: [id], action: "unfeature" } });
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const slots = Array.from({ length: event.feature_slot_count }, (_, i) => i + 1);
  const bySlot = new Map(photos.filter((p) => p.featured && p.feature_slot).map((p) => [p.feature_slot as number, p]));

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Featured slots</CardTitle>
          <CardDescription>A featured photo grows large on the wall for a while, then settles back into the collage.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm font-medium">Slots at once
              <select value={event.feature_slot_count} onChange={(e) => void patchEvent({ feature_slot_count: Number(e.target.value) })} className="h-10 rounded-control border border-line bg-surface px-3 text-sm font-normal">
                {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <label className="grid gap-1.5 text-sm font-medium">Time on screen
              <select value={event.feature_duration_s} onChange={(e) => void patchEvent({ feature_duration_s: Number(e.target.value) })} className="h-10 rounded-control border border-line bg-surface px-3 text-sm font-normal">
                {[8, 12, 20, 30, 60, 120].map((n) => <option key={n} value={n}>{n} seconds</option>)}
              </select>
            </label>
          </div>
          <SwitchRow label="Rotate automatically" hint="When a slot is empty, pick another approved photo at random." checked={event.auto_feature} onCheckedChange={(v) => void patchEvent({ auto_feature: v })} />
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {slots.map((n) => {
              const p = bySlot.get(n);
              return (
                <li key={n} className="overflow-hidden rounded-control border border-line">
                  <div className="grid aspect-[4/3] place-items-center bg-paper-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {p ? <img src={p.thumbnail_url ?? p.display_url} alt="" className="size-full object-cover" /> : <span className="text-sm text-mute">Empty</span>}
                  </div>
                  <div className="flex items-center justify-between gap-2 p-2.5">
                    <span className="text-sm font-semibold">Slot {n}</span>
                    {p && <Button size="sm" variant="ghost" disabled={busy} onClick={() => unfeature(p.id)}><PinOff />Unpin</Button>}
                  </div>
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>

      <div>
        <h2 className="mb-3 text-lg font-semibold tracking-tight">Pick a photo to feature</h2>
        {loading ? <p className="text-sm text-mute">Loading…</p> : photos.length === 0 ? (
          <div className="rounded-panel border border-dashed border-line bg-surface px-6 py-12 text-center text-sm text-mute"><Sparkles className="mx-auto mb-2 size-6" />Approved photos will be listed here.</div>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {photos.map((p) => (
              <li key={p.id} className="relative overflow-hidden rounded-panel border border-line bg-surface">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.thumbnail_url ?? p.display_url} alt="" loading="lazy" decoding="async" className="aspect-square w-full object-cover" />
                {p.featured && <Badge tone="live" className="absolute left-2 top-2">Slot {p.feature_slot}</Badge>}
                <div className="flex items-center justify-between gap-2 p-2">
                  <span className="truncate text-sm">{p.guest_name || "Guest"}</span>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild><Button size="sm" variant="subtle" disabled={busy}><Pin />Pin</Button></DropdownMenuTrigger>
                    <DropdownMenuContent>
                      {slots.map((n) => <DropdownMenuItem key={n} onSelect={() => void feature(p.id, n)}>Slot {n}</DropdownMenuItem>)}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
