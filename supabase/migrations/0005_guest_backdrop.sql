-- 0005: backdrop image for the guest capture page. Safe to re-run.
-- NULL url = the built-in camera photo (/backdrops/camera.webp).
alter table event_branding add column if not exists guest_background_url text;
alter table event_branding add column if not exists show_guest_background boolean not null default true;
