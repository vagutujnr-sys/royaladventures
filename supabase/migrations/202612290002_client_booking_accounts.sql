alter table public.bookings
  add column if not exists customer_user_id uuid references auth.users(id) on delete set null;

create or replace function public.assign_booking_customer_user()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if auth.uid() is not null
    and lower(coalesce(auth.jwt()->>'email', '')) = lower(new.customer_email) then
    new.customer_user_id = auth.uid();
  end if;
  return new;
end;
$$;

revoke all on function public.assign_booking_customer_user() from public, anon, authenticated;
drop trigger if exists assign_booking_customer_user on public.bookings;
create trigger assign_booking_customer_user
  before insert or update of customer_email
  on public.bookings
  for each row execute function public.assign_booking_customer_user();

drop policy if exists "Customers can read own bookings" on public.bookings;
create policy "Customers can read own bookings"
  on public.bookings
  for select
  to authenticated
  using (
    customer_user_id = auth.uid()
    or lower(customer_email) = lower(coalesce(auth.jwt()->>'email', ''))
  );

drop policy if exists "Customers can read own booking items" on public.booking_items;
create policy "Customers can read own booking items"
  on public.booking_items
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.bookings b
      where b.id = booking_items.booking_id
        and (
          b.customer_user_id = auth.uid()
          or lower(b.customer_email) = lower(coalesce(auth.jwt()->>'email', ''))
        )
    )
  );

drop policy if exists "Customers can read own payment events" on public.booking_payment_events;
create policy "Customers can read own payment events"
  on public.booking_payment_events
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.bookings b
      where b.id = booking_payment_events.booking_id
        and (
          b.customer_user_id = auth.uid()
          or lower(b.customer_email) = lower(coalesce(auth.jwt()->>'email', ''))
        )
    )
  );
