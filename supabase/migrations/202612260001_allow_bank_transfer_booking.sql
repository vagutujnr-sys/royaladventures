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
    or v_payment_method not in ('paypal', 'cash', 'card_in_person', 'bank_transfer') then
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