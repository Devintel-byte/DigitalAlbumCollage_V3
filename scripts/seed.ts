/**
 * Creates a demo event with 24 approved photos so the wall renders without any uploads.
 * The photos are the files in /public/demo, so no UploadThing keys are needed.
 *
 *   1. Sign up in the app first (this attaches the demo event to your account).
 *   2. npm run seed            (uses ADMIN_EMAIL from .env.local, or pass an email: npm run seed -- you@x.com)
 */
import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";

config({ path: ".env.local" });

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local first.");
const base = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");
const supabase = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });

const DIMS: [number, number][] = [
  [600, 800], [800, 600], [600, 900], [800, 530], [600, 800], [900, 600], [800, 800], [600, 800],
  [900, 600], [700, 700], [600, 900], [800, 600], [600, 800], [900, 600], [600, 800], [800, 800],
  [800, 600], [600, 900], [900, 600], [600, 800], [800, 600], [600, 800], [900, 600], [600, 800],
];
const NAMES = ["Maya", "Tunde", "Ines", "Kofi", "Priya", "Leo", "Amara", "Sam", "Noor", "Jules", "Ade", "Rosa"];

async function main() {
  const email = (process.argv[2] || process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  if (!email) throw new Error("Pass the email of an account that has signed up: npm run seed -- you@example.com");
  const { data: admin, error: adminError } = await supabase.from("admins").select("id, auth_user_id").ilike("email", email).maybeSingle();
  if (adminError) throw adminError;
  if (!admin) throw new Error(`No Keepsake account for ${email}. Sign up in the app and open /admin once, then run the seed again.`);

  const slug = `demo-${Math.random().toString(36).slice(2, 8)}`;
  const { data: event, error } = await supabase
    .from("events")
    .insert({ slug, name: "Demo wall", status: "active", uploads_enabled: true, moderation_required: false, created_by: admin.auth_user_id })
    .select("id")
    .single();
  if (error) throw error;

  await supabase.from("event_branding").insert({
    event_id: event.id,
    background_color: "#0b1020", primary_color: "#f3f4f7", accent_color: "#ffb21e", border_color: "#ffffff",
    welcome_message: "Share a moment from tonight.", hashtag: "#KeepsakeDemo", footer_text: "Scan to add your photo",
  });
  await supabase.from("event_members").insert({ event_id: event.id, admin_id: admin.id, role: "owner" });

  const rows = DIMS.map(([width, height], i) => {
    const file = `${base}/demo/p${String(i + 1).padStart(2, "0")}.jpg`;
    const ratio = width / height;
    return {
      event_id: event.id,
      client_photo_id: `seed${String(i).padStart(4, "0")}xxxx`,
      guest_token: "seed-token-0000000000",
      guest_name: NAMES[i % NAMES.length],
      original_url: file, display_url: file, thumbnail_url: file,
      width, height,
      orientation: Math.abs(ratio - 1) < 0.04 ? "square" : ratio > 1 ? "landscape" : "portrait",
      status: "approved",
      approved_at: new Date(Date.now() - (DIMS.length - i) * 60_000).toISOString(),
      created_at: new Date(Date.now() - (DIMS.length - i) * 60_000).toISOString(),
    };
  });
  const { error: photoError } = await supabase.from("photos").insert(rows);
  if (photoError) throw photoError;

  console.log(`Demo event created.\n  Wall:  ${base}/wall/${slug}\n  Guest: ${base}/e/${slug}\n  Admin: ${base}/admin`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
