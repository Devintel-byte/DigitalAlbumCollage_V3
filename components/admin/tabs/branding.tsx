"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ImagePlus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { MosaicStage } from "@/components/wall/mosaic-stage";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { SliderRow } from "@/components/ui/slider";
import { SwitchRow } from "@/components/ui/switch";
import { api } from "@/lib/admin/api";
import { demoPhotos } from "@/lib/demo";
import type { AnimationStyle, EventBranding, WallPhoto } from "@/lib/database/types";
import { compressBackdrop, DEFAULT_BACKDROP, uploadBrandAsset } from "@/lib/upload/brand";
import { cn } from "@/lib/utils";
import type { ConsoleEvent } from "../event-console";

const STYLES: { id: AnimationStyle; label: string; hint: string }[] = [
  { id: "smooth", label: "Smooth", hint: "Soft fade and settle" },
  { id: "pop", label: "Pop", hint: "Springy, a little playful" },
  { id: "cinematic", label: "Cinematic", hint: "Slow blur-in, rises" },
  { id: "minimal", label: "Minimal", hint: "Fade only" },
];

/** width / height of a chosen logo file (works for SVG too). */
function measureAspect(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    const done = (v: number | null) => { URL.revokeObjectURL(url); resolve(v); };
    img.onload = () => done(img.naturalWidth > 0 && img.naturalHeight > 0 ? Math.min(20, Math.max(0.05, img.naturalWidth / img.naturalHeight)) : null);
    img.onerror = () => done(null);
    img.src = url;
  });
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const valid = /^#(?:[0-9a-fA-F]{3}){1,2}$/.test(value);
  return (
    <Field label={label}>
      <div className="flex items-center gap-2">
        <input type="color" aria-label={`${label} picker`} value={valid ? (value.length === 4 ? `#${[...value.slice(1)].map((c) => c + c).join("")}` : value) : "#000000"} onChange={(e) => onChange(e.target.value)} className="size-10 shrink-0 cursor-pointer rounded-control border border-line bg-surface p-1" />
        <Input value={value} onChange={(e) => onChange(e.target.value)} spellCheck={false} aria-invalid={!valid} className={cn("font-mono uppercase", !valid && "border-bad")} maxLength={7} />
      </div>
    </Field>
  );
}

function ImageField({ label, hint, value, uploading, onPick, onClear, canClear, clearLabel = "Remove" }: { label: string; hint: string; value: string | null; uploading: boolean; onPick: (f: File) => void; onClear: () => void; canClear?: boolean; clearLabel?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <Field label={label} hint={hint}>
      <div className="flex items-center gap-3">
        <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-control border border-line bg-paper-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {value ? <img src={value} alt="" className="size-full object-contain" /> : <ImagePlus className="size-5 text-mute" />}
        </div>
        <input ref={ref} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) onPick(f); e.target.value = ""; }} />
        <Button variant="outline" size="sm" loading={uploading} onClick={() => ref.current?.click()}>{value ? "Replace" : "Upload"}</Button>
        {(canClear ?? !!value) && <Button variant="ghost" size="sm" onClick={onClear}><Trash2 />{clearLabel}</Button>}
      </div>
    </Field>
  );
}

export function BrandingTab({ event, onSaved }: { event: ConsoleEvent; onSaved: (b: EventBranding) => void }) {
  const [saved, setSaved] = useState(event.branding);
  const [draft, setDraft] = useState(event.branding);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState<"logo" | "background" | "guest" | null>(null);
  const [real, setReal] = useState<WallPhoto[] | null>(null);
  const set = <K extends keyof EventBranding>(k: K, v: EventBranding[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(saved), [draft, saved]);

  // Preview with the event's own photos when it has some.
  useEffect(() => {
    let live = true;
    fetch(`/api/events/${event.slug}/snapshot`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j: { photos?: WallPhoto[] }) => live && setReal(j.photos?.length ? j.photos.slice(-30) : null))
      .catch(() => undefined);
    return () => { live = false; };
  }, [event.slug]);
  // "Full wall" tops the preview up with sample photos so spacing around the logo is easy to judge.
  const [fill, setFill] = useState<"full" | "few">("full");
  const photos = useMemo(() => {
    if (fill === "few") return (real ?? demoPhotos(6)).slice(0, 6);
    const own = real ?? [];
    return own.length >= 60 ? own : [...own, ...demoPhotos(60 - own.length, 100)];
  }, [real, fill]);

  const validColors = [draft.primary_color, draft.accent_color, draft.background_color, draft.border_color].every((c) => /^#(?:[0-9a-fA-F]{3}){1,2}$/.test(c));

  const upload = async (kind: "logo" | "background" | "guest", file: File) => {
    setUploading(kind);
    try {
      // Every guest downloads the capture-page backdrop on venue signal, so shrink it first.
      const toSend = kind === "guest" ? await compressBackdrop(file) : file;
      const url = await uploadBrandAsset(event.id, kind === "logo" ? "logo" : "background", toSend);
      if (kind === "logo") set("logo_aspect", await measureAspect(file));
      set(kind === "logo" ? "logo_url" : kind === "guest" ? "guest_background_url" : "background_image_url", url);
      toast.success("Uploaded. Save to publish it.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setUploading(null);
    }
  };

  const save = async () => {
    setBusy(true);
    try {
      // Send only what changed, so an unrelated edit never depends on newer database columns.
      const changed = Object.fromEntries(
        (Object.keys(draft) as (keyof EventBranding)[]).filter((k) => draft[k] !== saved[k]).map((k) => [k, draft[k]]),
      );
      const res = await api<{ branding: EventBranding }>(`/api/admin/events/${event.id}/branding`, { method: "PATCH", body: changed });
      const next = { ...draft, ...res.branding };
      setSaved(next);
      setDraft(next);
      onSaved(next);
      toast.success("Saved. Open walls update within a second or two.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div className="order-2 grid gap-5 lg:order-1">
        <Card>
          <CardHeader><CardTitle>Logo and words</CardTitle></CardHeader>
          <CardContent className="grid gap-4">
            <ImageField label="Logo" hint="Shown in the centre of the wall. Square works best; PNG with a transparent background is ideal." value={draft.logo_url} uploading={uploading === "logo"} onPick={(f) => upload("logo", f)} onClear={() => { set("logo_url", null); set("logo_aspect", null); }} />
            <SliderRow label="Space around the logo" value={draft.logo_margin} min={0} max={160} step={2} unit="px" onChange={(v) => set("logo_margin", v)} />
            <SliderRow label="Logo size" value={draft.logo_size} min={60} max={260} step={4} unit="px" onChange={(v) => set("logo_size", v)} />
            <Field label="Welcome message" htmlFor="welcome" hint="Guests see this on the upload page."><Input id="welcome" value={draft.welcome_message} maxLength={180} onChange={(e) => set("welcome_message", e.target.value)} /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Hashtag" htmlFor="tag"><Input id="tag" value={draft.hashtag ?? ""} maxLength={80} placeholder="#AmaraAndTunde" onChange={(e) => set("hashtag", e.target.value || null)} /></Field>
              <Field label="Wall footer" htmlFor="footer"><Input id="footer" value={draft.footer_text ?? ""} maxLength={120} placeholder="Scan to add your photo" onChange={(e) => set("footer_text", e.target.value || null)} /></Field>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Guest page</CardTitle></CardHeader>
          <CardContent className="grid gap-3">
            <SwitchRow label="Show a background photo" hint="Behind the upload page, darkened so text stays readable." checked={draft.show_guest_background} onCheckedChange={(v) => set("show_guest_background", v)} />
            {draft.show_guest_background && (
              <ImageField
                label="Background photo"
                hint="A tall (portrait) photo works best. It is resized before upload so guests load it quickly."
                value={draft.guest_background_url ?? DEFAULT_BACKDROP}
                uploading={uploading === "guest"}
                onPick={(f) => upload("guest", f)}
                canClear={!!draft.guest_background_url}
                clearLabel="Use default"
                onClear={() => set("guest_background_url", null)}
              />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Colours</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <ColorField label="Background" value={draft.background_color} onChange={(v) => set("background_color", v)} />
            <ColorField label="Text" value={draft.primary_color} onChange={(v) => set("primary_color", v)} />
            <ColorField label="Accent" value={draft.accent_color} onChange={(v) => set("accent_color", v)} />
            <ColorField label="Photo border" value={draft.border_color} onChange={(v) => set("border_color", v)} />
            <div className="sm:col-span-2">
              <ImageField label="Background image" hint="Optional. Sits behind the photos and shows in the gaps." value={draft.background_image_url} uploading={uploading === "background"} onPick={(f) => upload("background", f)} onClear={() => set("background_image_url", null)} />
            </div>
            <div className="sm:col-span-2">
              <Field label="Background gradient" htmlFor="grad" hint="Optional CSS gradient, for example: linear-gradient(160deg, #0b1020, #1b2a6b)">
                <Input id="grad" value={draft.background_gradient ?? ""} maxLength={300} onChange={(e) => set("background_gradient", e.target.value || null)} />
              </Field>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Layout and motion</CardTitle></CardHeader>
          <CardContent className="grid gap-5">
            <SliderRow label="Gap between photos" value={draft.gap} min={0} max={24} unit="px" onChange={(v) => set("gap", v)} />
            <SliderRow label="Outer padding" value={draft.padding} min={0} max={48} unit="px" onChange={(v) => set("padding", v)} />
            <SliderRow label="Corner radius" value={draft.corner_radius} min={0} max={40} unit="px" onChange={(v) => set("corner_radius", v)} />
            <fieldset>
              <legend className="mb-2 text-sm font-medium">New photo animation</legend>
              <div className="grid grid-cols-2 gap-2">
                {STYLES.map((s) => (
                  <label key={s.id} className={cn("cursor-pointer rounded-control border px-3 py-2.5 transition-colors", draft.animation_style === s.id ? "border-cyano bg-cyano-tint" : "border-line hover:bg-paper-2")}>
                    <input type="radio" name="anim" className="sr-only" checked={draft.animation_style === s.id} onChange={() => set("animation_style", s.id)} />
                    <span className="block text-sm font-semibold">{s.label}</span>
                    <span className="block text-xs text-mute">{s.hint}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <SliderRow label="Animation speed" value={draft.animation_speed} min={0.5} max={2} step={0.1} unit="×" onChange={(v) => set("animation_speed", Math.round(v * 10) / 10)} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>What the wall shows</CardTitle></CardHeader>
          <CardContent className="divide-y divide-line">
            <SwitchRow label="Guest names" checked={draft.show_guest_names} onCheckedChange={(v) => set("show_guest_names", v)} />
            <SwitchRow label="Table or group" checked={draft.show_table_labels} onCheckedChange={(v) => set("show_table_labels", v)} />
            <SwitchRow label="Hashtag" checked={draft.show_hashtag} onCheckedChange={(v) => set("show_hashtag", v)} />
            <SwitchRow label="Footer and QR code" hint="The bottom strip with “Scan to add your photo”." checked={draft.show_footer} onCheckedChange={(v) => set("show_footer", v)} />
            <SwitchRow label="Welcome message on the upload page" checked={draft.show_welcome} onCheckedChange={(v) => set("show_welcome", v)} />
          </CardContent>
        </Card>
      </div>

      <div className="order-1 lg:order-2">
        <div className="sticky top-20 grid gap-3">
          <div className="relative aspect-video overflow-hidden rounded-panel border border-line shadow-lift">
            <MosaicStage key={fill} photos={photos} branding={draft} eventName={event.name} contained instant />
          </div>
          <div role="group" aria-label="Preview amount" className="inline-flex w-fit rounded-control border border-line bg-surface p-1">
            {([["full", "Full wall"], ["few", "First few photos"]] as const).map(([id, label]) => (
              <button key={id} type="button" aria-pressed={fill === id} onClick={() => setFill(id)} className={cn("rounded-md px-3 py-1.5 text-sm font-medium", fill === id ? "bg-ink text-paper" : "text-mute hover:text-ink")}>{label}</button>
            ))}
          </div>
          <p className="text-xs text-mute">{real ? "Preview using your photos, topped up with samples." : "Preview using sample photos."} Changes appear here instantly and on the wall once you save.</p>
          <div className="flex items-center gap-3">
            <Button onClick={save} loading={busy} disabled={!dirty || !validColors}><Save />Save changes</Button>
            {dirty && <Button variant="ghost" onClick={() => setDraft(saved)}>Discard</Button>}
            {!validColors && <span className="text-sm text-bad">Fix the colour values first.</span>}
          </div>
        </div>
      </div>
    </div>
  );
}
