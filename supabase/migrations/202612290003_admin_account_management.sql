create or replace function public.admin_grant_access(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Service role required.';
  end if;
  insert into public.admin_users (user_id)
  values (p_user_id)
  on conflict (user_id) do nothing;
end;
$$;

create or replace function public.admin_list_ids()
returns table (user_id uuid)
language sql
security definer
set search_path = public
as $$
  select au.user_id
  from public.admin_users au
  order by au.created_at;
$$;

revoke all on function public.admin_grant_access(uuid) from public, anon, authenticated;
revoke all on function public.admin_list_ids() from public, anon, authenticated;
grant execute on function public.admin_grant_access(uuid) to service_role;
grant execute on function public.admin_list_ids() to service_role;
