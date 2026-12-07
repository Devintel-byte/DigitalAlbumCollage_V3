import { NextResponse } from "next/server";
import { z } from "zod";

export const hexColor = z.string().regex(/^#(?:[0-9a-fA-F]{3}){1,2}$/, "Use a hex colour such as #1a2b3c.");
const url = z.string().url().max(2048);
const nullableUrl = z.union([url, z.literal(""), z.null()]).transform((v) => v || null);

export const createEventSchema = z.object({
  name: z.string().trim().min(2, "Give the event a name.").max(120),
  eventDate: z.string().date().nullable().optional(),
  moderationRequired: z.boolean().default(true),
  duplicateFrom: z.string().uuid().optional(),
});

export const eventSettingsSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    event_date: z.string().date().nullable(),
    status: z.enum(["active", "paused", "ended", "archived"]),
    moderation_required: z.boolean(),
    max_photos_per_guest: z.number().int().min(1).max(500),
    max_file_mb: z.number().int().min(1).max(64),
    feature_slot_count: z.number().int().min(1).max(4),
    feature_duration_s: z.number().int().min(3).max(120),
    gallery_public: z.boolean(),
    keep_originals: z.boolean(),
    auto_feature: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update.");

export const brandingSchema = z
  .object({
    logo_url: nullableUrl,
    logo_aspect: z.number().min(0.05).max(20).nullable(),
    logo_margin: z.number().int().min(0).max(200),
    logo_size: z.number().int().min(40).max(600),
    logo_position_x: z.number().min(0.1).max(0.9),
    logo_position_y: z.number().min(0.1).max(0.9),
    primary_color: hexColor,
    accent_color: hexColor,
    background_color: hexColor,
    border_color: hexColor,
    background_image_url: nullableUrl,
    guest_background_url: nullableUrl,
    show_guest_background: z.boolean(),
    background_gradient: z.string().max(300).nullable(),
    welcome_message: z.string().trim().max(180),
    hashtag: z.string().trim().max(80).nullable(),
    footer_text: z.string().trim().max(120).nullable(),
    show_guest_names: z.boolean(),
    show_table_labels: z.boolean(),
    show_hashtag: z.boolean(),
    show_footer: z.boolean(),
    show_welcome: z.boolean(),
    animation_style: z.enum(["smooth", "pop", "cinematic", "minimal"]),
    animation_speed: z.number().min(0.5).max(2),
    gap: z.number().int().min(0).max(32),
    padding: z.number().int().min(0).max(80),
    corner_radius: z.number().int().min(0).max(60),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update.");

export const photoActionSchema = z.object({
  photoIds: z.array(z.string().uuid()).min(1).max(100),
  action: z.enum(["approve", "reject", "remove", "restore", "feature", "unfeature", "flag", "unflag"]),
  slot: z.number().int().min(1).max(4).optional(),
  flag: z.enum(["duplicate", "inappropriate"]).optional(),
});

export const confirmSchema = z.object({ confirmation: z.string().min(1).max(160) });

export async function readJson<T extends z.ZodType>(request: Request, schema: T): Promise<{ ok: true; data: z.infer<T> } | { ok: false; response: NextResponse }> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return { ok: false, response: NextResponse.json({ error: "Send a JSON body." }, { status: 400 }) };
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return { ok: false, response: NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid request." }, { status: 400 }) };
  }
  return { ok: true, data: parsed.data };
}
