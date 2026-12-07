-- Remove the demo event seeded by earlier versions and its dependent rows.
delete from public.events where slug = 'demo-night';
