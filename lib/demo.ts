import { DEFAULT_BRANDING, type EventBranding, type WallPhoto } from "@/lib/database/types";

/** 24 demo photos shipped in /public/demo (sizes match the files). Used by the landing hero and auth screens. */
const DIMS: [number, number][] = [
  [600, 800], [800, 600], [600, 900], [800, 530], [600, 800], [900, 600], [800, 800], [600, 800],
  [900, 600], [700, 700], [600, 900], [800, 600], [600, 800], [900, 600], [600, 800], [800, 800],
  [800, 600], [600, 900], [900, 600], [600, 800], [800, 600], [600, 800], [900, 600], [600, 800],
];
const GUESTS = ["Maya", "Tunde", "Ines", "Kofi", "Priya", "Leo", "Amara", "Sam", "Noor", "Jules", "Ade", "Rosa"];

export const DEMO_COUNT = DIMS.length;

export function demoPhoto(n: number): WallPhoto {
  const i = n % DIMS.length;
  const url = `/demo/p${String(i + 1).padStart(2, "0")}.jpg`;
  const [width, height] = DIMS[i];
  return {
    id: `demo-${n}`,
    guest_name: GUESTS[n % GUESTS.length],
    guest_table: null,
    display_url: url,
    thumbnail_url: url,
    width,
    height,
    orientation: width === height ? "square" : width > height ? "landscape" : "portrait",
    status: "approved",
    featured: false,
    feature_slot: null,
    created_at: new Date(1_700_000_000_000 + n * 1000).toISOString(),
  };
}

export const demoPhotos = (count: number, start = 0) => Array.from({ length: count }, (_, i) => demoPhoto(start + i));

export const DEMO_BRANDING: EventBranding = {
  ...DEFAULT_BRANDING,
  background_color: "#0b1020",
  primary_color: "#f3f4f7",
  accent_color: "#ffb21e",
  border_color: "#ffffff",
  gap: 5,
  padding: 8,
  corner_radius: 8,
  logo_size: 120,
  show_guest_names: false,
  show_hashtag: false,
  show_footer: false,
  show_welcome: false,
};
