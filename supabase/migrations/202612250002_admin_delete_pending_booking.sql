create or replace function public.admin_delete_pending_booking(p_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Admin access required.';
  end if;

  delete from public.bookings
  where id = p_booking_id
    and status = 'pending_review'
    and payment_status = 'pending';

  if not found then
    raise exception 'Only unpaid booking requests awaiting review can be deleted.';
  end if;
end;
$$;

revoke all on function public.admin_delete_pending_booking(uuid) from public, anon;
grant execute on function public.admin_delete_pending_booking(uuid) to authenticated;
