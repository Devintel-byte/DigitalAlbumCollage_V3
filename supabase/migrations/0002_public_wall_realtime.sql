-- Public display walls may read event branding and approved photos only.
-- All guest writes and all admin writes remain server-side.
grant select (
  id, slug, name, event_date, status, uploads_enabled, moderation_required,
  max_photos_per_guest, max_file_mb, feature_slot_count, feature_duration_s,
  gallery_public, created_at, updated_at
) on events to anon, authenticated;
grant select on event_branding to anon, authenticated;
grant select (
  id, event_id, guest_name, guest_table, display_url, thumbnail_url, width,
  height, orientation, status, featured, feature_slot, approved_at, created_at
) on photos to anon, authenticated;

create unique index if not exists feature_slots_event_number_idx
  on feature_slots(event_id, slot_number);

create policy "Public can read visible wall events"
  on events for select
  to anon, authenticated
  using (status in ('active', 'paused', 'ended'));

create policy "Public can read branding for visible wall events"
  on event_branding for select
  to anon, authenticated
  using (
    exists (
      select 1 from events
      where events.id = event_branding.event_id
        and events.status in ('active', 'paused', 'ended')
    )
  );

create policy "Public can read approved wall photos"
  on photos for select
  to anon, authenticated
  using (
    status = 'approved'
    and exists (
      select 1 from events
      where events.id = photos.event_id
        and events.status in ('active', 'paused', 'ended')
    )
  );

do $$
begin
  alter publication supabase_realtime add table public.photos;
exception
  when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.event_branding;
exception
  when duplicate_object then null;
end $$;
