"use client";

import { useEffect, useState } from "react";

/** Full-screen check of a camera shot before it is sent. */
export function CapturePreview({ file, onRetake, onUse, onCancel }: { file: File; onRetake: () => void; onUse: () => void; onCancel: () => void }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);

  return (
    <div role="dialog" aria-modal="true" aria-label="Check your photo" className="fixed inset-0 z-40 flex justify-center bg-black text-white">
      <div className="flex h-dvh w-full max-w-md flex-col">
        <div className="flex items-center justify-between px-4 pb-2" style={{ paddingTop: "max(env(safe-area-inset-top), 12px)" }}>
          <h2 className="text-base font-semibold">Check your photo</h2>
          <button type="button" onClick={onCancel} aria-label="Discard photo" className="grid size-11 place-items-center rounded-full">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          </button>
        </div>
        <div className="min-h-0 flex-1 px-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {url && <img src={url} alt="The photo you just took" className="size-full rounded-2xl object-contain" />}
        </div>
        <div className="grid grid-cols-[1fr_2fr] gap-3 px-5 pt-4" style={{ paddingBottom: "max(env(safe-area-inset-bottom), 16px)" }}>
          <button type="button" onClick={onRetake} className="h-[4.5rem] rounded-2xl text-base font-semibold ring-1 ring-white/35 transition-transform active:scale-[0.97]">Retake</button>
          <button type="button" onClick={onUse} className="h-[4.5rem] rounded-2xl text-xl font-bold transition-transform active:scale-[0.97]" style={{ background: "var(--brand-accent)", color: "var(--brand-on-accent)" }}>Send photo</button>
        </div>
      </div>
    </div>
  );
}
