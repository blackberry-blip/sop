-- ============================================================================
-- Fix restaurants_approved_by_fkey so platform_admins users without a row in
-- public.profiles can approve organizations without violating the FK constraint.
-- ============================================================================

alter table public.restaurants
  drop constraint if exists restaurants_approved_by_fkey;

alter table public.restaurants
  add constraint restaurants_approved_by_fkey
  foreign key (approved_by) references auth.users(id) on delete set null;

notify pgrst, 'reload schema';
