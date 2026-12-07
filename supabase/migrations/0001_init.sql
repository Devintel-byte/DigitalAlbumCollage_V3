-- Live Memory Wall: initial schema
-- Run in Supabase SQL editor (or `supabase db push`).
-- Security model: RLS is enabled on every table. The realtime migration adds
-- column-limited public reads for visible events and approved display photos.
-- Guest writes and admin operations use server code with the service-role key.

create extension if not exists pgcrypto;

-- ---------- helpers ----------
create or replace function set_updated_at() returns trigger as $$
begin new.updated_at = now(); return new; end;
$$ language plpgsql;

-- ---------- events ----------
create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  name text not null check (char_length(name) between 1 and 120),
  event_date date,
  status text not null default 'active' check (status in ('draft','active','paused','ended','archived')),
  uploads_enabled boolean not null default true,
  moderation_required boolean not null default true,
  max_photos_per_guest int not null default 10 check (max_photos_per_guest between 1 and 500),
  max_file_mb int not null default 12 check (max_file_mb between 1 and 64),
  feature_slot_count int not null default 1 check (feature_slot_count between 1 and 4),
  feature_duration_s int not null default 12 check (feature_duration_s between 3 and 120),
  gallery_public boolean not null default false,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger events_updated before update on events for each row execute function set_updated_at();

-- ---------- event_branding ----------
create table if not exists event_branding (
  event_id uuid primary key references events(id) on delete cascade,
  logo_url text,
  logo_size int not null default 120 check (logo_size between 40 and 600), -- px at 1080p baseline
  logo_position_x numeric not null default 0.5 check (logo_position_x between 0 and 1),
  logo_position_y numeric not null default 0.5 check (logo_position_y between 0 and 1),
  primary_color text not null default '#ffffff',
  accent_color text not null default '#f5b942',
  background_color text not null default '#0b0b0f',
  border_color text not null default '#ffffff',
  background_image_url text,
  background_gradient text,
  welcome_message text not null default 'Share a moment from tonight!',
  hashtag text,
  footer_text text,
  show_guest_names boolean not null default true,
  show_table_labels boolean not null default false,
  show_hashtag boolean not null default true,
  show_footer boolean not null default true,
  show_welcome boolean not null default true,
  animation_style text not null default 'smooth' check (animation_style in ('smooth','pop','cinematic','minimal')),
  animation_speed numeric not null default 1 check (animation_speed between 0.5 and 2),
  gap int not null default 6 check (gap between 0 and 32),
  padding int not null default 12 check (padding between 0 and 80),
  corner_radius int not null default 10 check (corner_radius between 0 and 60),
  updated_at timestamptz not null default now()
);
create trigger branding_updated before update on event_branding for each row execute function set_updated_at();

-- ---------- photos ----------
create table if not exists photos (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  file_key text not null,                       -- UploadThing key of original (idempotency)
  guest_token text not null,
  guest_ip_hash text,
  guest_name text,
  guest_table text,
  original_url text not null,
  display_url text not null,
  thumbnail_url text not null,
  width int not null check (width > 0),
  height int not null check (height > 0),
  orientation text not null check (orientation in ('portrait','landscape','square')),
  status text not null default 'pending' check (status in ('pending','approved','rejected','removed')),
  flag text check (flag in ('duplicate','inappropriate')),
  featured boolean not null default false,
  feature_slot int check (feature_slot between 1 and 4),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (event_id, file_key)
);
create index if not exists photos_event_status_idx on photos(event_id, status, created_at desc);
create index if not exists photos_event_approved_idx on photos(event_id, approved_at desc) where status = 'approved';
create index if not exists photos_guest_idx on photos(event_id, guest_token);

-- ---------- admins ----------
create table if not exists admins (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null unique,            -- Supabase Auth user id
  email text not null unique,
  role text not null default 'moderator' check (role in ('owner','moderator')),
  created_at timestamptz not null default now()
);

-- ---------- admin_actions ----------
create table if not exists admin_actions (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references admins(id) on delete set null,
  event_id uuid references events(id) on delete cascade,
  photo_id uuid references photos(id) on delete set null,
  action text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists admin_actions_event_idx on admin_actions(event_id, created_at desc);

-- ---------- feature_slots ----------
create table if not exists feature_slots (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  slot_number int not null check (slot_number between 1 and 4),
  photo_id uuid references photos(id) on delete set null,
  active boolean not null default true,
  started_at timestamptz not null default now(),
  expires_at timestamptz
);
create index if not exists feature_slots_event_idx on feature_slots(event_id, active);
create unique index if not exists feature_slots_event_number_idx on feature_slots(event_id, slot_number);

-- ---------- exports ----------
create table if not exists exports (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  requested_by uuid references admins(id) on delete set null,
  file_url text,
  status text not null default 'ready' check (status in ('pending','ready','failed')),
  photo_count int not null default 0,
  include_statuses text[] not null default '{approved}',
  created_at timestamptz not null default now()
);

-- ---------- RLS: enabled, no policies => anon/authenticated denied; service role bypasses ----------
alter table events enable row level security;
alter table event_branding enable row level security;
alter table photos enable row level security;
alter table admins enable row level security;
alter table admin_actions enable row level security;
alter table feature_slots enable row level security;
alter table exports enable row level security;
