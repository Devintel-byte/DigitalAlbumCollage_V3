"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { luminance, readableOn, withAlpha } from "@/lib/color";
import { DEFAULT_BACKDROP } from "@/lib/backdrop";
import { CapturePreview } from "./capture-preview";
import { formatEventDate } from "@/lib/utils";
import { CameraDialog } from "./camera-dialog";
import type { MemoryEvent } from "@/lib/database/types";
import type { UploadItem } from "@/lib/upload/queue";
import { useUploadQueue } from "./use-upload-queue";

type Gate = "open" | "paused" | "ended";

const ACCEPT = "image/jpeg,image/png,image/webp";

function statusLine(item: UploadItem, moderation: boolean) {
  switch (item.status) {
    case "preparing": return "Getting your photo ready";
    case "queued": return "Waiting to send";
    case "uploading": return `Sending ${item.progress}%`;
    case "finishing": return "Almost there";
    case "waiting": return item.message ?? "Will retry shortly";
    case "failed": return item.message ?? "Couldn't send";
    case "done": return item.outcome === "approved" || !moderation
      ? "Your photo has been sent to the wall."
      : "Thanks—your photo is awaiting approval.";
  }
}

const CameraIcon = () => (
  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M4 8h3l1.6-2.2h6.8L17 8h3a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 20 19H4a1.5 1.5 0 0 1-1.5-1.5v-8A1.5 1.5 0 0 1 4 8Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /><circle cx="12" cy="13.2" r="3.4" stroke="currentColor" strokeWidth="1.8" /></svg>
);
const GalleryIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden><rect x="3" y="4" width="18" height="16" rx="2.5" stroke="currentColor" strokeWidth="1.8" /><circle cx="9" cy="10" r="1.6" fill="currentColor" /><path d="m4 17 5-4.5 3.5 3L16 12l4 4" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" /></svg>
);

export function GuestCapture({ event, gate, canUpload }: { event: MemoryEvent; gate: Gate; canUpload: boolean }) {
  const b = event.branding;
  const { items, online, add, retry, remove } = useUploadQueue(event.slug);
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [table, setTable] = useState("");
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  /** a camera shot waiting for the guest to confirm */
  const [staged, setStaged] = useState<File | null>(null);
  const [backdropFailed, setBackdropFailed] = useState(false);

  // Remember who the guest is between visits.
  useEffect(() => {
    try {
      setName(localStorage.getItem("keepsake-guest-name") ?? "");
      setTable(localStorage.getItem("keepsake-guest-table") ?? "");
    } catch { /* storage unavailable */ }
  }, []);

  // Wake the upload endpoint (cold start) and register the offline shell, once the page is idle.
  useEffect(() => {
    const idle = (cb: () => void) => ("requestIdleCallback" in window ? window.requestIdleCallback(cb) : setTimeout(cb, 800));
    idle(() => {
      void fetch("/api/uploadthing", { method: "GET", cache: "no-store" }).catch(() => undefined);
      if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
        void navigator.serviceWorker.register("/sw.js", { scope: "/e/" }).catch(() => undefined);
      }
    });
  }, []);

  const accent = b.accent_color;
  const backdrop = b.show_guest_background && !backdropFailed ? b.guest_background_url || DEFAULT_BACKDROP : null;
  // Over a darkened photo the text has to be light, even if the event's own text colour is dark.
  const fg = backdrop && luminance(b.primary_color) < 0.45 ? "#f7f7f5" : b.primary_color;
  const base = backdrop && luminance(b.background_color) > 0.18 ? "#0c0d10" : b.background_color;
  const style = {
    "--brand-bg": base,
    "--brand-fg": fg,
    "--brand-accent": accent,
    // accent used as text: lightened when it is too dark to read on a dark page
    "--brand-accent-text": luminance(base) < 0.2 && luminance(accent) < 0.3 ? `color-mix(in srgb, ${accent} 40%, white)` : accent,
    "--brand-on-accent": readableOn(accent),
    "--brand-soft": withAlpha(fg, backdrop ? 0.12 : 0.08),
    "--brand-line": withAlpha(fg, backdrop ? 0.26 : 0.18),
    "--brand-mute": withAlpha(fg, backdrop ? 0.84 : 0.68),
  } as CSSProperties;

  const pick = (files: File[]) => {
    if (!files.length) return;
    setNotice(null);
    if (files.some((f) => !f.type.startsWith("image/"))) setNotice("Only photos can be added. JPEG, PNG and WebP work best.");
    try {
      localStorage.setItem("keepsake-guest-name", name);
      localStorage.setItem("keepsake-guest-table", table);
    } catch { /* ignore */ }
    add(files.filter((f) => f.type.startsWith("image/")), { guestName: name.trim(), guestTable: table.trim(), keepOriginals: event.keep_originals, maxFileMb: event.max_file_mb });
  };

  /** Camera shots are previewed first; the guest chooses to send or retake. */
  const stage = (file: File | undefined) => {
    if (!file) return;
    setNotice(null);
    if (!file.type.startsWith("image/")) return setNotice("That file isn't a photo.");
    setStaged(file);
  };

  const openCamera = () => {
    setNotice(null);
    const phone = window.matchMedia("(pointer: coarse)").matches;
    if (phone) { cameraRef.current?.click(); return; } // the phone's own camera app
    if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) {
      setNotice("This browser can't open the camera on this page (it needs HTTPS). Choose a photo from your gallery instead.");
      galleryRef.current?.click();
      return;
    }
    setCameraOpen(true);
  };

  const open = gate === "open";
  const disabled = !open || !canUpload;
  const sentCount = items.filter((i) => i.status === "done").length;
  const pendingCount = items.filter((i) => i.status !== "done" && i.status !== "failed").length;
  const who = [name.trim(), table.trim()].filter(Boolean).join(" · ");
  const field = "h-12 w-full rounded-xl border bg-transparent px-3.5 text-base outline-none focus:border-[color:var(--brand-accent)]";

  return (
    // Fixed, full-height "app screen". On a desktop browser it shows as a centred phone-width column.
    <div className="fixed inset-0 flex justify-center" style={{ ...style, background: "var(--brand-bg)", color: "var(--brand-fg)", WebkitTapHighlightColor: "transparent", touchAction: "manipulation" }}>
      <div className="relative isolate flex h-dvh w-full max-w-md flex-col sm:border-x" style={{ borderColor: "var(--brand-line)" }}>
        {backdrop && (
          <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
            {/* low priority: the backdrop must never compete with the guest's own uploads */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={backdrop}
              alt=""
              decoding="async"
              fetchPriority="low"
              ref={(img) => { if (img?.complete && img.naturalWidth === 0) setBackdropFailed(true); }}
              onError={() => setBackdropFailed(true)}
              className="size-full object-cover"
            />
            <div className="absolute inset-0" style={{ background: `linear-gradient(180deg, ${withAlpha(base, 0.72)} 0%, ${withAlpha(base, 0.66)} 35%, ${withAlpha(base, 0.84)} 70%, ${withAlpha(base, 0.95)} 100%)` }} />
          </div>
        )}
        <header className="flex shrink-0 items-center gap-3 px-5 pb-3" style={{ paddingTop: "max(env(safe-area-inset-top), 16px)" }}>
          {b.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-xl" style={{ background: "var(--brand-soft)" }}>
              <img src={b.logo_url} alt="" width={36} height={36} className="size-9 object-contain" />
            </span>
          ) : (
            <span aria-hidden className="grid size-10 place-items-center rounded-xl text-base font-bold" style={{ background: "var(--brand-accent)", color: "var(--brand-on-accent)" }}>
              {event.name.slice(0, 1).toUpperCase()}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-bold leading-tight tracking-tight" style={{ fontVariationSettings: '"wdth" 88' }}>{event.name}</h1>
            {event.event_date && <p className="truncate text-xs" style={{ color: "var(--brand-mute)" }}>{formatEventDate(event.event_date)}</p>}
          </div>
          {!online && <span className="shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold" style={{ background: "var(--brand-soft)" }}>Offline</span>}
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4" aria-label="Your photos">
          {!online && (
            <p role="status" className="mb-4 rounded-xl px-4 py-3 text-sm" style={{ background: "var(--brand-soft)", border: "1px solid var(--brand-line)" }}>
              You&apos;re offline. Photos are saved on this phone and send on their own when the signal returns.
            </p>
          )}

          {items.length === 0 && (
            <div className="flex min-h-[40dvh] flex-col justify-center py-6">
              {open && b.show_welcome && <p className="text-[1.75rem] font-semibold leading-tight tracking-tight" style={{ fontVariationSettings: '"wdth" 90' }}>{b.welcome_message}</p>}
              {b.show_hashtag && b.hashtag && <p className="mt-3 text-base font-medium" style={{ color: "var(--brand-accent-text)" }}>{b.hashtag}</p>}
              {open && <p className="mt-4 text-sm" style={{ color: "var(--brand-mute)" }}>Tap <strong>Take a photo</strong> below, or pick photos you already have. They appear on the big screen{event.moderation_required ? " once the host approves them" : " within seconds"}.</p>}
              {!open && (
                <section className="rounded-2xl p-5" style={{ background: "var(--brand-soft)", border: "1px solid var(--brand-line)" }} aria-live="polite">
                  <h2 className="text-xl font-semibold">{gate === "ended" ? "This album is closed" : "Uploads are paused"}</h2>
                  <p className="mt-1.5 text-sm" style={{ color: "var(--brand-mute)" }}>
                    {gate === "ended" ? `${event.name} has ended. Thank you for sharing your moments.` : "The host has paused new photos for a moment. Check back soon, or ask someone at the event."}
                  </p>
                </section>
              )}
            </div>
          )}

          {items.length > 0 && (
            <section className="pt-1" aria-live="polite">
              <h2 className="mb-3 text-sm font-semibold" style={{ color: "var(--brand-mute)" }}>
                {pendingCount ? `Sending ${pendingCount} ${pendingCount === 1 ? "photo" : "photos"}` : `${sentCount} sent`}
              </h2>
              <ul className="grid gap-2.5">
                {[...items].reverse().map((item) => (
                  <li key={item.id} className="flex items-center gap-3 rounded-2xl p-2.5" style={{ background: "var(--brand-soft)" }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={item.previewUrl} alt="" className="size-16 shrink-0 rounded-xl object-cover" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium leading-snug" style={item.status === "failed" ? { color: "#ff8a8a" } : undefined}>{statusLine(item, event.moderation_required)}</p>
                      {(item.status === "uploading" || item.status === "finishing" || item.status === "preparing") && (
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full" style={{ background: "var(--brand-line)" }} role="progressbar" aria-valuenow={item.progress} aria-valuemin={0} aria-valuemax={100}>
                          <div className="h-full rounded-full transition-[width] duration-300" style={{ width: `${item.status === "preparing" ? 8 : item.progress}%`, background: "var(--brand-accent)" }} />
                        </div>
                      )}
                    </div>
                    {item.status === "failed" && item.attempts > 0 && (
                      <button type="button" onClick={() => retry(item.id)} className="h-11 rounded-xl px-4 text-sm font-semibold" style={{ background: "var(--brand-accent)", color: "var(--brand-on-accent)" }}>Retry</button>
                    )}
                    {(item.status === "failed" || item.status === "done") && (
                      <button type="button" aria-label="Remove from list" onClick={() => remove(item.id)} className="grid size-11 place-items-center rounded-xl" style={{ color: "var(--brand-mute)" }}>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {open && b.show_hashtag && b.hashtag && <p className="mt-5 text-center text-sm font-medium" style={{ color: "var(--brand-accent-text)" }}>{b.hashtag}</p>}
            </section>
          )}

          <p className="mt-6 text-center text-xs" style={{ color: "var(--brand-mute)" }}>
            By sharing you confirm you have permission to share these photos.
          </p>
        </main>

        {open && (
          <div className="shrink-0 border-t px-5 pt-3" style={{ borderColor: "var(--brand-line)", background: "var(--brand-bg)", paddingBottom: "max(env(safe-area-inset-bottom), 16px)" }}>
            <input ref={cameraRef} type="file" accept={ACCEPT} capture="environment" className="sr-only" tabIndex={-1} onChange={(e) => { stage(e.target.files?.[0]); e.target.value = ""; }} />
            <input ref={galleryRef} type="file" accept={ACCEPT} multiple className="sr-only" tabIndex={-1} onChange={(e) => { pick(Array.from(e.target.files ?? [])); e.target.value = ""; }} />

            {notice && <p role="alert" className="mb-2 text-sm" style={{ color: "var(--brand-accent-text)" }}>{notice}</p>}
            {!canUpload && <p role="alert" className="mb-2 text-sm" style={{ color: "var(--brand-mute)" }}>Uploads aren&apos;t set up for this event yet. Please tell the host.</p>}

            <button type="button" onClick={() => setDetailsOpen((v) => !v)} aria-expanded={detailsOpen} className="mb-3 flex h-10 w-full items-center justify-between rounded-xl px-3.5 text-sm font-medium" style={{ background: "var(--brand-soft)" }}>
              <span className="truncate">{who ? `Sharing as ${who}` : "Add your name or table (optional)"}</span>
              <svg className={`shrink-0 transition-transform ${detailsOpen ? "rotate-180" : ""}`} width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden><path d="m6 9 6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
            </button>
            {detailsOpen && (
              <div className="mb-3 grid grid-cols-2 gap-2.5">
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" placeholder="Your name" aria-label="Your name" className={field} style={{ borderColor: "var(--brand-line)" }} />
                <input value={table} onChange={(e) => setTable(e.target.value)} maxLength={80} placeholder="Table or group" aria-label="Table or group" className={field} style={{ borderColor: "var(--brand-line)" }} />
              </div>
            )}

            <div className="grid grid-cols-[1fr_2fr] gap-3">
              <button type="button" disabled={disabled} onClick={() => galleryRef.current?.click()} className="flex h-[4.5rem] flex-col items-center justify-center gap-1 rounded-2xl text-sm font-semibold transition-transform active:scale-[0.97] disabled:opacity-50" style={{ border: "1.5px solid var(--brand-line)", background: "var(--brand-soft)" }}>
                <GalleryIcon />Gallery
              </button>
              <button type="button" disabled={disabled} onClick={openCamera} className="flex h-[4.5rem] items-center justify-center gap-3 rounded-2xl text-xl font-bold transition-transform active:scale-[0.97] disabled:opacity-50" style={{ background: "var(--brand-accent)", color: "var(--brand-on-accent)" }}>
                <CameraIcon />Take a photo
              </button>
            </div>
          </div>
        )}
      </div>

      {staged && (
        <CapturePreview
          file={staged}
          onCancel={() => setStaged(null)}
          onRetake={() => { setStaged(null); openCamera(); }}
          onUse={() => { pick([staged]); setStaged(null); }}
        />
      )}

      {cameraOpen && (
        <CameraDialog
          onClose={() => setCameraOpen(false)}
          onError={(m) => { setCameraOpen(false); setNotice(m); }}
          onCapture={(file) => { setCameraOpen(false); stage(file); }}
        />
      )}
    </div>
  );
}
