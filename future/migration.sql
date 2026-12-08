-- NOT APPLIED. Households for multi-family use. Back up dinner_kv first.
create table public.households(
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  invite_code text not null unique,
  legacy boolean not null default false,
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now());
create table public.household_members(
  user_id uuid primary key references auth.users on delete cascade,
  household_id uuid not null references public.households on delete cascade,
  joined_at timestamptz not null default now());
create index on public.household_members(household_id);
alter table public.households enable row level security;
alter table public.household_members enable row level security;

create or replace function public.my_household_id() returns uuid
language sql stable security definer set search_path = public as $$
  select household_id from public.household_members where user_id = auth.uid() $$;
create policy "own household read" on public.households for select to authenticated using (id = public.my_household_id());
create policy "own membership read" on public.household_members for select to authenticated using (user_id = auth.uid());

create or replace function public.new_invite_code() returns text
language plpgsql volatile set search_path = public as $$
declare a text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; c text; begin
  loop c := '';
    for i in 1..6 loop c := c || substr(a, 1 + floor(random()*length(a))::int, 1); end loop;
    exit when not exists (select 1 from public.households where invite_code = c);
  end loop; return c; end $$;

-- existing family becomes the legacy household
insert into public.households(name, invite_code, legacy) values ('Kurjata', public.new_invite_code(), true);
insert into public.household_members(user_id, household_id)
  select u.id, (select id from public.households where legacy limit 1)
  from auth.users u join public.dinner_members m on lower(m.email) = lower(u.email);

alter table public.dinner_kv add column household_id uuid references public.households on delete cascade;
update public.dinner_kv set household_id = (select id from public.households where legacy limit 1);
alter table public.dinner_kv alter column household_id set not null;
alter table public.dinner_kv alter column household_id set default public.my_household_id();
alter table public.dinner_kv drop constraint dinner_kv_pkey;
alter table public.dinner_kv add primary key (household_id, k);
alter table public.dinner_kv alter column v drop not null;

drop policy if exists "members read" on public.dinner_kv;
drop policy if exists "members insert" on public.dinner_kv;
drop policy if exists "members update" on public.dinner_kv;
drop policy if exists "members delete" on public.dinner_kv;
create policy "household read" on public.dinner_kv for select to authenticated using (household_id = public.my_household_id());
create policy "household insert" on public.dinner_kv for insert to authenticated with check (household_id = public.my_household_id());
create policy "household update" on public.dinner_kv for update to authenticated using (household_id = public.my_household_id()) with check (household_id = public.my_household_id());
create policy "household delete" on public.dinner_kv for delete to authenticated using (household_id = public.my_household_id());

create or replace function public.is_dinner_member() returns boolean
language sql stable security definer set search_path = public as $$ select public.my_household_id() is not null $$;

create or replace function public.my_household() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('id', h.id, 'name', h.name, 'code', h.invite_code, 'legacy', h.legacy)
  from public.households h where h.id = public.my_household_id() $$;

create or replace function public.create_household(p_name text, p_people text[]) returns json
language plpgsql volatile security definer set search_path = public as $$
declare hid uuid; ppl jsonb := '[]'::jsonb; nm text; i int := 0; begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if public.my_household_id() is not null then raise exception 'already in a family'; end if;
  if p_people is null or array_length(p_people,1) is null or array_length(p_people,1) > 10 then raise exception 'add 1 to 10 people'; end if;
  foreach nm in array p_people loop nm := btrim(nm);
    if nm = '' or char_length(nm) > 30 then raise exception 'bad name'; end if;
    i := i + 1; ppl := ppl || jsonb_build_object('id', 'p'||i, 'n', nm); end loop;
  insert into public.households(name, invite_code, created_by)
    values (left(coalesce(nullif(btrim(p_name),''),'My family'),60), public.new_invite_code(), auth.uid()) returning id into hid;
  insert into public.household_members(user_id, household_id) values (auth.uid(), hid);
  insert into public.dinner_kv(household_id, k, v) values (hid, 'people:all', ppl);
  return public.my_household(); end $$;

create or replace function public.join_household(p_code text) returns json
language plpgsql volatile security definer set search_path = public as $$
declare hid uuid; begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if public.my_household_id() is not null then raise exception 'already in a family'; end if;
  select id into hid from public.households where invite_code = upper(btrim(p_code));
  if hid is null then raise exception 'That family code didn''t match.'; end if;
  insert into public.household_members(user_id, household_id) values (auth.uid(), hid);
  return public.my_household(); end $$;

revoke all on function public.create_household(text, text[]) from public, anon;
revoke all on function public.join_household(text) from public, anon;
revoke all on function public.new_invite_code() from public, anon, authenticated;
grant execute on function public.create_household(text, text[]) to authenticated;
grant execute on function public.join_household(text) to authenticated;
grant execute on function public.my_household() to authenticated;
grant execute on function public.my_household_id() to authenticated;
