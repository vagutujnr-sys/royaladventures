-- Local-only operational fixtures for `supabase db reset`.
-- Do not run these synthetic customers as production bookings.

insert into public.gear_inventory
  (id, name, description, image_path, unit_label, on_hand_quantity, unavailable_quantity,
   low_stock_threshold, daily_rate_usd, bookable)
values
  ('beach-chairs', 'Beach Chairs', 'Beach chairs beneath a beach umbrella.', null, 'chair', 12, 2, 3, 15, true),
  ('beach-umbrellas', 'Beach Umbrellas', 'A beach umbrella shading a chair.', null, 'umbrella', 8, 1, 2, 20, true),
  ('bikes', 'Bike Rentals', 'Cruiser bikes on a Grand Cayman beach.', null, 'bike', 10, 1, 3, 40, true),
  ('kayaks', 'Kayak Rentals', 'Visitors kayaking together in clear Caribbean water.', null, 'kayak', 6, 0, 2, 80, true),
  ('paddleboards', 'Paddleboards & SUPs', 'Paddleboards ready for the water.', null, 'board', 8, 1, 2, 70, true),
  ('sea-scooters', 'Sea Scooter', 'Clear Caribbean water for sea scooter adventures.', null, 'scooter', 5, 0, 1, 120, true),
  ('snorkel-gear-sets', 'Snorkel Gear Sets', 'Snorkel mask and fins on a Caribbean beach.', null, 'set', 18, 1, 4, null, true),
  ('cooler-floatie-bundles', 'Coolers & Floaties', 'A cooler and floaties on a sandy beach.', null, 'bundle', 10, 1, 2, null, true),
  ('jet-skis', 'Jet Ski Rentals', 'A jet ski in clear turquoise water.', null, 'jet ski', 4, 0, 1, null, false),
  ('fishing-charters', 'Fishing Charters', 'A fishing charter boat on Caribbean water.', null, 'charter', 0, 0, 0, null, false)
on conflict (id) do nothing;

insert into public.bookings
  (reference, source, status, customer_name, customer_email, customer_phone,
   dropoff_method, pickup_method, location, notes, payment_preference, payment_status)
values
  ('RA-26001', 'website', 'pending_review', 'Guest 01', 'guest01@example.test',
   '+1-555-0101', 'delivery', 'staff_pickup',
   'Resort delivery location; Resort return location',
   'Seed data: local fixture only; not a customer booking.',
   'paypal', 'pending'),
  ('RA-26002', 'website', 'confirmed', 'Guest 02', 'guest02@example.test',
   '+1-555-0102', 'delivery', 'staff_pickup',
   'Condo delivery location; Condo return location',
   'Seed data: local fixture only; not a customer booking.',
   'paypal', 'pending'),
  ('RA-26003', 'phone', 'confirmed', 'Guest 03', 'guest03@example.test',
   '+1-555-0103', 'customer_pickup', 'customer_dropoff',
   'Shop pickup; Shop return',
   'Seed data: local fixture only; not a customer booking.',
   'cash', 'pending'),
  ('RA-26004', 'phone', 'in_progress', 'Guest 04', 'guest04@example.test',
   '+1-555-0104', 'delivery', 'staff_pickup',
   'Resort delivery location; Resort return location',
   'Seed data: local fixture only; not a customer booking.',
   'card_in_person', 'pending'),
  ('RA-26005', 'phone', 'completed', 'Guest 05', 'guest05@example.test',
   '+1-555-0105', 'customer_pickup', 'customer_dropoff',
   'Shop pickup; Shop return',
   'Seed data: local fixture only; not a customer booking.',
   'cash', 'pending')
on conflict (reference) do nothing;

with seed_items (
  reference, gear_id, quantity, dropoff_offset, pickup_offset,
  dropoff_time, pickup_time, dropoff_status, pickup_status,
  dropoff_location, pickup_location
) as (
  values
    ('RA-26001', 'bikes', 2, 1, 3, time '09:30', time '16:00',
     'scheduled', 'scheduled', 'Resort delivery location', 'Resort return location'),
    ('RA-26001', 'snorkel-gear-sets', 2, 1, 3, time '09:30', time '16:00',
     'scheduled', 'scheduled', 'Resort delivery location', 'Resort return location'),
    ('RA-26002', 'paddleboards', 2, 3, 5, time '10:00', time '15:00',
     'scheduled', 'scheduled', 'Condo delivery location', 'Condo return location'),
    ('RA-26002', 'kayaks', 1, 3, 5, time '10:00', time '15:00',
     'scheduled', 'scheduled', 'Condo delivery location', 'Condo return location'),
    ('RA-26003', 'beach-chairs', 2, 1, 2, time '09:00', time '17:00',
     'ready_for_pickup', 'scheduled', 'Shop pickup', 'Shop return'),
    ('RA-26003', 'beach-umbrellas', 2, 1, 2, time '09:00', time '17:00',
     'ready_for_pickup', 'scheduled', 'Shop pickup', 'Shop return'),
    ('RA-26003', 'cooler-floatie-bundles', 1, 1, 2, time '09:00', time '17:00',
     'ready_for_pickup', 'scheduled', 'Shop pickup', 'Shop return'),
    ('RA-26004', 'jet-skis', 1, 0, 1, time '10:30', time '16:30',
     'delivered', 'scheduled', 'Resort delivery location', 'Resort return location'),
    ('RA-26005', 'bikes', 1, -4, -3, time '09:00', time '17:00',
     'collected', 'returned', 'Shop pickup', 'Shop return')
), cayman_today as (
  select (now() at time zone 'America/Cayman')::date as today
)
insert into public.booking_items
  (booking_id, gear_id, quantity, dropoff_date, pickup_date, daily_rate_usd,
   dropoff_scheduled_at, dropoff_status, dropoff_location,
   pickup_scheduled_at, pickup_status, pickup_location)
select
  b.id,
  si.gear_id,
  si.quantity,
  (ct.today + si.dropoff_offset)::date,
  (ct.today + si.pickup_offset)::date,
  gi.daily_rate_usd,
  ((ct.today + si.dropoff_offset)::date + si.dropoff_time)
    at time zone 'America/Cayman',
  si.dropoff_status,
  si.dropoff_location,
  ((ct.today + si.pickup_offset)::date + si.pickup_time)
    at time zone 'America/Cayman',
  si.pickup_status,
  si.pickup_location
from seed_items si
cross join cayman_today ct
join public.bookings b
  on b.reference = si.reference
  and b.notes = 'Seed data: local fixture only; not a customer booking.'
join public.gear_inventory gi on gi.id = si.gear_id
where not exists (
  select 1
  from public.booking_items existing
  where existing.booking_id = b.id and existing.gear_id = si.gear_id
);
