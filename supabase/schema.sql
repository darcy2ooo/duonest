-- DuoNest schema: one home, two members, everything else stored as small JSON entities.

create table if not exists public.homes (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  created_at timestamptz not null default now()
);

create table if not exists public.members (
  home_id uuid not null references public.homes on delete cascade,
  user_id uuid not null unique references auth.users on delete cascade,
  slot text not null check (slot in ('d','b')),
  name text not null,
  created_at timestamptz not null default now(),
  primary key (home_id, slot)
);

create table if not exists public.entities (
  id uuid primary key,
  home_id uuid not null references public.homes on delete cascade,
  kind text not null,
  data jsonb not null default '{}'::jsonb,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);
create index if not exists entities_home_idx on public.entities (home_id);

create table if not exists public.push_subs (
  endpoint text primary key,
  user_id uuid not null references auth.users on delete cascade,
  home_id uuid not null references public.homes on delete cascade,
  sub jsonb not null,
  created_at timestamptz not null default now()
);

-- server-only values (VAPID keys, cron secret). RLS on, no policies: only the service role can read.
create table if not exists public.app_secrets (k text primary key, v text not null);
create table if not exists public.digest_log (home_id uuid not null, day date not null, kind text not null, primary key (home_id, day, kind));

create or replace function public.my_home() returns uuid
language sql stable security definer set search_path = public as $$
  select home_id from public.members where user_id = auth.uid()
$$;

alter table public.homes enable row level security;
alter table public.members enable row level security;
alter table public.entities enable row level security;
alter table public.push_subs enable row level security;
alter table public.app_secrets enable row level security;
alter table public.digest_log enable row level security;

drop policy if exists homes_read on public.homes;
create policy homes_read on public.homes for select to authenticated using (id = public.my_home());

drop policy if exists members_read on public.members;
create policy members_read on public.members for select to authenticated using (home_id = public.my_home());
drop policy if exists members_update on public.members;
create policy members_update on public.members for update to authenticated
  using (home_id = public.my_home()) with check (home_id = public.my_home());

drop policy if exists entities_all on public.entities;
create policy entities_all on public.entities for all to authenticated
  using (home_id = public.my_home()) with check (home_id = public.my_home());

drop policy if exists push_own on public.push_subs;
create policy push_own on public.push_subs for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and home_id = public.my_home());

-- create a home: caller becomes slot 'd', gets a 6-digit pairing code
create or replace function public.create_home(my_name text)
returns json language plpgsql security definer set search_path = public as $$
declare h uuid; c text;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if exists (select 1 from members where user_id = auth.uid()) then raise exception 'already in a home'; end if;
  loop
    c := lpad((floor(random() * 1000000))::int::text, 6, '0');
    exit when not exists (select 1 from homes where code = c);
  end loop;
  insert into homes (code) values (c) returning id into h;
  insert into members (home_id, user_id, slot, name) values (h, auth.uid(), 'd', left(trim(my_name), 12));
  return json_build_object('home_id', h, 'code', c, 'slot', 'd');
end $$;

-- join with a code. If the second seat is taken, a member with the same name can re-claim
-- their seat (for a new phone or cleared Safari data).
create or replace function public.join_home(p_code text, my_name text)
returns json language plpgsql security definer set search_path = public as $$
declare h uuid; s text;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select id into h from homes where code = trim(p_code);
  if h is null then raise exception 'code not found'; end if;
  delete from members where user_id = auth.uid() and home_id <> h;
  select slot into s from members where home_id = h and user_id = auth.uid();
  if s is not null then return json_build_object('home_id', h, 'slot', s); end if;
  if not exists (select 1 from members where home_id = h and slot = 'b') then
    insert into members (home_id, user_id, slot, name) values (h, auth.uid(), 'b', left(trim(my_name), 12));
    return json_build_object('home_id', h, 'slot', 'b');
  end if;
  select slot into s from members where home_id = h and lower(name) = lower(trim(my_name));
  if s is null then raise exception 'home full'; end if;
  update members set user_id = auth.uid() where home_id = h and slot = s;
  return json_build_object('home_id', h, 'slot', s);
end $$;

revoke all on function public.create_home(text) from anon, public;
revoke all on function public.join_home(text, text) from anon, public;
grant execute on function public.create_home(text) to authenticated;
grant execute on function public.join_home(text, text) to authenticated;

-- live sync
do $$ begin
  alter publication supabase_realtime add table public.entities;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.members;
exception when duplicate_object then null; end $$;

-- photos: private bucket, one folder per home
insert into storage.buckets (id, name, public) values ('photos', 'photos', false) on conflict (id) do nothing;
drop policy if exists photos_rw on storage.objects;
create policy photos_rw on storage.objects for all to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = public.my_home()::text)
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = public.my_home()::text);
