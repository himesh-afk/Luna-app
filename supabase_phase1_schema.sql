-- ============================================================================
-- LUNA — Phase 1 Production Backend Schema (Supabase PostgreSQL)
-- Covers: Auth Profiles, Unique IDs, Roles (Owner/Co-Owner/Admin/Mod),
-- Friends, Follows, 1-to-1 & Group Messaging, Private Staff Chat,
-- Rooms (Public/Private), Seats, Room Chat, Notifications, Reports, & Storage.
-- Safe to run multiple times (idempotent where possible).
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. PROFILES
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  user_code text unique not null default ('LN-' || lpad((floor(random() * 900000 + 100000))::int::text, 6, '0')),
  username text unique,
  display_name text not null default 'New Player',
  avatar_url text,
  avatar_emoji text not null default '🌙',
  bio text not null default 'Chilling on LUNA',
  dob date,
  gender text check (gender in ('male','female','non_binary','prefer_not_to_say') or gender is null),
  terms_accepted_at timestamptz,
  role text not null default 'user' check (role in ('user','moderator','admin','co_owner','owner')),
  is_banned boolean not null default false,
  profile_frame text not null default 'none',
  profile_bg text not null default 'moon-temple',
  level integer not null default 1,
  xp integer not null default 0,
  coins bigint not null default 50000 check (coins >= 0),
  charm bigint not null default 0 check (charm >= 0),
  games_played integer not null default 0,
  games_won integer not null default 0,
  gifts_received_count integer not null default 0,
  is_online boolean not null default false,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Add columns safely if an older luna_setup.sql profiles table already existed
alter table public.profiles add column if not exists user_code text;
alter table public.profiles add column if not exists display_name text not null default 'New Player';
alter table public.profiles add column if not exists avatar_url text;
alter table public.profiles add column if not exists bio text not null default 'Chilling on LUNA';
alter table public.profiles add column if not exists dob date;
alter table public.profiles add column if not exists gender text;
alter table public.profiles add column if not exists terms_accepted_at timestamptz;
alter table public.profiles add column if not exists role text not null default 'user';
alter table public.profiles add column if not exists is_banned boolean not null default false;
alter table public.profiles add column if not exists profile_frame text not null default 'none';
alter table public.profiles add column if not exists profile_bg text not null default 'moon-temple';
alter table public.profiles add column if not exists level integer not null default 1;
alter table public.profiles add column if not exists xp integer not null default 0;
alter table public.profiles add column if not exists games_played integer not null default 0;
alter table public.profiles add column if not exists games_won integer not null default 0;
alter table public.profiles add column if not exists gifts_received_count integer not null default 0;
alter table public.profiles add column if not exists is_online boolean not null default false;
alter table public.profiles add column if not exists last_seen_at timestamptz not null default now();

update public.profiles
set user_code = 'LN-' || lpad((floor(random() * 900000 + 100000))::int::text, 6, '0')
where user_code is null;

-- Helper: check if current user is staff
create or replace function public.is_staff(uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = uid and role in ('owner','co_owner','admin','moderator') and not is_banned
  );
$$;

-- Auto-create profile row on auth.users signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, avatar_emoji)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(coalesce(new.email, 'Player'), '@', 1)),
    '🌙'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- 2. FRIENDSHIPS & BLOCKS
create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  addressee_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','blocked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint friendships_no_self check (requester_id <> addressee_id),
  constraint friendships_pair_unique unique (requester_id, addressee_id)
);

-- 3. FOLLOWS
create table if not exists public.follows (
  follower_id uuid not null references public.profiles(id) on delete cascade,
  following_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  constraint follows_no_self check (follower_id <> following_id)
);

-- 4. CONVERSATIONS (1-to-1 DMs, Group Chats, and Private Staff Chat)
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('dm','group','staff')),
  title text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  member_role text not null default 'member' check (member_role in ('member','admin')),
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create table if not exists public.direct_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  msg_type text not null default 'text' check (msg_type in ('text','image','voice','system')),
  body text,
  media_url text,
  created_at timestamptz not null default now()
);

-- Seed one permanent Staff (Owner / Co-Owner / Admin) conversation
insert into public.conversations (id, kind, title)
values ('00000000-0000-4000-8000-00000000a001', 'staff', 'LUNA Staff HQ (Owner • Co-Owner • Admins)')
on conflict (id) do nothing;

-- 5. VOICE ROOMS (Phase 1 DB persistence; Phase 2 adds LiveKit voice tokens)
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  category text not null default 'Parties',
  is_private boolean not null default false,
  password_hash text,
  background text not null default 'moon-temple',
  mode text not null default 'normal',
  host_id uuid references public.profiles(id) on delete set null,
  host_name text not null default 'Host',
  created_at timestamptz not null default now()
);

alter table public.rooms add column if not exists description text not null default '';
alter table public.rooms add column if not exists is_private boolean not null default false;
alter table public.rooms add column if not exists password_hash text;

create table if not exists public.room_seats (
  room_id uuid not null references public.rooms(id) on delete cascade,
  seat_index integer not null check (seat_index between 0 and 9),
  user_id uuid references public.profiles(id) on delete set null,
  is_muted boolean not null default false,
  is_locked boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (room_id, seat_index)
);

create table if not exists public.room_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  sender_name text not null,
  sender_avatar text not null default '🌙',
  msg_type text not null default 'chat',
  body text not null,
  created_at timestamptz not null default now()
);

insert into public.rooms (id, name, description, category, host_name)
values ('00000000-0000-4000-8000-000000000001', 'LUNA Club', 'Main public hangout room', 'Parties', 'LUNA Official')
on conflict (id) do nothing;

-- 6. NOTIFICATIONS & REPORTS
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null default '',
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  target_user_id uuid references public.profiles(id) on delete set null,
  room_id uuid references public.rooms(id) on delete set null,
  reason text not null,
  status text not null default 'open' check (status in ('open','reviewed','resolved')),
  created_at timestamptz not null default now()
);

-- 7. SERVER-SIDE HELPER RPCs
-- Create or fetch a 1-to-1 DM conversation between auth.uid() and target user
create or replace function public.get_or_create_dm(p_other_user uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_conv uuid;
begin
  if v_me is null or p_other_user is null or v_me = p_other_user then
    raise exception 'Invalid DM participants';
  end if;

  -- Respect blocks
  if exists (
    select 1 from public.friendships
    where status = 'blocked'
      and ((requester_id = v_me and addressee_id = p_other_user)
        or (requester_id = p_other_user and addressee_id = v_me))
  ) then
    raise exception 'Messaging is blocked between these users';
  end if;

  select c.id into v_conv
  from public.conversations c
  join public.conversation_members m1 on m1.conversation_id = c.id and m1.user_id = v_me
  join public.conversation_members m2 on m2.conversation_id = c.id and m2.user_id = p_other_user
  where c.kind = 'dm'
  limit 1;

  if v_conv is null then
    insert into public.conversations (kind, created_by)
    values ('dm', v_me)
    returning id into v_conv;

    insert into public.conversation_members (conversation_id, user_id, member_role)
    values (v_conv, v_me, 'admin'), (v_conv, p_other_user, 'member');
  end if;

  return v_conv;
end;
$$;

-- Create a group chat with selected friend IDs
create or replace function public.create_group_chat(p_title text, p_member_ids uuid[])
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_conv uuid;
  v_uid uuid;
begin
  if v_me is null then raise exception 'Sign in required'; end if;
  insert into public.conversations (kind, title, created_by)
  values ('group', coalesce(nullif(trim(p_title), ''), 'LUNA Group'), v_me)
  returning id into v_conv;

  insert into public.conversation_members (conversation_id, user_id, member_role)
  values (v_conv, v_me, 'admin') on conflict do nothing;

  if p_member_ids is not null then
    foreach v_uid in array p_member_ids loop
      if v_uid is not null and v_uid <> v_me then
        insert into public.conversation_members (conversation_id, user_id, member_role)
        values (v_conv, v_uid, 'member') on conflict do nothing;
      end if;
    end loop;
  end if;

  return v_conv;
end;
$$;

-- Room seat management (enforces Seat 0 = room host or staff)
create or replace function public.room_seat_action_v2(
  p_room_id uuid,
  p_seat_index integer,
  p_action text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_host uuid;
  v_is_mgr boolean;
  v_cur record;
begin
  if v_me is null then raise exception 'Sign in required'; end if;
  select host_id into v_host from public.rooms where id = p_room_id;
  v_is_mgr := (v_host = v_me) or public.is_staff(v_me);

  insert into public.room_seats (room_id, seat_index)
  values (p_room_id, p_seat_index)
  on conflict (room_id, seat_index) do nothing;

  select * into v_cur from public.room_seats where room_id = p_room_id and seat_index = p_seat_index;

  if p_seat_index = 0 and not v_is_mgr then
    raise exception 'Only the room owner or staff can control Seat 0';
  end if;

  if p_action = 'take' then
    if v_cur.is_locked then raise exception 'Seat is locked'; end if;
    if v_cur.user_id is not null and v_cur.user_id <> v_me then raise exception 'Seat already occupied'; end if;
    update public.room_seats set user_id = null, is_muted = false where room_id = p_room_id and user_id = v_me;
    update public.room_seats set user_id = v_me, updated_at = now() where room_id = p_room_id and seat_index = p_seat_index;
  elsif p_action = 'leave' then
    if v_cur.user_id <> v_me and not v_is_mgr then raise exception 'Not permitted'; end if;
    update public.room_seats set user_id = null, is_muted = false, updated_at = now() where room_id = p_room_id and seat_index = p_seat_index;
  elsif p_action in ('mute','unmute') then
    if v_cur.user_id <> v_me and not v_is_mgr then raise exception 'Not permitted'; end if;
    update public.room_seats set is_muted = (p_action = 'mute'), updated_at = now() where room_id = p_room_id and seat_index = p_seat_index;
  elsif p_action in ('lock','unlock') then
    if not v_is_mgr then raise exception 'Only room owner or staff can lock seats'; end if;
    update public.room_seats
    set is_locked = (p_action = 'lock'),
        user_id = case when p_action = 'lock' then null else user_id end,
        updated_at = now()
    where room_id = p_room_id and seat_index = p_seat_index;
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

-- Safe profile update RPC (prevents client from tampering with coins, role, xp, or bans)
create or replace function public.update_profile_safe(
  p_username text,
  p_display_name text,
  p_bio text,
  p_avatar_emoji text,
  p_avatar_url text,
  p_dob date,
  p_gender text,
  p_profile_frame text,
  p_profile_bg text,
  p_accept_terms boolean default false
)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_row public.profiles;
begin
  if v_me is null then raise exception 'Sign in required'; end if;
  update public.profiles
  set username = lower(nullif(trim(p_username), '')),
      display_name = coalesce(nullif(trim(p_display_name), ''), display_name),
      bio = coalesce(trim(p_bio), bio),
      avatar_emoji = coalesce(nullif(trim(p_avatar_emoji), ''), avatar_emoji),
      avatar_url = coalesce(nullif(trim(p_avatar_url), ''), avatar_url),
      dob = coalesce(p_dob, dob),
      gender = p_gender,
      profile_frame = coalesce(nullif(trim(p_profile_frame), ''), profile_frame),
      profile_bg = coalesce(nullif(trim(p_profile_bg), ''), profile_bg),
      terms_accepted_at = case when p_accept_terms and terms_accepted_at is null then now() else terms_accepted_at end,
      updated_at = now()
  where id = v_me
  returning * into v_row;

  return v_row;
end;
$$;

-- 8. ROW LEVEL SECURITY (RLS)
alter table public.profiles enable row level security;
alter table public.friendships enable row level security;
alter table public.follows enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.direct_messages enable row level security;
alter table public.rooms enable row level security;
alter table public.room_seats enable row level security;
alter table public.room_messages enable row level security;
alter table public.notifications enable row level security;
alter table public.reports enable row level security;

-- Profiles policies
drop policy if exists "profiles_read_all" on public.profiles;
create policy "profiles_read_all" on public.profiles for select using (true);

drop policy if exists "profiles_insert_self" on public.profiles;
create policy "profiles_insert_self" on public.profiles for insert with check (auth.uid() = id);

-- Friendships policies
drop policy if exists "friendships_select_own" on public.friendships;
create policy "friendships_select_own" on public.friendships for select
  using (auth.uid() = requester_id or auth.uid() = addressee_id);

drop policy if exists "friendships_insert_own" on public.friendships;
create policy "friendships_insert_own" on public.friendships for insert
  with check (auth.uid() = requester_id);

drop policy if exists "friendships_update_own" on public.friendships;
create policy "friendships_update_own" on public.friendships for update
  using (auth.uid() = requester_id or auth.uid() = addressee_id);

drop policy if exists "friendships_delete_own" on public.friendships;
create policy "friendships_delete_own" on public.friendships for delete
  using (auth.uid() = requester_id or auth.uid() = addressee_id);

-- Follows policies
drop policy if exists "follows_read_all" on public.follows;
create policy "follows_read_all" on public.follows for select using (true);

drop policy if exists "follows_write_own" on public.follows;
create policy "follows_write_own" on public.follows for insert with check (auth.uid() = follower_id);

drop policy if exists "follows_delete_own" on public.follows;
create policy "follows_delete_own" on public.follows for delete using (auth.uid() = follower_id);

-- Conversations & Direct Messages policies (Strict member or staff isolation!)
drop policy if exists "conv_select_member_or_staff" on public.conversations;
create policy "conv_select_member_or_staff" on public.conversations for select using (
  (kind = 'staff' and public.is_staff(auth.uid()))
  or exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = id and cm.user_id = auth.uid()
  )
);

drop policy if exists "cm_select_member" on public.conversation_members;
create policy "cm_select_member" on public.conversation_members for select using (
  user_id = auth.uid()
  or exists (
    select 1 from public.conversation_members cm2
    where cm2.conversation_id = conversation_id and cm2.user_id = auth.uid()
  )
);

drop policy if exists "dm_select_allowed" on public.direct_messages;
create policy "dm_select_allowed" on public.direct_messages for select using (
  exists (
    select 1 from public.conversations c
    where c.id = conversation_id
      and (
        (c.kind = 'staff' and public.is_staff(auth.uid()))
        or exists (
          select 1 from public.conversation_members cm
          where cm.conversation_id = c.id and cm.user_id = auth.uid()
        )
      )
  )
);

drop policy if exists "dm_insert_allowed" on public.direct_messages;
create policy "dm_insert_allowed" on public.direct_messages for insert with check (
  sender_id = auth.uid()
  and exists (
    select 1 from public.conversations c
    where c.id = conversation_id
      and (
        (c.kind = 'staff' and public.is_staff(auth.uid()))
        or exists (
          select 1 from public.conversation_members cm
          where cm.conversation_id = c.id and cm.user_id = auth.uid()
        )
      )
  )
);

-- Rooms, Seats, Room Messages
drop policy if exists "rooms_select_all" on public.rooms;
create policy "rooms_select_all" on public.rooms for select using (true);

drop policy if exists "rooms_insert_auth" on public.rooms;
create policy "rooms_insert_auth" on public.rooms for insert with check (auth.uid() = host_id);

drop policy if exists "rooms_update_owner" on public.rooms;
create policy "rooms_update_owner" on public.rooms for update using (auth.uid() = host_id or public.is_staff(auth.uid()));

drop policy if exists "seats_select_all" on public.room_seats;
create policy "seats_select_all" on public.room_seats for select using (true);

drop policy if exists "rmsg_select_all" on public.room_messages;
create policy "rmsg_select_all" on public.room_messages for select using (true);

drop policy if exists "rmsg_insert_auth" on public.room_messages;
create policy "rmsg_insert_auth" on public.room_messages for insert with check (auth.uid() = user_id);

-- Notifications & Reports
drop policy if exists "notif_select_own" on public.notifications;
create policy "notif_select_own" on public.notifications for select using (auth.uid() = user_id);

drop policy if exists "notif_update_own" on public.notifications;
create policy "notif_update_own" on public.notifications for update using (auth.uid() = user_id);

drop policy if exists "reports_insert_auth" on public.reports;
create policy "reports_insert_auth" on public.reports for insert with check (auth.uid() = reporter_id);

drop policy if exists "reports_select_staff" on public.reports;
create policy "reports_select_staff" on public.reports for select using (auth.uid() = reporter_id or public.is_staff(auth.uid()));

-- 9. REALTIME PUBLICATION
do $$
begin
  alter publication supabase_realtime add table public.direct_messages;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.room_messages;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.room_seats;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.friendships;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.notifications;
exception when duplicate_object then null;
end $$;

-- 10. STORAGE POLICIES (for avatars & chat-media buckets created in Storage UI)
drop policy if exists "avatars_public_read" on storage.objects;
create policy "avatars_public_read" on storage.objects for select using (bucket_id in ('avatars','chat-media'));

drop policy if exists "media_auth_upload" on storage.objects;
create policy "media_auth_upload" on storage.objects for insert
  with check (bucket_id in ('avatars','chat-media') and auth.role() = 'authenticated');

grant execute on function public.get_or_create_dm(uuid) to authenticated;
grant execute on function public.create_group_chat(text, uuid[]) to authenticated;
grant execute on function public.room_seat_action_v2(uuid, integer, text) to authenticated;
grant execute on function public.update_profile_safe(text, text, text, text, text, date, text, text, text, boolean) to authenticated;
