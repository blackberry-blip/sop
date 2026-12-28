begin;
create extension if not exists pgcrypto with schema extensions;
create table if not exists public.outlet_qr_keys (
  outlet_id uuid primary key references public.outlets(id) on delete cascade,
  secret text not null default gen_random_uuid()::text,
  display_key text not null default replace(gen_random_uuid()::text,'-',''));
create table if not exists public.qr_attempts (user_id uuid not null, at timestamptz not null default now());
alter table public.outlet_qr_keys enable row level security;
alter table public.qr_attempts enable row level security;

create or replace function public.qr_code(p_secret text, p_slot bigint) returns text
language sql immutable set search_path = public, extensions as $$
  select lpad(((('x'||substr(encode(hmac(p_slot::text, p_secret, 'sha256'),'hex'),1,8))::bit(32)::bigint) % 1000000)::text, 6, '0') $$;

-- For the display screen: a manager/owner of the outlet, or anyone holding the display key
create or replace function public.get_outlet_qr(p_outlet text, p_key text default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare o outlets; k outlet_qr_keys; boss boolean;
begin
  select * into o from outlets where id::text = p_outlet;
  if o.id is null then return null; end if;
  insert into outlet_qr_keys(outlet_id) values (o.id) on conflict do nothing;
  select * into k from outlet_qr_keys where outlet_id = o.id;
  boss := coalesce(public.is_manager_or_owner() and o.restaurant_id = public.current_restaurant_id(), false);
  if not boss and p_key is distinct from k.display_key then return null; end if;
  return jsonb_build_object('code', qr_code(k.secret, floor(extract(epoch from now())/10)::bigint),
    'display_key', case when boss then k.display_key end);
end $$;

-- Returns the caller's outlet that currently shows this code; 10 tries per minute
create or replace function public.qr_outlet(p_code text) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare digits text := right(regexp_replace(p_code, '\D', '', 'g'), 6);
        slot bigint := floor(extract(epoch from now())/10); found uuid;
begin
  if auth.uid() is null then return null; end if;
  delete from qr_attempts where at < now() - interval '1 minute';
  if (select count(*) from qr_attempts where user_id = auth.uid()) >= 10 then return null; end if;
  insert into qr_attempts(user_id) values (auth.uid());
  select o.id into found from outlets o join outlet_qr_keys k on k.outlet_id = o.id
   where o.restaurant_id = public.current_restaurant_id()
     and digits in (qr_code(k.secret, slot), qr_code(k.secret, slot-1), qr_code(k.secret, slot-2))
   limit 1;
  return found;
end $$;

create or replace function public.check_in(p_code text, p_day text, p_lat float8 default null, p_lng float8 default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare o outlets; dist int; row attendance_logs;
begin
  select * into o from outlets where id = public.qr_outlet(p_code);
  if o.id is null then return jsonb_build_object('error','Code expired or incorrect. Scan the live code.'); end if;
  if abs(p_day::date - current_date) > 1 then return jsonb_build_object('error','Check your phone date.'); end if;
  if o.lat is not null and o.lng is not null then
    if p_lat is null or p_lng is null then return jsonb_build_object('error','Turn on location to check in.'); end if;
    dist := round(6371000 * 2 * asin(sqrt(power(sin(radians(p_lat-o.lat)/2),2)
            + cos(radians(o.lat))*cos(radians(p_lat))*power(sin(radians(p_lng-o.lng)/2),2))));
    if dist > o.radius_meters then return jsonb_build_object('error','You are too far from the outlet.'); end if;
  end if;
  perform set_config('app.trusted', '1', true);
  insert into attendance_logs(restaurant_id, outlet_id, worker_id, day_key, checked_in_at, lat, lng, distance_meters, method)
  values (o.restaurant_id, o.id, auth.uid(), p_day, now(), p_lat, p_lng, dist, 'qr')
  on conflict (worker_id, day_key) do update set checked_out_at = null, outlet_id = excluded.outlet_id
  returning * into row;
  perform set_config('app.trusted', '', true);
  return jsonb_build_object('data', to_jsonb(row));
end $$;
revoke execute on function public.qr_code(text,bigint), public.qr_outlet(text), public.check_in(text,text,float8,float8) from public, anon;
grant execute on function public.qr_outlet(text), public.check_in(text,text,float8,float8) to authenticated;
grant execute on function public.get_outlet_qr(text,text) to anon, authenticated;

-- Check-in only through check_in(); direct updates can only set check-out
drop policy if exists "attendance_insert_self" on public.attendance_logs;
create or replace function public.guard_attendance() returns trigger
language plpgsql security definer set search_path = public as $$
declare out_at timestamptz;
begin
  if auth.uid() is null or current_setting('app.trusted', true) = '1' or tg_op = 'INSERT' then return new; end if;
  out_at := coalesce(old.checked_out_at, case when new.checked_out_at is not null then now() end);
  new := old; new.checked_out_at := out_at;
  return new;
end $$;

drop policy if exists "task_handovers_update_same_restaurant" on public.task_handovers;
create policy "task_handovers_update_same_restaurant" on public.task_handovers for update
  using (restaurant_id = public.current_restaurant_id()
         and (public.is_manager_or_owner() or auth.uid() in (from_worker_id, created_by)))
  with check (restaurant_id = public.current_restaurant_id());

-- Reference files live under {business_id}/refs/...
drop policy if exists "refs_read" on storage.objects;
create policy "refs_read" on storage.objects for select using (bucket_id = 'sop-evidence'
  and (storage.foldername(name))[1] = public.current_restaurant_id()::text and (storage.foldername(name))[2] = 'refs');
drop policy if exists "refs_write" on storage.objects;
create policy "refs_write" on storage.objects for insert with check (bucket_id = 'sop-evidence' and public.is_manager_or_owner()
  and (storage.foldername(name))[1] = public.current_restaurant_id()::text and (storage.foldername(name))[2] = 'refs');
commit;
