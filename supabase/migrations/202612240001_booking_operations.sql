create extension if not exists pgcrypto;

create table if not exists public.gear_inventory (
  id text primary key,
  name text not null unique,
  unit_label text not null,
  on_hand_quantity integer not null default 0 check (on_hand_quantity >= 0),
  unavailable_quantity integer not null default 0 check (unavailable_quantity >= 0),
  low_stock_threshold integer not null default 0 check (low_stock_threshold >= 0),
  daily_rate_usd numeric(10, 2),
  bookable boolean not null default true,
  updated_at timestamptz not null default now(),
  check (unavailable_quantity <= on_hand_quantity)
);

insert into public.gear_inventory
  (id, name, unit_label, on_hand_quantity, unavailable_quantity, low_stock_threshold, daily_rate_usd, bookable)
values
  ('beach-chairs', 'Beach Chairs', 'chair', 12, 2, 3, 15, true),
  ('beach-umbrellas', 'Beach Umbrellas', 'umbrella', 8, 1, 2, 20, true),
  ('bikes', 'Bike Rentals', 'bike', 10, 1, 3, 40, true),
  ('kayaks', 'Kayak Rentals', 'kayak', 6, 0, 2, 80, true),
  ('paddleboards', 'Paddleboards & SUPs', 'board', 8, 1, 2, 70, true),
  ('sea-scooters', 'Sea Scooter', 'scooter', 5, 0, 1, 120, true),
  ('snorkel-gear-sets', 'Snorkel Gear Sets', 'set', 18, 1, 4, null, true),
  ('cooler-floatie-bundles', 'Coolers & Floaties', 'bundle', 10, 1, 2, null, true),
  ('jet-skis', 'Jet Ski Rentals', 'jet ski', 4, 0, 1, null, false),
  ('fishing-charters', 'Fishing Charters', 'charter', 0, 0, 0, null, false)
on conflict (id) do update set
  name = excluded.name,
  unit_label = excluded.unit_label,
  daily_rate_usd = excluded.daily_rate_usd,
  bookable = excluded.bookable;

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (select 1 from public.admin_users where user_id = auth.uid());
$$;
grant execute on function public.is_admin() to anon, authenticated;

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique default ('RA-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  source text not null check (source in ('website', 'admin', 'phone')),
  status text not null default 'pending_review'
    check (status in ('pending_review', 'confirmed', 'in_progress', 'completed', 'cancelled')),
  customer_name text not null,
  customer_email text not null,
  customer_phone text not null default '',
  dropoff_method text not null check (dropoff_method in ('delivery', 'customer_pickup')),
  pickup_method text not null check (pickup_method in ('staff_pickup', 'customer_dropoff')),
  location text not null default '',
  notes text not null default '',
  payment_preference text not null check (payment_preference in ('paypal', 'cash', 'card_in_person')),
  payment_status text not null default 'pending' check (payment_status in ('pending', 'paid', 'failed', 'refunded')),
  payment_method text check (payment_method in ('paypal', 'cash', 'card_in_person')),
  payment_amount numeric(10, 2),
  payment_currency text check (payment_currency in ('USD')),
  paypal_order_id text unique,
  created_at timestamptz not null default now()
);

create table if not exists public.booking_items (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  gear_id text not null references public.gear_inventory(id),
  quantity integer not null check (quantity between 1 and 100),
  dropoff_date date not null,
  pickup_date date not null,
  daily_rate_usd numeric(10, 2),
  dropoff_scheduled_at timestamptz,
  dropoff_status text not null default 'scheduled',
  dropoff_location text not null default '',
  dropoff_assigned_to text not null default '',
  pickup_scheduled_at timestamptz,
  pickup_status text not null default 'scheduled',
  pickup_location text not null default '',
  pickup_assigned_to text not null default '',
  check (pickup_date >= dropoff_date)
);

create table if not exists public.booking_payment_events (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  provider text not null check (provider in ('paypal', 'cash', 'card_in_person')),
  provider_event_id text unique,
  amount numeric(10, 2) not null check (amount >= 0),
  currency text not null default 'USD' check (currency = 'USD'),
  created_at timestamptz not null default now()
);

alter table public.gear_inventory enable row level security;
alter table public.admin_users enable row level security;
alter table public.bookings enable row level security;
alter table public.booking_items enable row level security;
alter table public.booking_payment_events enable row level security;

create policy "Public can read bookable gear" on public.gear_inventory
  for select to anon, authenticated using (bookable or public.is_admin());
create policy "Admins can manage gear" on public.gear_inventory
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Admins can read bookings" on public.bookings
  for select to authenticated using (public.is_admin());
create policy "Admins can update bookings" on public.bookings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Admins can read booking items" on public.booking_items
  for select to authenticated using (public.is_admin());
create policy "Admins can update booking schedules" on public.booking_items
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Admins can read payment events" on public.booking_payment_events
  for select to authenticated using (public.is_admin());

revoke all on public.bookings, public.booking_items, public.booking_payment_events from anon, authenticated;
grant select on public.gear_inventory to anon, authenticated;
grant select on public.bookings, public.booking_items, public.booking_payment_events to authenticated;
grant update (status, location, notes) on public.bookings to authenticated;
grant update (
  dropoff_scheduled_at, dropoff_status, dropoff_location, dropoff_assigned_to,
  pickup_scheduled_at, pickup_status, pickup_location, pickup_assigned_to
) on public.booking_items to authenticated;
grant update (
  on_hand_quantity, unavailable_quantity, low_stock_threshold, daily_rate_usd, bookable
) on public.gear_inventory to authenticated;

create or replace function public.create_booking_request(p_request jsonb)
returns table (booking_id uuid, booking_reference text)
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_booking public.bookings%rowtype;
  v_item jsonb;
  v_gear public.gear_inventory%rowtype;
  v_dropoff date;
  v_pickup date;
  v_quantity integer;
  v_count integer := 0;
  v_today date := (now() at time zone 'America/Cayman')::date;
  v_name text := nullif(btrim(p_request ->> 'name'), '');
  v_email text := lower(nullif(btrim(p_request ->> 'email'), ''));
  v_dropoff_method text := p_request ->> 'dropoffMethod';
  v_pickup_method text := p_request ->> 'pickupMethod';
  v_payment_method text := p_request ->> 'paymentMethod';
begin
  if nullif(p_request ->> 'website', '') is not null then
    return;
  end if;
  if v_name is null or length(v_name) > 100 or v_email is null
    or length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Enter a valid name and email address.';
  end if;
  if v_dropoff_method not in ('delivery', 'customer_pickup')
    or v_pickup_method not in ('staff_pickup', 'customer_dropoff')
    or v_payment_method not in ('paypal', 'cash', 'card_in_person') then
    raise exception 'Choose valid handoff and payment preferences.';
  end if;
  if (v_dropoff_method = 'delivery' or v_pickup_method = 'staff_pickup')
    and nullif(btrim(p_request ->> 'location'), '') is null then
    raise exception 'Enter the delivery or collection address.';
  end if;
  if jsonb_typeof(p_request -> 'items') is distinct from 'array'
    or jsonb_array_length(p_request -> 'items') not between 1 and 10 then
    raise exception 'Select between 1 and 10 gear items.';
  end if;

  insert into public.bookings
    (source, customer_name, customer_email, customer_phone, dropoff_method, pickup_method,
     location, notes, payment_preference)
  values
    (case when public.is_admin() then 'admin' else 'website' end,
     v_name, v_email, coalesce(p_request ->> 'phone', ''), v_dropoff_method, v_pickup_method,
     coalesce(p_request ->> 'location', ''), coalesce(p_request ->> 'notes', ''), v_payment_method)
  returning * into v_booking;

  for v_item in select value from jsonb_array_elements(p_request -> 'items') loop
    v_count := v_count + 1;
    select * into v_gear from public.gear_inventory
      where name = btrim(v_item ->> 'title') and bookable = true;
    if not found then
      raise exception 'This gear item is not currently bookable.';
    end if;
    if coalesce(v_item ->> 'quantity', '') !~ '^\d+$' then
      raise exception 'Enter a valid quantity.';
    end if;
    v_quantity := (v_item ->> 'quantity')::integer;
    if v_quantity not between 1 and 100 then
      raise exception 'Enter a quantity between 1 and 100.';
    end if;
    if (v_item ->> 'dropoffDate') !~ '^\d{4}-\d{2}-\d{2}$'
      or (v_item ->> 'pickupDate') !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'Enter valid rental dates.';
    end if;
    v_dropoff := (v_item ->> 'dropoffDate')::date;
    v_pickup := (v_item ->> 'pickupDate')::date;
    if v_dropoff < v_today or v_pickup < v_dropoff then
      raise exception 'Check the drop-off and pick-up dates.';
    end if;
    insert into public.booking_items
      (booking_id, gear_id, quantity, dropoff_date, pickup_date, daily_rate_usd)
    values
      (v_booking.id, v_gear.id, v_quantity, v_dropoff, v_pickup, v_gear.daily_rate_usd);
  end loop;

  update public.bookings b set
    location = coalesce(p_request ->> 'location', ''),
    notes = coalesce(p_request ->> 'notes', '')
  where b.id = v_booking.id;
  return query select v_booking.id, v_booking.reference;
end;
$$;

create or replace function public.confirm_booking_internal(p_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item record;
  v_stock integer;
  v_reserved integer;
  v_status text;
begin
  select status into v_status from public.bookings where id = p_booking_id for update;
  if not found or v_status = 'cancelled' then
    raise exception 'Booking not found or cancelled.';
  end if;
  if v_status in ('confirmed', 'in_progress') then return; end if;
  perform 1 from public.gear_inventory gi
    where gi.id in (select gear_id from public.booking_items where booking_id = p_booking_id)
    order by gi.id for update;
  for v_item in
    select * from public.booking_items where booking_id = p_booking_id order by gear_id
  loop
    select on_hand_quantity - unavailable_quantity into v_stock
      from public.gear_inventory where id = v_item.gear_id;
    select coalesce(sum(bi.quantity), 0) into v_reserved
      from public.booking_items bi join public.bookings b on b.id = bi.booking_id
      where bi.gear_id = v_item.gear_id and bi.booking_id <> p_booking_id
        and b.status in ('confirmed', 'in_progress')
        and bi.dropoff_date <= v_item.pickup_date and bi.pickup_date >= v_item.dropoff_date;
    if v_reserved + v_item.quantity > v_stock then
      raise exception 'Not enough stock available for % on the requested dates.',
        (select name from public.gear_inventory where id = v_item.gear_id);
    end if;
  end loop;
  update public.bookings set status = 'confirmed' where id = p_booking_id;
end;
$$;

create or replace function public.admin_confirm_booking(p_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Admin access required.'; end if;
  perform public.confirm_booking_internal(p_booking_id);
end;
$$;

create or replace function public.admin_record_offline_payment(
  p_booking_id uuid, p_method text, p_amount numeric
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total numeric(10, 2);
  v_status text;
begin
  if not public.is_admin() then raise exception 'Admin access required.'; end if;
  if p_method not in ('cash', 'card_in_person') or p_amount <= 0 then
    raise exception 'Enter a valid offline payment.';
  end if;
  select status into v_status from public.bookings where id = p_booking_id for update;
  if not found or v_status = 'cancelled' then raise exception 'Booking is not payable.'; end if;
  if exists (
    select 1 from public.booking_items
      where booking_id = p_booking_id and daily_rate_usd is null
  ) then
    raise exception 'Set a daily USD rate for each gear item before recording payment.';
  end if;
  select round(sum(bi.quantity * bi.daily_rate_usd *
    (bi.pickup_date - bi.dropoff_date + 1)), 2) into v_total
    from public.booking_items bi where bi.booking_id = p_booking_id;
  if v_total is null or p_amount <> v_total then
    raise exception 'Payment must match the configured USD rental total.';
  end if;
  perform public.confirm_booking_internal(p_booking_id);
  update public.bookings set payment_status = 'paid', payment_method = p_method,
    payment_amount = v_total, payment_currency = 'USD' where id = p_booking_id;
  insert into public.booking_payment_events (booking_id, provider, amount)
    values (p_booking_id, p_method, v_total);
end;
$$;

create or replace function public.confirm_verified_paypal_payment(
  p_booking_reference text,
  p_order_id text,
  p_capture_id text,
  p_amount numeric,
  p_currency text
)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_booking public.bookings%rowtype;
  v_total numeric(10, 2);
begin
  if auth.role() <> 'service_role' then raise exception 'Payment verification service required.'; end if;
  select * into v_booking from public.bookings
    where reference = p_booking_reference for update;
  if not found or v_booking.paypal_order_id is distinct from p_order_id then
    raise exception 'PayPal order does not match the booking.';
  end if;
  if p_currency is distinct from 'USD' or p_amount is null or p_amount <= 0 then
    raise exception 'PayPal payment has an invalid currency or amount.';
  end if;
  if exists (
    select 1 from public.booking_payment_events where provider_event_id = p_capture_id
  ) then return; end if;
  if exists (
    select 1 from public.booking_items
      where booking_id = v_booking.id and daily_rate_usd is null
  ) then
    raise exception 'The booking has unpriced gear.';
  end if;
  select round(sum(bi.quantity * bi.daily_rate_usd *
    (bi.pickup_date - bi.dropoff_date + 1)), 2) into v_total
    from public.booking_items bi where bi.booking_id = v_booking.id;
  if p_amount <> v_total then raise exception 'PayPal amount does not match the booking total.'; end if;
  perform public.confirm_booking_internal(v_booking.id);
  update public.bookings set payment_status = 'paid', payment_method = 'paypal',
    payment_amount = v_total, payment_currency = 'USD' where id = v_booking.id;
  insert into public.booking_payment_events
    (booking_id, provider, provider_event_id, amount, currency)
  values (v_booking.id, 'paypal', p_capture_id, v_total, 'USD');
end;
$$;

revoke all on function public.create_booking_request(jsonb) from public;
grant execute on function public.create_booking_request(jsonb) to anon, authenticated;
revoke all on function public.confirm_booking_internal(uuid) from public, anon, authenticated;
grant execute on function public.confirm_booking_internal(uuid) to service_role;
revoke all on function public.admin_confirm_booking(uuid) from public, anon;
grant execute on function public.admin_confirm_booking(uuid) to authenticated;
revoke all on function public.admin_record_offline_payment(uuid, text, numeric) from public, anon;
grant execute on function public.admin_record_offline_payment(uuid, text, numeric) to authenticated;
revoke all on function public.confirm_verified_paypal_payment(text, text, text, numeric, text) from public, anon, authenticated;
grant execute on function public.confirm_verified_paypal_payment(text, text, text, numeric, text) to service_role;
