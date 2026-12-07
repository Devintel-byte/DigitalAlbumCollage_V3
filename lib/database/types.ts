export type EventStatus = "draft" | "active" | "paused" | "ended" | "archived";
export type PhotoStatus = "pending" | "approved" | "rejected" | "removed";
export type PhotoOrientation = "portrait" | "landscape" | "square";
export type AnimationStyle = "smooth" | "pop" | "cinematic" | "minimal";

export interface EventBranding {
  logo_url: string | null;
  logo_size: number;
  /** width / height of the logo image; null until known */
  logo_aspect: number | null;
  /** space between the logo frame and the photos, px at 1080p */
  logo_margin: number;
  logo_position_x: number;
  logo_position_y: number;
  primary_color: string;
  accent_color: string;
  background_color: string;
  border_color: string;
  background_image_url: string | null;
  background_gradient: string | null;
  /** guest capture page backdrop; null = built-in camera photo */
  guest_background_url: string | null;
  show_guest_background: boolean;
  welcome_message: string;
  hashtag: string | null;
  footer_text: string | null;
  show_guest_names: boolean;
  show_table_labels: boolean;
  show_hashtag: boolean;
  show_footer: boolean;
  show_welcome: boolean;
  animation_style: AnimationStyle;
  animation_speed: number;
  gap: number;
  padding: number;
  corner_radius: number;
}

export interface MemoryEvent {
  id: string;
  slug: string;
  name: string;
  event_date: string | null;
  status: EventStatus;
  uploads_enabled: boolean;
  moderation_required: boolean;
  max_photos_per_guest: number;
  max_file_mb: number;
  feature_slot_count: number;
  feature_duration_s: number;
  gallery_public: boolean;
  keep_originals: boolean;
  auto_feature: boolean;
  branding: EventBranding;
}

export interface WallPhoto {
  id: string;
  guest_name: string | null;
  guest_table: string | null;
  display_url: string;
  thumbnail_url: string;
  width: number;
  height: number;
  orientation: PhotoOrientation;
  status: PhotoStatus;
  featured: boolean;
  feature_slot: number | null;
  created_at: string;
}

export const DEFAULT_BRANDING: EventBranding = {
  logo_url: null,
  logo_aspect: null,
  logo_margin: 20,
  logo_size: 112,
  logo_position_x: 0.5,
  logo_position_y: 0.5,
  primary_color: "#f3f5ef",
  accent_color: "#c5df6a",
  background_color: "#101815",
  border_color: "#f3f5ef",
  background_image_url: null,
  background_gradient: null,
  guest_background_url: null,
  show_guest_background: true,
  welcome_message: "Share a moment from tonight.",
  hashtag: "#TogetherTonight",
  footer_text: "Scan to add your photo",
  show_guest_names: true,
  show_table_labels: false,
  show_hashtag: true,
  show_footer: true,
  show_welcome: true,
  animation_style: "smooth",
  animation_speed: 1,
  gap: 7,
  padding: 14,
  corner_radius: 10,
};

