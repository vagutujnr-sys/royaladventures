alter table public.gear_inventory
  add column if not exists description text not null default '',
  add column if not exists image_path text;

update public.gear_inventory
set description = case id
  when 'snorkel-gear-sets' then 'Snorkel mask and fins on a Caribbean beach.'
  when 'paddleboards' then 'Paddleboards ready for the water.'
  when 'kayaks' then 'Visitors kayaking together in clear Caribbean water.'
  when 'beach-chairs' then 'Beach chairs beneath a beach umbrella.'
  when 'beach-umbrellas' then 'A beach umbrella shading a chair.'
  when 'cooler-floatie-bundles' then 'A cooler and floaties on a sandy beach.'
  when 'bikes' then 'Cruiser bikes on a Grand Cayman beach.'
  when 'sea-scooters' then 'Clear Caribbean water for sea scooter adventures.'
  when 'jet-skis' then 'A jet ski in clear turquoise water.'
  when 'fishing-charters' then 'A fishing charter boat on Caribbean water.'
  else description
end
where description = '';

create or replace view public.gear_catalog as
select id, name, description, image_path, unit_label, daily_rate_usd, bookable
from public.gear_inventory;

grant select on public.gear_catalog to anon, authenticated;
grant update (
  name, description, image_path, unit_label, on_hand_quantity,
  unavailable_quantity, low_stock_threshold, daily_rate_usd, bookable
) on public.gear_inventory to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'gear-images',
  'gear-images',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public can read gear images" on storage.objects;
create policy "Public can read gear images" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'gear-images');

drop policy if exists "Admins can upload gear images" on storage.objects;
create policy "Admins can upload gear images" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'gear-images' and public.is_admin());

drop policy if exists "Admins can delete gear images" on storage.objects;
create policy "Admins can delete gear images" on storage.objects
  for delete to authenticated
  using (bucket_id = 'gear-images' and public.is_admin());
