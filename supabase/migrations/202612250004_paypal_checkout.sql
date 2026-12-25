create table if not exists public.paypal_checkout_sessions (
  booking_id uuid primary key references public.bookings(id) on delete cascade,
  token_hash text not null,
  created_at timestamptz not null default now()
);

alter table public.paypal_checkout_sessions enable row level security;
revoke all on public.paypal_checkout_sessions from public, anon, authenticated;
grant select on public.paypal_checkout_sessions to service_role;

create or replace function public.prevent_duplicate_booking_payment()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.payment_status = 'paid' and new.payment_status = 'paid' then
    raise exception 'This booking already has a recorded payment.';
  end if;
  return new;
end;
$$;

drop trigger if exists prevent_duplicate_booking_payment on public.bookings;
create trigger prevent_duplicate_booking_payment
  before update of payment_status, payment_method on public.bookings
  for each row execute function public.prevent_duplicate_booking_payment();

create or replace function public.create_booking_request_with_paypal_token(p_request jsonb)
returns table (booking_id uuid, booking_reference text, paypal_checkout_token text)
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
declare
  v_booking record;
  v_token text;
begin
  select * into v_booking from public.create_booking_request(p_request);
  if not found then return; end if;

  if p_request ->> 'paymentMethod' = 'paypal' then
    v_token := encode(gen_random_bytes(32), 'hex');
    insert into public.paypal_checkout_sessions (booking_id, token_hash)
    values (v_booking.booking_id, encode(digest(v_token, 'sha256'), 'hex'));
  end if;

  return query
    select v_booking.booking_id, v_booking.booking_reference, v_token;
end;
$$;

revoke all on function public.create_booking_request_with_paypal_token(jsonb) from public;
grant execute on function public.create_booking_request_with_paypal_token(jsonb) to anon, authenticated;
