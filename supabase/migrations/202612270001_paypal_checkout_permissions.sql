grant select on public.bookings, public.booking_items to service_role;
grant update (paypal_order_id) on public.bookings to service_role;
