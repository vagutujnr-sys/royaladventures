-- Create this administrator in Supabase Auth first and set its password there.
-- This grants database admin access; it does not create or store credentials.
-- Replace the email below with the intended administrator before running.
do $$
declare
  v_admin_email text := 'replace-with-admin-email@example.com';
  v_user_id uuid;
begin
  select id into v_user_id
  from auth.users
  where lower(email) = lower(v_admin_email);

  if v_user_id is null then
    raise exception 'No Supabase Auth user exists for %.', v_admin_email;
  end if;

  insert into public.admin_users (user_id)
  values (v_user_id)
  on conflict (user_id) do nothing;
end
$$;
