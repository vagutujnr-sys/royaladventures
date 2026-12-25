create table if not exists public.payment_method_settings (
  method text primary key check (method in ('paypal', 'cash', 'card_in_person', 'bank_transfer')),
  display_name text not null check (length(btrim(display_name)) between 1 and 60),
  description text not null default '' check (length(description) <= 240),
  enabled boolean not null default true,
  sort_order integer not null default 1 check (sort_order between 1 and 99),
  bank_name text not null default '',
  account_name text not null default '',
  account_number text not null default '',
  branch_name text not null default '',
  swift_code text not null default '',
  bank_instructions text not null default '',
  updated_at timestamptz not null default now(),
  check (
    method <> 'bank_transfer' or not enabled
    or (
      length(btrim(bank_name)) > 0
      and length(btrim(account_name)) > 0
      and length(btrim(account_number)) > 0
    )
  ),
  check (
    length(bank_name) <= 100
    and length(account_name) <= 100
    and length(account_number) <= 64
    and length(branch_name) <= 100
    and length(swift_code) <= 20
    and length(bank_instructions) <= 500
  )
);

insert into public.payment_method_settings
  (method, display_name, description, enabled, sort_order)
values
  ('paypal', 'PayPal', 'Online payment through PayPal.', true, 1),
  ('cash', 'Cash at handoff', 'Pay when gear is delivered or collected.', true, 2),
  ('card_in_person', 'Card at handoff',
   'Pay by card using the team’s terminal. No card details are entered here.', true, 3),
  ('bank_transfer', 'Bank transfer',
   'Transfer payment to our bank account. We will email the transfer details.', false, 4)
on conflict (method) do nothing;

alter table public.bookings
  drop constraint if exists bookings_payment_preference_check,
  add constraint bookings_payment_preference_check
    check (payment_preference in ('paypal', 'cash', 'card_in_person', 'bank_transfer')),
  drop constraint if exists bookings_payment_method_check,
  add constraint bookings_payment_method_check
    check (payment_method is null or payment_method in ('paypal', 'cash', 'card_in_person', 'bank_transfer'));

alter table public.booking_payment_events
  drop constraint if exists booking_payment_events_provider_check,
  add constraint booking_payment_events_provider_check
    check (provider in ('paypal', 'cash', 'card_in_person', 'bank_transfer'));

alter table public.payment_method_settings enable row level security;
revoke all on public.payment_method_settings from public, anon, authenticated;
grant select on public.payment_method_settings to anon, authenticated;
grant update (
  display_name, description, enabled, sort_order,
  bank_name, account_name, account_number, branch_name, swift_code, bank_instructions
)
  on public.payment_method_settings to authenticated;

create policy "Public can read enabled payment methods" on public.payment_method_settings
  for select to anon, authenticated
  using (enabled or public.is_admin());

create policy "Admins can update payment methods" on public.payment_method_settings
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create or replace function public.update_payment_method_timestamp()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.update_payment_method_timestamp() from public, anon, authenticated;
drop trigger if exists update_payment_method_timestamp on public.payment_method_settings;
create trigger update_payment_method_timestamp
  before update on public.payment_method_settings
  for each row execute function public.update_payment_method_timestamp();

create or replace function public.require_enabled_booking_payment_method()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1
    from public.payment_method_settings
    where method = new.payment_preference and enabled
  ) then
    raise exception 'That payment method is no longer available. Choose another option.';
  end if;
  return new;
end;
$$;

revoke all on function public.require_enabled_booking_payment_method() from public, anon, authenticated;

drop trigger if exists require_enabled_booking_payment_method on public.bookings;
create trigger require_enabled_booking_payment_method
  before insert on public.bookings
  for each row execute function public.require_enabled_booking_payment_method();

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
  if p_method not in ('cash', 'card_in_person', 'bank_transfer') or p_amount <= 0 then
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
  if p_method <> 'bank_transfer' then
    perform public.confirm_booking_internal(p_booking_id);
  end if;
  update public.bookings set payment_status = 'paid', payment_method = p_method,
    payment_amount = v_total, payment_currency = 'USD' where id = p_booking_id;
  insert into public.booking_payment_events (booking_id, provider, amount)
    values (p_booking_id, p_method, v_total);
end;
$$;

revoke all on function public.admin_record_offline_payment(uuid, text, numeric) from public, anon;
grant execute on function public.admin_record_offline_payment(uuid, text, numeric) to authenticated;

create or replace function public.admin_confirm_booking(p_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment_preference text;
  v_payment_status text;
begin
  if not public.is_admin() then raise exception 'Admin access required.'; end if;
  select payment_preference, payment_status
    into v_payment_preference, v_payment_status
    from public.bookings where id = p_booking_id;
  if not found then raise exception 'Booking not found.'; end if;
  if v_payment_preference = 'bank_transfer' and v_payment_status <> 'paid' then
    raise exception 'Verify and record the bank transfer before approving this booking.';
  end if;
  perform public.confirm_booking_internal(p_booking_id);
end;
$$;

revoke all on function public.admin_confirm_booking(uuid) from public, anon;
grant execute on function public.admin_confirm_booking(uuid) to authenticated;
