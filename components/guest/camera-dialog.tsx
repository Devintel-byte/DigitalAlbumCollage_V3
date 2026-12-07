"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Live camera for devices where `<input capture>` does nothing (laptops, desktops).
 * Phones keep using their own camera app, which gives full quality and needs no HTTPS.
 */
export function CameraDialog({ onCapture, onClose, onError }: { onCapture: (file: File) => void; onClose: () => void; onError: (message: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facing, setFacing] = useState<"environment" | "user">("user");
  const [ready, setReady] = useState(false);
  const [canFlip, setCanFlip] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setReady(false);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = stream;
        const v = videoRef.current;
        if (v) { v.srcObject = stream; await v.play().catch(() => undefined); }
        setReady(true);
        const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        if (!cancelled) setCanFlip(devices.filter((d) => d.kind === "videoinput").length > 1);
      } catch (e) {
        const name = (e as DOMException).name;
        onError(
          name === "NotAllowedError" ? "Camera access was blocked. Allow it in your browser's address bar, or choose a photo from your gallery."
          : name === "NotFoundError" ? "No camera was found on this device. Choose a photo from your gallery instead."
          : "The camera couldn't start. Choose a photo from your gallery instead.",
        );
      }
    })();
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facing]);

  useEffect(() => () => streamRef.current?.getTracks().forEach((t) => t.stop()), []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  const snap = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement("canvas");
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext("2d")?.drawImage(v, 0, 0);
    c.toBlob((blob) => {
      if (!blob) return onError("The photo couldn't be captured. Try again.");
      onCapture(new File([blob], `camera-${Date.now()}.jpg`, { type: "image/jpeg", lastModified: Date.now() }));
    }, "image/jpeg", 0.92);
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Take a photo" className="fixed inset-0 z-50 flex flex-col bg-black text-white">
      <div className="relative min-h-0 flex-1">
        <video ref={videoRef} playsInline muted autoPlay className="size-full object-contain" style={{ transform: facing === "user" ? "scaleX(-1)" : undefined }} />
        {!ready && <p className="absolute inset-0 grid place-items-center text-sm opacity-80">Starting camera…</p>}
      </div>
      <div className="flex items-center justify-between gap-4 px-6 py-5">
        <button type="button" onClick={onClose} className="h-11 rounded-full px-5 text-sm font-semibold ring-1 ring-white/30">Cancel</button>
        <button type="button" onClick={snap} disabled={!ready} aria-label="Take photo" className="size-16 rounded-full bg-white ring-4 ring-white/40 transition-transform active:scale-90 disabled:opacity-40" />
        {canFlip
          ? <button type="button" onClick={() => setFacing((f) => (f === "user" ? "environment" : "user"))} className="h-11 rounded-full px-5 text-sm font-semibold ring-1 ring-white/30">Flip</button>
          : <span className="w-[84px]" />}
      </div>
    </div>
  );
}
