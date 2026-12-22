-- Adds optional department grouping for SOPs
alter table public.sops
  add column if not exists department text;

notify pgrst, 'reload schema';
