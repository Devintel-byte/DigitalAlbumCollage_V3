-- 0004: self-serve hosts (per-event access), multi-file idempotent photo ingest, originals toggle.
-- Safe to re-run.

-- ---------- event membership (who may administer which event) ----------
create table if not exists event_members (
  event_id uuid not null references events(id) on delete cascade,
  admin_id uuid not null references admins(id) on delete cascade,
  role text not null default 'moderator' check (role in ('owner','moderator')),
  created_at timestamptz not null default now(),
  primary key (event_id, admin_id)
);
create index if not exists event_members_admin_idx on event_members(admin_id);
alter table event_members enable row level security;

-- Backfill: the account that created an event owns it.
insert into event_members (event_id, admin_id, role)
select e.id, a.id, 'owner'
from events e join admins a on a.auth_user_id = e.created_by
on conflict do nothing;

-- ---------- events ----------
alter table events add column if not exists keep_originals boolean not null default false;
alter table events add column if not exists auto_feature boolean not null default false;

-- ---------- photos: one row per client photo, assembled from several files ----------
alter table photos add column if not exists client_photo_id text;
alter table photos add column if not exists file_keys jsonb not null default '{}'::jsonb;
alter table photos alter column file_key drop not null;
alter table photos alter column original_url drop not null;
alter table photos alter column display_url drop not null;
alter table photos alter column thumbnail_url drop not null;
create unique index if not exists photos_client_photo_idx on photos(event_id, client_photo_id);

-- A photo is only ever public once its display image exists.
drop policy if exists "Public can read approved wall photos" on photos;
create policy "Public can read approved wall photos"
  on photos for select
  to anon, authenticated
  using (
    status = 'approved'
    and display_url is not null
    and exists (
      select 1 from events
      where events.id = photos.event_id
        and events.status in ('active', 'paused', 'ended')
    )
  );

-- ---------- atomic, idempotent ingest of one uploaded file ----------
-- Called by the UploadThing callback once per file (thumb / display / original).
-- Retries and out-of-order callbacks converge on the same row.
create or replace function ingest_photo_file(
  p_event_id uuid,
  p_client_photo_id text,
  p_kind text,
  p_url text,
  p_file_key text,
  p_guest_token text,
  p_guest_ip_hash text,
  p_guest_name text,
  p_guest_table text,
  p_width int,
  p_height int,
  p_orientation text,
  p_moderation_required boolean
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v photos%rowtype;
  was_ready boolean;
  was_visible boolean;
begin
  if p_kind not in ('thumb','display','original') then
    raise exception 'invalid kind %', p_kind;
  end if;

  insert into photos (event_id, client_photo_id, guest_token, guest_ip_hash, guest_name, guest_table,
                      width, height, orientation, status)
  values (p_event_id, p_client_photo_id, p_guest_token, p_guest_ip_hash, nullif(p_guest_name,''),
          nullif(p_guest_table,''), p_width, p_height, p_orientation, 'pending')
  on conflict (event_id, client_photo_id) do nothing;

  select * into v from photos
   where event_id = p_event_id and client_photo_id = p_client_photo_id for update;

  was_ready := v.display_url is not null;
  was_visible := v.status = 'approved' and v.display_url is not null;

  update photos set
    thumbnail_url = case when p_kind = 'thumb' then p_url else thumbnail_url end,
    display_url   = case when p_kind = 'display' then p_url else display_url end,
    original_url  = case when p_kind = 'original' then p_url
                         when p_kind = 'display' and original_url is null then p_url
                         else original_url end,
    file_key      = coalesce(file_key, p_file_key),
    file_keys     = file_keys || jsonb_build_object(p_kind, p_file_key),
    status        = case when p_kind = 'display' and status = 'pending' and not p_moderation_required
                         then 'approved' else status end,
    approved_at   = case when p_kind = 'display' and status = 'pending' and not p_moderation_required
                         then now() else approved_at end
  where id = v.id
  returning * into v;

  return jsonb_build_object(
    'photo', to_jsonb(v) - 'guest_token' - 'guest_ip_hash',
    'display_ready', (not was_ready) and v.display_url is not null,
    'became_visible', (not was_visible) and v.status = 'approved' and v.display_url is not null
  );
end;
$$;
revoke all on function ingest_photo_file from public, anon, authenticated;
grant execute on function ingest_photo_file to service_role;
