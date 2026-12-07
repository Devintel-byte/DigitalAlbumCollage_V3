import { genUploader } from "uploadthing/client";
import type { OurFileRouter } from "@/lib/uploadthing/core";
import { idbAll, idbDelete, idbPut } from "./idb";
import { randomHex } from "./ids";
import { pickProfile, type UploadProfile } from "./profile";
import { extFor, processImage } from "./process";

const { uploadFiles } = genUploader<OurFileRouter>({ package: "keepsake-guest" });

export type UploadStatus = "preparing" | "queued" | "uploading" | "finishing" | "done" | "waiting" | "failed";

export interface UploadItem {
  id: string;
  previewUrl: string;
  status: UploadStatus;
  /** 0-100 while uploading */
  progress: number;
  message?: string;
  /** Set once the server has stored the photo */
  outcome?: "pending" | "approved";
  attempts: number;
}

interface Stored {
  id: string;
  eventSlug: string;
  guestToken: string;
  guestName: string;
  guestTable: string;
  width: number;
  height: number;
  thumb: Blob;
  display: Blob;
  original?: Blob;
  attempts: number;
  nextAttemptAt: number;
  createdAt: number;
}

export interface AddOptions {
  guestName: string;
  guestTable: string;
  /** keep_originals event setting + size cap. Originals go last, at low priority. */
  keepOriginals: boolean;
  maxFileMb: number;
}

const MAX_ATTEMPTS = 8;
const PERMANENT = new Set(["FORBIDDEN", "BAD_REQUEST", "NOT_FOUND", "TOO_LARGE", "TOO_SMALL", "TOO_MANY_FILES", "KEY_TOO_LONG", "FILE_LIMIT_EXCEEDED", "MISSING_ENV", "INVALID_SERVER_CONFIG"]);

function classify(error: unknown): { permanent: boolean; message: string } {
  const e = error as { code?: string; message?: string; name?: string };
  if (e?.code && PERMANENT.has(e.code)) return { permanent: true, message: e.message || "This photo could not be uploaded." };
  return { permanent: false, message: e?.message || "Connection problem." };
}

export function guestToken(): string {
  const key = "keepsake-guest-token";
  try {
    let t = localStorage.getItem(key);
    if (!t || t.length < 16) {
      t = randomHex(32);
      localStorage.setItem(key, t);
    }
    return t;
  } catch {
    // Private mode: a per-tab token still lets uploads work; the IP limit remains in force.
    return randomHex(32);
  }
}

type Listener = () => void;

/** Stable reference: useSyncExternalStore requires the server snapshot to be cached. */
const EMPTY: UploadItem[] = [];

class UploadEngine {
  private views = new Map<string, UploadItem>();
  private stored = new Map<string, Stored>();
  private listeners = new Set<Listener>();
  private snapshot: UploadItem[] = [];
  private active = new Set<string>();
  private seen = new Set<string>();
  private prep: Promise<void> = Promise.resolve();
  private started = false;
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(private eventSlug: string) {}

  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  getSnapshot = () => this.snapshot;
  getServerSnapshot = () => EMPTY;

  private emit() {
    this.snapshot = [...this.views.values()];
    this.listeners.forEach((l) => l());
  }
  private patch(id: string, p: Partial<UploadItem>) {
    const v = this.views.get(id);
    if (!v) return;
    this.views.set(id, { ...v, ...p });
    this.emit();
  }

  async start() {
    if (this.started || typeof window === "undefined") return;
    this.started = true;
    const pump = () => this.pump();
    window.addEventListener("online", pump);
    window.addEventListener("focus", pump);
    window.addEventListener("pageshow", pump);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") pump(); });
    this.timer = setInterval(pump, 4000);

    // Resume anything left from a closed tab or a dropped signal.
    const restored = (await idbAll<Stored>()).filter((s) => s.eventSlug === this.eventSlug).sort((a, b) => a.createdAt - b.createdAt);
    for (const s of restored) {
      if (this.stored.has(s.id)) continue;
      this.stored.set(s.id, { ...s, nextAttemptAt: 0 });
      this.views.set(s.id, {
        id: s.id,
        previewUrl: URL.createObjectURL(s.thumb),
        status: "waiting",
        progress: 0,
        message: "Saved on your phone. Sending now.",
        attempts: s.attempts,
      });
    }
    if (restored.length) this.emit();
    this.pump();
  }

  add(files: File[], opts: AddOptions) {
    for (const file of files) {
      const sig = `${file.name}:${file.size}:${file.lastModified}`;
      if (this.seen.has(sig)) continue; // double-tap / same photo picked twice
      this.seen.add(sig);
      const id = randomHex(16);
      this.views.set(id, { id, previewUrl: URL.createObjectURL(file), status: "preparing", progress: 0, attempts: 0 });
      this.emit();
      // Decode one photo at a time: bounded memory on phones, and the first photo is on its way sooner.
      this.prep = this.prep.then(() => this.prepare(id, file, opts)).catch(() => undefined);
    }
  }

  private async prepare(id: string, file: File, opts: AddOptions) {
    try {
      if (!file.type.startsWith("image/")) throw new Error("That file isn't a photo.");
      const out = await processImage(file, pickProfile());
      const canKeep = opts.keepOriginals && ["image/jpeg", "image/png", "image/webp"].includes(file.type) && file.size <= opts.maxFileMb * 1024 * 1024;
      const record: Stored = {
        id,
        eventSlug: this.eventSlug,
        guestToken: guestToken(),
        guestName: opts.guestName,
        guestTable: opts.guestTable,
        width: out.width,
        height: out.height,
        thumb: out.thumb,
        display: out.display,
        original: canKeep ? file : undefined,
        attempts: 0,
        nextAttemptAt: 0,
        createdAt: Date.now(),
      };
      this.stored.set(id, record);
      await idbPut(record); // durable before we ever touch the network
      this.patch(id, { status: "queued" });
      this.pump();
    } catch (error) {
      this.patch(id, { status: "failed", message: error instanceof Error ? error.message : "This photo could not be prepared." });
    }
  }

  retry(id: string) {
    const s = this.stored.get(id);
    if (!s) return;
    s.attempts = 0;
    s.nextAttemptAt = 0;
    this.patch(id, { status: "queued", attempts: 0, message: undefined });
    this.pump();
  }

  async remove(id: string) {
    const v = this.views.get(id);
    if (v) URL.revokeObjectURL(v.previewUrl);
    this.views.delete(id);
    this.stored.delete(id);
    await idbDelete(id);
    this.emit();
  }

  clearDone() {
    for (const v of [...this.views.values()]) if (v.status === "done") void this.remove(v.id);
  }

  private pump() {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      for (const [id, s] of this.stored) {
        const v = this.views.get(id);
        if (v && (v.status === "queued" || v.status === "waiting") && !this.active.has(id)) {
          this.patch(id, { status: "waiting", message: "Saved on your phone. It will send when you're back online." });
        }
        void s;
      }
      return;
    }
    const profile = pickProfile();
    const now = Date.now();
    for (const [id, s] of this.stored) {
      if (this.active.size >= profile.concurrency) break;
      const v = this.views.get(id);
      if (!v || this.active.has(id)) continue;
      if (v.status !== "queued" && v.status !== "waiting") continue;
      if (s.nextAttemptAt > now) continue;
      void this.run(s, profile);
    }
  }

  private async run(s: Stored, profile: UploadProfile) {
    const id = s.id;
    this.active.add(id);
    this.patch(id, { status: "uploading", progress: 0, message: undefined });

    const ac = new AbortController();
    let stall: ReturnType<typeof setTimeout>;
    const arm = (ms: number) => {
      clearTimeout(stall);
      stall = setTimeout(() => ac.abort(), ms);
    };
    arm(profile.stallMs);

    const mk = (blob: Blob, kind: string) => new File([blob], `${id}.${kind}.${extFor(blob)}`, { type: blob.type });
    try {
      const results = await uploadFiles("eventPhotoUploader", {
        files: [mk(s.thumb, "thumb"), mk(s.display, "display")],
        input: {
          eventSlug: this.eventSlug,
          guestToken: s.guestToken,
          clientPhotoId: id,
          guestName: s.guestName,
          guestTable: s.guestTable,
          width: s.width,
          height: s.height,
        },
        signal: ac.signal,
        onUploadBegin: () => arm(profile.stallMs),
        onUploadProgress: ({ totalProgress }) => {
          // Reaching 100 means the bytes are on UploadThing; we then wait for the server to confirm.
          arm(totalProgress >= 100 ? 45_000 : profile.stallMs);
          this.patch(id, totalProgress >= 100 ? { status: "finishing", progress: 100 } : { progress: Math.round(totalProgress) });
        },
      });
      const display = results.find((r) => r.serverData?.kind === "display") ?? results[results.length - 1];
      const status = display?.serverData?.status === "approved" ? "approved" : "pending";
      this.patch(id, { status: "done", progress: 100, outcome: status, message: undefined });
      this.stored.delete(id);
      await idbDelete(id);
      if (s.original) void this.uploadOriginal(s);
    } catch (error) {
      const { permanent, message } = classify(error);
      if (permanent) {
        this.patch(id, { status: "failed", message });
        this.stored.delete(id);
        await idbDelete(id);
      } else {
        s.attempts += 1;
        if (s.attempts >= MAX_ATTEMPTS) {
          this.patch(id, { status: "failed", attempts: s.attempts, message: "We couldn't reach the network. Your photo is still saved on this phone." });
          await idbPut(s);
        } else {
          const delay = Math.min(60_000, 2000 * 2 ** (s.attempts - 1)) * (0.7 + Math.random() * 0.6);
          s.nextAttemptAt = Date.now() + delay;
          await idbPut(s);
          const online = typeof navigator === "undefined" || navigator.onLine !== false;
          this.patch(id, {
            status: "waiting",
            attempts: s.attempts,
            progress: 0,
            message: online ? "Weak signal. Retrying shortly." : "Saved on your phone. It will send when you're back online.",
          });
        }
      }
    } finally {
      clearTimeout(stall!);
      this.active.delete(id);
      setTimeout(() => this.pump(), 50);
    }
  }

  /** Low priority, best effort, never blocks or affects the guest-visible state. */
  private async uploadOriginal(s: Stored) {
    if (!s.original) return;
    try {
      await uploadFiles("eventPhotoUploader", {
        files: [new File([s.original], `${s.id}.original.${extFor(s.original)}`, { type: s.original.type })],
        input: {
          eventSlug: this.eventSlug,
          guestToken: s.guestToken,
          clientPhotoId: s.id,
          guestName: s.guestName,
          guestTable: s.guestTable,
          width: s.width,
          height: s.height,
        },
      });
    } catch {
      /* the display copy is already on the wall */
    }
  }
}

const engines = new Map<string, UploadEngine>();
export function getUploadEngine(eventSlug: string) {
  let e = engines.get(eventSlug);
  if (!e) engines.set(eventSlug, (e = new UploadEngine(eventSlug)));
  return e;
}
