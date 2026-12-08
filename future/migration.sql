-- NOT APPLIED. Households for multi-family use. Back up dinner_kv first.
create table public.households(id uuid primary key default gen_random_uuid(), name text not null check (char_length(name) between 1 and 60), invite_code text not null unique, legacy boolean not null default false, created_by uuid references auth.users on delete set null, created_at timestamptz not null default now());
create table public.household_members(user_id uuid primary key references auth.users on delete cascade, household_id uuid not null references public.households on delete cascade, joined_at timestamptz not null default now());
alter table public.households enable row level security; alter table public.household_members enable row level security;
create or replace function public.my_household_id() returns uuid language sql stable security definer set search_path=public as $$ select household_id from public.household_members where user_id=auth.uid() $$;
create policy "own household read" on public.households for select to authenticated using (id=public.my_household_id());
create policy "own membership read" on public.household_members for select to authenticated using (user_id=auth.uid());
-- new_invite_code(), existing family -> legacy household, household_id on dinner_kv (default my_household_id(), PK (household_id,k), v nullable),
-- per-household RLS on dinner_kv, is_dinner_member() -> my_household_id() is not null, my_household(), create_household(text,text[]), join_household(text).
-- Full text: see the Claude session log for 2026-12-08.
