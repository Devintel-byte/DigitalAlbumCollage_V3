import { z } from "zod";

export const PHOTO_KINDS = ["thumb", "display", "original"] as const;
export type PhotoKind = (typeof PHOTO_KINDS)[number];

export const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

/** Sent once per upload request; the same metadata applies to every file in the request. */
export const uploadMetadataSchema = z.object({
  eventSlug: z.string().regex(/^[a-z0-9][a-z0-9-]{1,62}$/),
  guestToken: z.string().min(16).max(128),
  /** Client-generated id; makes retries idempotent and links the thumb/display/original files. */
  clientPhotoId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
  guestName: z.string().trim().max(80).optional().default(""),
  guestTable: z.string().trim().max(80).optional().default(""),
  width: z.number().int().min(1).max(12000),
  height: z.number().int().min(1).max(12000),
});
export type UploadMetadata = z.infer<typeof uploadMetadataSchema>;

export const photoOrientation = (width: number, height: number) => {
  const ratio = width / height;
  return Math.abs(ratio - 1) < 0.04 ? "square" : ratio > 1 ? "landscape" : "portrait";
};

/** File names are `${clientPhotoId}.${kind}.${ext}` */
export function kindFromFileName(name: string, clientPhotoId: string): PhotoKind | null {
  if (!name.startsWith(`${clientPhotoId}.`)) return null;
  const kind = name.slice(clientPhotoId.length + 1).split(".")[0];
  return (PHOTO_KINDS as readonly string[]).includes(kind) ? (kind as PhotoKind) : null;
}
