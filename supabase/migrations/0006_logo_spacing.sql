-- 0006: adjustable space around the centre logo. Safe to re-run.
alter table event_branding add column if not exists logo_margin int not null default 20 check (logo_margin between 0 and 200);
-- width / height of the logo image, so walls can lay out before the logo has loaded
alter table event_branding add column if not exists logo_aspect real;
