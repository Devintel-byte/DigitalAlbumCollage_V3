import { genUploader } from "uploadthing/client";
import type { OurFileRouter } from "@/lib/uploadthing/core";
import { pickProfile } from "./profile";
import { extFor, processImage } from "./process";

export { DEFAULT_BACKDROP } from "@/lib/backdrop";

/** Resize a guest-page backdrop in the browser (target: well under ~200 KB). */
export async function compressBackdrop(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/svg+xml") throw new Error("Choose a PNG, JPEG or WebP photo.");
  const base = { ...pickProfile(), displayEdge: 1600, displayQuality: 0.68, thumbEdge: 64, thumbQuality: 0.5 };
  let out = await processImage(file, base);
  if (out.display.size > 220 * 1024) out = await processImage(file, { ...base, displayEdge: 1200, displayQuality: 0.6 });
  return new File([out.display], `backdrop.${extFor(out.display)}`, { type: out.display.type });
}

const { uploadFiles } = genUploader<OurFileRouter>({ package: "keepsake-admin" });

/** Uploads a logo or background image straight to UploadThing and returns its URL. */
export async function uploadBrandAsset(eventId: string, kind: "logo" | "background", file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file (PNG, JPEG, WebP or SVG).");
  if (file.size > 4 * 1024 * 1024) throw new Error("That image is over 4 MB. Choose a smaller file.");
  const [res] = await uploadFiles("brandAssetUploader", { files: [file], input: { eventId, kind } });
  const url = res?.serverData?.url;
  if (!url) throw new Error("The upload finished but no URL came back. Try again.");
  return url;
}
