create or replace function public.admin_setup_is_open()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Service role required.';
  end if;

  return not exists (select 1 from public.admin_users);
end;
$$;

create or replace function public.claim_initial_admin(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Service role required.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('royal-adventures-initial-admin'),
    0
  );

  if exists (select 1 from public.admin_users) then
    raise exception 'Initial admin setup has already been completed.';
  end if;

  if not exists (select 1 from auth.users where id = p_user_id) then
    raise exception 'Supabase Auth user does not exist.';
  end if;

  insert into public.admin_users (user_id) values (p_user_id);
end;
$$;

revoke all on function public.admin_setup_is_open() from public, anon, authenticated;
revoke all on function public.claim_initial_admin(uuid) from public, anon, authenticated;
grant execute on function public.admin_setup_is_open() to service_role;
grant execute on function public.claim_initial_admin(uuid) to service_role;
