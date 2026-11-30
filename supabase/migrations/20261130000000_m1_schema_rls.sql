-- M1: PRD 8장 스키마 전체 + RLS + 기본 트리거
-- 권한은 RLS로 강제한다 (CLAUDE.md). 노트 관련 RPC(accept_invite, update_note_memo 등)는 M7, 알림 RPC는 M8에서 추가.

create extension if not exists pg_trgm with schema extensions;

-- ─────────────────────────────────────────────────────────────
-- 공통
-- ─────────────────────────────────────────────────────────────
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- profiles (AUTH-02)
-- ─────────────────────────────────────────────────────────────
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 12),
  avatar_color text not null check (avatar_color ~ '^#[0-9A-Fa-f]{6}$'),
  timezone text not null default 'Asia/Seoul',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────
-- categories (CAT-01)
-- ─────────────────────────────────────────────────────────────
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  name text not null check (char_length(name) between 1 and 10),
  sort_order int not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, name),
  unique (id, user_id) -- items가 본인 카테고리만 참조하도록 복합 FK 대상
);

-- CAT-01: 프로필 생성(가입 완료) 시 기본 카테고리 7개
create or replace function public.create_default_categories()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.categories (user_id, name, sort_order)
  select new.id, c.name, c.ord - 1
  from unnest(array['여행', '데이트', '맛집', '커리어', '경제', '취미', '기타']) with ordinality as c(name, ord)
  on conflict (user_id, name) do nothing;
  return new;
end;
$$;

create trigger profiles_default_categories
after insert on public.profiles
for each row execute function public.create_default_categories();

-- ─────────────────────────────────────────────────────────────
-- items (ITEM-01/02)
-- ─────────────────────────────────────────────────────────────
create table public.items (
  id uuid primary key default gen_random_uuid(), -- 클라이언트 생성 UUID 허용 (SHARE-07 멱등)
  user_id uuid not null references public.profiles on delete cascade,
  url text,
  url_raw text,
  platform text,
  is_closed boolean not null default false,
  title text check (title is null or char_length(title) between 1 and 60),
  category_id uuid,
  memo text check (char_length(memo) <= 500),
  ocr_text text,
  og_title_suggestion text, -- 개방형 서버 메타데이터. 검색 색인 제외 (RULE-02와 별개로 제안값일 뿐)
  og_image_url text,
  is_done boolean not null default false,
  done_at timestamptz,
  last_viewed_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending', 'ready')),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  -- 본인 카테고리만 참조. 카테고리 삭제 시 category_id만 null (user_id 유지)
  foreign key (category_id, user_id) references public.categories (id, user_id) on delete set null (category_id),
  -- 폐쇄형 아이템에 서버 og 메타데이터를 둘 수 없다 (RULE-01: 서버가 폐쇄형에 요청하지 않으므로 값이 있으면 위반 신호)
  constraint items_closed_no_og check (not is_closed or (og_title_suggestion is null and og_image_url is null))
);

create index items_user_created_idx on public.items (user_id, created_at desc);
create index items_user_category_idx on public.items (user_id, category_id);
create index items_user_url_idx on public.items (user_id, url); -- SHARE-09 중복 확인 (unique 아님)
create index items_title_trgm_idx on public.items using gin (title extensions.gin_trgm_ops);
create index items_memo_trgm_idx on public.items using gin (memo extensions.gin_trgm_ops);
create index items_ocr_trgm_idx on public.items using gin (ocr_text extensions.gin_trgm_ops);

-- ITEM-01: 공백만 있는 제목은 미입력. ITEM-02: 제목 유무로 status 결정
create or replace function public.items_normalize_title()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.title := nullif(btrim(new.title), '');
  new.status := case when new.title is null then 'pending' else 'ready' end;
  return new;
end;
$$;

create trigger items_normalize_title
before insert or update of title, status on public.items
for each row execute function public.items_normalize_title();

-- ─────────────────────────────────────────────────────────────
-- item_shots (SHOT)
-- ─────────────────────────────────────────────────────────────
create table public.item_shots (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items on delete cascade,
  storage_path text not null,
  sort_order int not null,
  ocr_text text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index item_shots_item_idx on public.item_shots (item_id, sort_order);

-- ─────────────────────────────────────────────────────────────
-- dismissed_merges (CLIP-03)
-- ─────────────────────────────────────────────────────────────
create table public.dismissed_merges (
  user_id uuid not null references public.profiles on delete cascade,
  link_item_id uuid not null,
  shot_item_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, link_item_id, shot_item_id),
  foreign key (link_item_id, user_id) references public.items (id, user_id) on delete cascade,
  foreign key (shot_item_id, user_id) references public.items (id, user_id) on delete cascade
);

-- ─────────────────────────────────────────────────────────────
-- reminders / reminder_deliveries (REM)
-- ─────────────────────────────────────────────────────────────
create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null unique,
  user_id uuid not null references public.profiles on delete cascade,
  type text not null check (type in ('date', 'repeat')),
  target_date date,
  lead_days int check (lead_days in (0, 1, 3, 7)),
  every_days int check (every_days in (7, 14, 30)),
  next_fire_at timestamptz not null,
  fired boolean not null default false,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (item_id, user_id) references public.items (id, user_id) on delete cascade,
  constraint reminders_type_fields check (
    (type = 'date' and target_date is not null and lead_days is not null and every_days is null)
    or (type = 'repeat' and every_days is not null and target_date is null and lead_days is null)
  )
);
create index reminders_due_idx on public.reminders (next_fire_at) where enabled and not fired;

create table public.reminder_deliveries (
  id uuid primary key default gen_random_uuid(),
  reminder_id uuid references public.reminders on delete cascade,
  user_id uuid references public.profiles on delete cascade,
  item_id uuid,
  fire_at timestamptz not null,
  reason text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (reminder_id, fire_at) -- REM-04 중복 발송 방지
);
create index reminder_deliveries_user_idx on public.reminder_deliveries (user_id, fire_at desc);

-- ─────────────────────────────────────────────────────────────
-- 공유 노트 (NOTE)
-- ─────────────────────────────────────────────────────────────
create table public.notes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles,
  title text not null check (char_length(title) between 1 and 30),
  memo text not null default '',
  memo_updated_by uuid references public.profiles on delete set null,
  memo_updated_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.note_members (
  note_id uuid not null references public.notes on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  role text not null check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  push_enabled boolean not null default true,
  primary key (note_id, user_id)
);
create index note_members_user_idx on public.note_members (user_id);
create unique index note_members_one_owner_idx on public.note_members (note_id) where role = 'owner';

create table public.note_invites (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references public.notes on delete cascade,
  token text not null unique,
  created_by uuid references public.profiles on delete set null,
  expires_at timestamptz not null,
  revoked boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.note_items (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references public.notes on delete cascade,
  source_item_id uuid references public.items on delete set null,
  title text not null check (char_length(title) between 1 and 60),
  url text,
  platform text,
  category_name text,
  added_by uuid not null references public.profiles,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index note_items_source_unique_idx on public.note_items (note_id, source_item_id)
  where source_item_id is not null; -- NOTE-05 같은 원본 두 번 담기 방지
create index note_items_note_idx on public.note_items (note_id, created_at desc);
create index note_items_title_trgm_idx on public.note_items using gin (title extensions.gin_trgm_ops);

create table public.note_item_likes (
  note_item_id uuid not null references public.note_items on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (note_item_id, user_id)
);

create table public.note_comments (
  id uuid primary key default gen_random_uuid(),
  note_item_id uuid not null references public.note_items on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  body text not null check (char_length(body) between 1 and 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index note_comments_item_idx on public.note_comments (note_item_id, created_at);
create index note_comments_body_trgm_idx on public.note_comments using gin (body extensions.gin_trgm_ops);

create table public.note_activities (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references public.notes on delete cascade,
  actor_id uuid not null references public.profiles on delete cascade,
  type text not null check (type in (
    'created', 'invited', 'joined', 'left', 'memo_updated', 'item_added', 'item_removed', 'liked', 'commented'
  )),
  payload jsonb,
  created_at timestamptz not null default now()
);
create index note_activities_note_idx on public.note_activities (note_id, created_at desc);

-- 노트 생성 시 소유자를 멤버(owner)로 등록하고 활동 기록
create or replace function public.notes_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.note_members (note_id, user_id, role) values (new.id, new.owner_id, 'owner');
  insert into public.note_activities (note_id, actor_id, type) values (new.id, new.owner_id, 'created');
  return new;
end;
$$;

create trigger notes_after_insert
after insert on public.notes
for each row execute function public.notes_after_insert();

-- ─────────────────────────────────────────────────────────────
-- push_tokens
-- ─────────────────────────────────────────────────────────────
create table public.push_tokens (
  user_id uuid not null references public.profiles on delete cascade,
  token text not null,
  platform text not null check (platform in ('web', 'ios', 'android')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, token)
);

-- updated_at 트리거
do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'categories', 'items', 'item_shots', 'reminders', 'notes', 'note_items', 'note_comments', 'push_tokens'
  ]
  loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.set_updated_at()',
      t || '_updated_at', t
    );
  end loop;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- RLS 헬퍼 (security definer: 정책 안에서 note_members RLS 재귀를 피한다)
-- ─────────────────────────────────────────────────────────────
create or replace function public.is_note_member(p_note_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.note_members m
    join public.notes n on n.id = m.note_id
    where m.note_id = p_note_id and m.user_id = (select auth.uid()) and n.deleted_at is null
  );
$$;

create or replace function public.is_note_owner(p_note_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.notes n
    where n.id = p_note_id and n.owner_id = (select auth.uid()) and n.deleted_at is null
  );
$$;

create or replace function public.note_id_of_item(p_note_item_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select note_id from public.note_items where id = p_note_item_id;
$$;

create or replace function public.shares_note_with(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.note_members a
    join public.note_members b on b.note_id = a.note_id
    join public.notes n on n.id = a.note_id
    where a.user_id = (select auth.uid()) and b.user_id = p_user_id and n.deleted_at is null
  );
$$;

revoke execute on function public.is_note_member(uuid), public.is_note_owner(uuid),
  public.note_id_of_item(uuid), public.shares_note_with(uuid) from public, anon;
grant execute on function public.is_note_member(uuid), public.is_note_owner(uuid),
  public.note_id_of_item(uuid), public.shares_note_with(uuid) to authenticated;

-- 트리거 전용 함수는 API로 직접 호출할 수 없게
revoke execute on function public.create_default_categories(), public.notes_after_insert(),
  public.items_normalize_title(), public.set_updated_at() from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────
-- RLS 정책 (PRD 8장 "RLS 정책 요약", 7.12 권한표)
-- ─────────────────────────────────────────────────────────────
alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.items enable row level security;
alter table public.item_shots enable row level security;
alter table public.dismissed_merges enable row level security;
alter table public.reminders enable row level security;
alter table public.reminder_deliveries enable row level security;
alter table public.notes enable row level security;
alter table public.note_members enable row level security;
alter table public.note_invites enable row level security;
alter table public.note_items enable row level security;
alter table public.note_item_likes enable row level security;
alter table public.note_comments enable row level security;
alter table public.note_activities enable row level security;
alter table public.push_tokens enable row level security;

-- 비로그인(anon)은 어떤 테이블에도 접근하지 않는다
revoke all on all tables in schema public from anon;

-- profiles: 본인 + 같은 노트 멤버(AUTH-02: 멤버 목록·활동에 표시 이름). 삭제는 계정 삭제(AUTH-04)로만
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.shares_note_with(id));
create policy profiles_insert on public.profiles for insert to authenticated
  with check (id = (select auth.uid()));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- 개인 데이터: 본인만 전체 권한
create policy categories_own on public.categories for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy items_own on public.items for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy item_shots_own on public.item_shots for all to authenticated
  using (exists (select 1 from public.items i where i.id = item_id and i.user_id = (select auth.uid())))
  with check (exists (select 1 from public.items i where i.id = item_id and i.user_id = (select auth.uid())));

create policy dismissed_merges_own on public.dismissed_merges for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy reminders_own on public.reminders for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- 발송 기록은 서버(service_role)만 쓴다. 사용자는 본인 것 조회만 (REM-06 받은 알림)
create policy reminder_deliveries_select on public.reminder_deliveries for select to authenticated
  using (user_id = (select auth.uid()));
revoke insert, update, delete on public.reminder_deliveries from authenticated;

create policy push_tokens_own on public.push_tokens for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- notes: 멤버만 조회. 이름 변경·삭제는 소유자. memo는 update_note_memo RPC(M7)로만 → 컬럼 권한으로 차단
create policy notes_select on public.notes for select to authenticated
  using (deleted_at is null and (owner_id = (select auth.uid()) or public.is_note_member(id)));
create policy notes_insert on public.notes for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy notes_update on public.notes for update to authenticated
  using (owner_id = (select auth.uid()) and deleted_at is null)
  with check (owner_id = (select auth.uid()));
create policy notes_delete on public.notes for delete to authenticated
  using (owner_id = (select auth.uid()));
revoke update on public.notes from authenticated;
-- deleted_at은 직접 수정 불가: SELECT 정책(deleted_at is null)이 UPDATE 결과 행에도 적용돼 소프트 삭제가 RLS에 막힌다.
-- 소유자 삭제는 DELETE(notes_delete)로 하고, 소프트 삭제가 필요하면 M7에서 security definer RPC로 추가한다.
grant update (title) on public.notes to authenticated;

-- note_members: 멤버 조회. 추가는 accept_invite RPC(M7)·트리거로만.
-- 삭제: 본인 나가기(소유자는 소유권 이전 후, NOTE-11) 또는 소유자의 내보내기(소유자 본인 제외)
create policy note_members_select on public.note_members for select to authenticated
  using (public.is_note_member(note_id));
create policy note_members_delete on public.note_members for delete to authenticated
  using (
    (user_id = (select auth.uid()) and role <> 'owner')
    or (public.is_note_owner(note_id) and user_id <> (select auth.uid()))
  );
create policy note_members_update_self on public.note_members for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke insert, update on public.note_members from authenticated;
grant update (push_enabled) on public.note_members to authenticated; -- NOTE-10 노트별 알림 끄기

-- note_invites: 소유자만 조회. 생성·무효화는 create_invite RPC(M7)
create policy note_invites_select on public.note_invites for select to authenticated
  using (public.is_note_owner(note_id));
revoke insert, update, delete on public.note_invites from authenticated;

-- note_items: 멤버 조회·추가·빼기(NOTE-07 모든 멤버). 원본은 본인 아이템만
create policy note_items_select on public.note_items for select to authenticated
  using (public.is_note_member(note_id));
create policy note_items_insert on public.note_items for insert to authenticated
  with check (
    public.is_note_member(note_id)
    and added_by = (select auth.uid())
    and (
      source_item_id is null
      or exists (select 1 from public.items i where i.id = source_item_id and i.user_id = (select auth.uid()))
    )
  );
create policy note_items_delete on public.note_items for delete to authenticated
  using (public.is_note_member(note_id));
revoke update on public.note_items from authenticated;

-- 좋아요: 멤버 조회, 본인 것만 추가·취소
create policy note_item_likes_select on public.note_item_likes for select to authenticated
  using (public.is_note_member(public.note_id_of_item(note_item_id)));
create policy note_item_likes_insert on public.note_item_likes for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_note_member(public.note_id_of_item(note_item_id)));
create policy note_item_likes_delete on public.note_item_likes for delete to authenticated
  using (user_id = (select auth.uid()));

-- 댓글: 멤버 조회·작성. 삭제는 작성자 또는 노트 소유자 (권한표)
create policy note_comments_select on public.note_comments for select to authenticated
  using (public.is_note_member(public.note_id_of_item(note_item_id)));
create policy note_comments_insert on public.note_comments for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_note_member(public.note_id_of_item(note_item_id)));
create policy note_comments_delete on public.note_comments for delete to authenticated
  using (
    user_id = (select auth.uid())
    or public.is_note_owner(public.note_id_of_item(note_item_id))
  );
revoke update on public.note_comments from authenticated;

-- 활동: 멤버 조회만. 기록은 트리거·RPC
create policy note_activities_select on public.note_activities for select to authenticated
  using (public.is_note_member(note_id));
revoke insert, update, delete on public.note_activities from authenticated;

-- ─────────────────────────────────────────────────────────────
-- Storage: shots 버킷 (SHOT-03, RULE-06) — 경로 {user_id}/{item_id}/{shot_id}.jpg, 본인만
-- ─────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public)
values ('shots', 'shots', false)
on conflict (id) do nothing;

create policy shots_own_select on storage.objects for select to authenticated
  using (bucket_id = 'shots' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy shots_own_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'shots' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy shots_own_update on storage.objects for update to authenticated
  using (bucket_id = 'shots' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy shots_own_delete on storage.objects for delete to authenticated
  using (bucket_id = 'shots' and (storage.foldername(name))[1] = (select auth.uid())::text);
