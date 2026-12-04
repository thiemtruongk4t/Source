-- ═══════════════════════════════════════════════════════════════
-- Sổ Thi Đua — schema.sql
-- Chạy trong Supabase SQL Editor (hoặc `supabase db reset`).
-- Thứ tự: schema.sql → seed.sql → deploy function `score`.
-- ═══════════════════════════════════════════════════════════════

create extension if not exists pgcrypto;

-- ─── Bảng ──────────────────────────────────────────────────────

create table if not exists public.schools (
  id text primary key, -- mã trường, tự sinh từ tên: 'THPT Nguyễn Trãi' → nt
  name text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.classes (
  id text primary key,
  school_id text not null references public.schools(id) on delete cascade,
  name text not null,
  gvcn text, -- GVCN, tham chiếu profiles.code
  created_at timestamptz not null default now(),
  unique (school_id, name)
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  code text not null unique, -- mã ngắn dùng ở mọi nơi khác: nt-u02
  school_id text references public.schools(id) on delete set null,
  class_id text references public.classes(id) on delete set null,
  full_name text not null,
  email text,
  role text not null default 'student' check (role in ('student', 'teacher', 'admin')),
  is_red_flag boolean not null default false,
  status text not null default 'pending' check (status in ('pending', 'active', 'rejected')),
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.rooms (
  id text primary key,
  school_id text not null references public.schools(id) on delete cascade,
  name text not null,
  class_id text references public.classes(id) on delete set null,
  scoring_off boolean not null default false, -- quản lý tắt chấm phòng
  created_at timestamptz not null default now(),
  unique (school_id, name)
);

create table if not exists public.areas (
  id text primary key,
  school_id text not null references public.schools(id) on delete cascade,
  name text not null,
  class_id text references public.classes(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (school_id, name)
);

create table if not exists public.criteria (
  id text primary key,
  school_id text not null references public.schools(id) on delete cascade,
  tab text not null check (tab in ('dorm', 'area', 'class')),
  name text not null,
  max_score numeric(4, 1) not null check (max_score > 0 and max_score <= 100),
  created_at timestamptz not null default now(),
  unique (school_id, tab, name)
);

-- Một "bản đánh giá" = một tiêu chí của một đối tượng, kèm ảnh/ghi chú.
-- criterion_name + max_score là bản chụp để xoá/sửa tiêu chí không mất lịch sử.
create table if not exists public.evaluations (
  id text primary key,
  school_id text not null references public.schools(id) on delete cascade,
  tab text not null check (tab in ('dorm', 'area', 'class')),
  criterion_id text references public.criteria(id) on delete set null,
  criterion_name text not null,
  max_score numeric(4, 1) not null,
  class_id text references public.classes(id) on delete cascade,
  room_id text references public.rooms(id) on delete cascade,
  area_id text references public.areas(id) on delete cascade,
  score numeric(4, 1) not null check (score >= 0),
  note text,
  photo_path text,
  photo_paths text[] not null default '{}',
  scorer_id text references public.profiles(code) on delete set null,
  scorer_name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint evaluations_target check (
    (tab = 'dorm' and room_id is not null and area_id is null and class_id is null)
    or (tab = 'area' and area_id is not null and room_id is null and class_id is null)
    or (tab = 'class' and class_id is not null and room_id is null and area_id is null)
  ),
  constraint evaluations_score check (score <= max_score)
);

create table if not exists public.appeals (
  id text primary key,
  school_id text not null references public.schools(id) on delete cascade,
  evaluation_id text not null references public.evaluations(id) on delete cascade,
  student_id text references public.profiles(code) on delete set null,
  student_name text not null,
  reason text not null,
  evidence_path text,
  status text not null default 'open' check (status in ('open', 'accepted', 'rejected')),
  resolution_note text,
  resolved_by text references public.profiles(code) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.class_change_requests (
  id text primary key,
  school_id text not null references public.schools(id) on delete cascade,
  student_id text not null references public.profiles(code) on delete cascade,
  to_class_id text not null references public.classes(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  decided_by text references public.profiles(code) on delete set null,
  created_at timestamptz not null default now()
);

do $$ begin
  alter table public.classes
    add constraint classes_homeroom_fk
    foreign key (gvcn) references public.profiles(code) on delete set null;
exception when duplicate_object then null; end $$;

create index if not exists evaluations_school_time on public.evaluations (school_id, created_at desc);
create index if not exists evaluations_class on public.evaluations (class_id);
create index if not exists evaluations_room on public.evaluations (room_id);
create index if not exists evaluations_area on public.evaluations (area_id);
create index if not exists profiles_school_status on public.profiles (school_id, status);
create index if not exists appeals_school on public.appeals (school_id, created_at desc);

-- Mỗi người tối đa 1 kháng nghị / 1 bản đánh giá.
create or replace function public.guard_appeal_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (
    select 1 from public.appeals a
    where a.evaluation_id = new.evaluation_id
      and a.student_id is not distinct from new.student_id
  ) then
    raise exception 'appeal_exists';
  end if;
  return new;
end $$;

drop trigger if exists appeals_guard_insert on public.appeals;
create trigger appeals_guard_insert before insert on public.appeals
  for each row execute function public.guard_appeal_insert();

-- ─── Mã định danh ngắn (thay UUID) ────────────────────────────
-- schools.id  : viết tắt tên trường — 'THPT Nguyễn Trãi' → nt
-- classes/rooms/areas : {school_id}-{tên}     — nt-10a1, nt-p101
-- criteria   : {school_id}-{tab}{số}          — nt-d1, nt-a12
-- evaluations/appeals/class_change_requests   — nt-e1, nt-k1, nt-x1
-- Không cần nhập id khi insert: trigger tự sinh, trùng thì thêm -2, -3…

create or replace function public.vn_slug(p_text text) returns text
language sql immutable as $$
  -- Dịch cả chữ HOA và thường trước khi lower(): không phụ thuộc locale/collation.
  select btrim(regexp_replace(
    lower(translate(coalesce(p_text, ''),
      'ÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐàáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ',
      'aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyydaaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd')),
    '[^a-z0-9]+', '-', 'g'), '-')
$$;

-- 'THPT Nguyễn Trãi' → nt, 'THCS Lê Quý Đôn' → lqd
create or replace function public.school_code(p_name text) returns text
language sql immutable as $$
  select coalesce(
    nullif(string_agg(left(w, 1), '' order by i), ''),
    nullif(public.vn_slug(p_name), ''),
    'truong')
  from unnest(string_to_array(public.vn_slug(p_name), '-')) with ordinality as t(w, i)
  where w <> ''
    and w <> all (array['thpt', 'thcs', 'th', 'truong', 'tieu', 'hoc', 'co', 'so', 'pt', 'dtnt'])
$$;

create sequence if not exists public.criteria_no;
create sequence if not exists public.evaluation_no;
create sequence if not exists public.appeal_no;
create sequence if not exists public.change_request_no;

create or replace function public.set_school_id() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  base text;
  cand text;
  n int := 2;
begin
  base := public.school_code(new.name);
  cand := base;
  if coalesce(btrim(new.id), '') <> '' then
    return new;
  end if;
  while exists (select 1 from public.schools where id = cand) loop
    cand := base || '-' || n;
    n := n + 1;
  end loop;
  new.id := cand;
  return new;
end $$;

-- classes / rooms / areas: {school_id}-{slug(tên)}
create or replace function public.set_child_id() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  base text;
  cand text;
  n int := 2;
  taken boolean;
begin
  if coalesce(btrim(new.id), '') <> '' then
    return new;
  end if;
  base := coalesce(new.school_id, '') || '-' || coalesce(
    nullif(public.vn_slug(new.name), ''),
    lower(substr(md5(random()::text), 1, 4)));
  cand := base;
  loop
    execute format('select exists (select 1 from public.%I where id = $1)', tg_table_name)
      into taken using cand;
    exit when not taken;
    cand := base || '-' || n;
    n := n + 1;
  end loop;
  new.id := cand;
  return new;
end $$;

-- evaluations / appeals / class_change_requests: {school_id}-{loại}-{số thứ tự}
create or replace function public.set_serial_id() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  cand text;
  n bigint;
  taken boolean;
begin
  if coalesce(btrim(new.id), '') <> '' then
    return new;
  end if;
  loop
    execute format('select nextval(%L)', 'public.' || tg_argv[0]) into n;
    cand := coalesce(new.school_id, '') || '-' || tg_argv[1] || n::text;
    execute format('select exists (select 1 from public.%I where id = $1)', tg_table_name)
      into taken using cand;
    exit when not taken;
  end loop;
  new.id := cand;
  return new;
end $$;

-- criteria: {school_id}-{d|a|c}{số thứ tự}
create or replace function public.set_criteria_id() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  cand text;
  n bigint;
begin
  if coalesce(btrim(new.id), '') <> '' then
    return new;
  end if;
  loop
    select nextval('public.criteria_no') into n;
    cand := coalesce(new.school_id, '') || '-' || left(new.tab, 1) || n::text;
    exit when not exists (select 1 from public.criteria where id = cand);
  end loop;
  new.id := cand;
  return new;
end $$;

drop trigger if exists schools_set_id on public.schools;
create trigger schools_set_id before insert on public.schools
  for each row execute function public.set_school_id();

drop trigger if exists classes_set_id on public.classes;
create trigger classes_set_id before insert on public.classes
  for each row execute function public.set_child_id();

drop trigger if exists rooms_set_id on public.rooms;
create trigger rooms_set_id before insert on public.rooms
  for each row execute function public.set_child_id();

drop trigger if exists areas_set_id on public.areas;
create trigger areas_set_id before insert on public.areas
  for each row execute function public.set_child_id();

drop trigger if exists criteria_set_id on public.criteria;
create trigger criteria_set_id before insert on public.criteria
  for each row execute function public.set_criteria_id();

drop trigger if exists evaluations_set_id on public.evaluations;
create trigger evaluations_set_id before insert on public.evaluations
  for each row execute function public.set_serial_id('evaluation_no', 'e');

drop trigger if exists appeals_set_id on public.appeals;
create trigger appeals_set_id before insert on public.appeals
  for each row execute function public.set_serial_id('appeal_no', 'k');

drop trigger if exists change_requests_set_id on public.class_change_requests;
create trigger change_requests_set_id before insert on public.class_change_requests
  for each row execute function public.set_serial_id('change_request_no', 'x');

-- profiles.code: {school_id}-u{nn} — nt-u02, lqd-u04
create sequence if not exists public.profile_no;

create or replace function public.set_profile_code() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  cand text;
  n bigint;
begin
  if coalesce(btrim(new.code), '') <> '' then
    return new;
  end if;
  loop
    select nextval('public.profile_no') into n;
    cand := coalesce(new.school_id, 'u') || '-u' || lpad(n::text, 2, '0');
    exit when not exists (select 1 from public.profiles where code = cand);
  end loop;
  new.code := cand;
  return new;
end $$;

drop trigger if exists profiles_set_code on public.profiles;
create trigger profiles_set_code before insert on public.profiles
  for each row execute function public.set_profile_code();

-- ─── Hàm phụ trợ (SECURITY DEFINER để tránh đệ quy RLS) ────────

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create or replace function public.auth_school() returns text
language sql stable security definer set search_path = public as $$
  select school_id from public.profiles where id = auth.uid() and deleted_at is null
$$;

create or replace function public.auth_class() returns text
language sql stable security definer set search_path = public as $$
  select class_id from public.profiles where id = auth.uid() and deleted_at is null
$$;

-- Mã ngắn của người đang đăng nhập; mọi bảng khác tham chiếu cột này, không dùng uuid.
create or replace function public.auth_code() returns text
language sql stable security definer set search_path = public as $$
  select code from public.profiles where id = auth.uid() and deleted_at is null
$$;

create or replace function public.auth_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and deleted_at is null
$$;

create or replace function public.auth_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select role = 'admin' from public.profiles where id = auth.uid() and deleted_at is null), false)
$$;

create or replace function public.auth_is_duty() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select role = 'teacher' or is_red_flag from public.profiles
      where id = auth.uid() and status = 'active' and deleted_at is null), false)
$$;

create or replace function public.auth_active() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select status = 'active' from public.profiles where id = auth.uid() and deleted_at is null), false)
$$;

-- ─── Trigger: tạo hồ sơ khi đăng ký ────────────────────────────

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_school text := nullif(btrim(meta->>'school_id'), '');
  v_class text := nullif(btrim(meta->>'class_id'), '');
begin
  if v_school is not null and not exists (select 1 from public.schools where id = v_school) then
    raise exception 'school_not_found';
  end if;
  if v_class is not null and not exists (
    select 1 from public.classes where id = v_class and school_id = v_school
  ) then
    v_class := null;
  end if;

  insert into public.profiles (id, school_id, class_id, full_name, email, role, status)
  values (
    new.id,
    v_school,
    v_class,
    coalesce(nullif(meta->>'full_name', ''), split_part(new.email, '@', 1)),
    new.email,
    case when meta->>'role' = 'teacher' then 'teacher' else 'student' end,
    'pending'
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ─── Trigger: chặn tự nâng quyền, ép duyệt lại khi đổi trường ──

create or replace function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- SQL Editor / service role: không có JWT thì bỏ qua.
  if auth.uid() is null or coalesce(current_setting('app.bypass_guard', true), '') = 'on' then
    return new;
  end if;

  new.email := old.email;
  new.code := old.code; -- mã người dùng là bất biến

  if not public.auth_is_admin() then
    new.role := old.role;
    new.is_red_flag := old.is_red_flag;
    new.status := old.status;
    -- Xoá mềm thì được; tự khôi phục (xoá cờ) thì không.
    if old.deleted_at is not null and new.deleted_at is null then
      new.deleted_at := old.deleted_at;
    end if;
  end if;

  if new.class_id is distinct from old.class_id then
    new.class_id := old.class_id; -- đổi lớp chỉ qua RPC/duyệt
  end if;

  if new.school_id is distinct from old.school_id then
    new.status := 'pending';
    new.class_id := null;
  end if;

  return new;
end $$;

drop trigger if exists profiles_guard_update on public.profiles;
create trigger profiles_guard_update
  before update on public.profiles
  for each row execute function public.guard_profile_update();

-- ─── Trigger: ghim dữ liệu đánh giá ──────────────────────────
-- Chỉ service role / SQL Editor (không có JWT) bỏ qua các guard dưới đây.

-- Không cho chấm một tiêu chí không thuộc trường mình hoặc bịa tên/điểm tối đa.
create or replace function public.guard_evaluation_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    return new;
  end if;

  if new.criterion_id is not null and not exists (
    select 1 from public.criteria c
    where c.id = new.criterion_id
      and c.school_id = new.school_id
      and c.name = new.criterion_name
      and c.max_score = new.max_score
      and c.tab = new.tab
  ) then
    raise exception 'bad_criterion';
  end if;

  return new;
end $$;

-- Không cho đổi người chấm, trường, đối tượng, tiêu chí của bản ghi đã lưu.
create or replace function public.guard_evaluation_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.auth_is_admin() then
    return new;
  end if;

  new.school_id := old.school_id;
  new.scorer_id := old.scorer_id;
  new.scorer_name := old.scorer_name;
  new.tab := old.tab;
  new.criterion_id := old.criterion_id;
  new.criterion_name := old.criterion_name;
  new.max_score := old.max_score;
  new.class_id := old.class_id;
  new.room_id := old.room_id;
  new.area_id := old.area_id;
  new.created_at := old.created_at;
  return new;
end $$;

drop trigger if exists evaluations_guard_insert on public.evaluations;
create trigger evaluations_guard_insert before insert on public.evaluations
  for each row execute function public.guard_evaluation_insert();

drop trigger if exists evaluations_guard_update on public.evaluations;
create trigger evaluations_guard_update before update on public.evaluations
  for each row execute function public.guard_evaluation_update();

drop trigger if exists evaluations_touch on public.evaluations;
create trigger evaluations_touch before update on public.evaluations
  for each row execute function public.touch_updated_at();

drop trigger if exists appeals_touch on public.appeals;
create trigger appeals_touch before update on public.appeals
  for each row execute function public.touch_updated_at();

-- ─── RPC nghiệp vụ ────────────────────────────────────────────

-- Dữ liệu cho form đăng ký (chưa đăng nhập).
create or replace function public.public_options() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'schools', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name)
      from public.schools), '[]'::jsonb),
    'classes', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'school_id', school_id, 'name', name) order by name)
      from public.classes), '[]'::jsonb)
  )
$$;

create or replace function public.approve_user(p_user text, p_approve boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  me public.profiles;
  target public.profiles;
begin
  select * into me from public.profiles where id = auth.uid();
  select * into target from public.profiles where code = p_user;

  if me.id is null or me.status <> 'active' or me.deleted_at is not null then
    raise exception 'forbidden';
  end if;
  if target.id is null or target.school_id is distinct from me.school_id then
    raise exception 'forbidden';
  end if;
  if not (
    me.role = 'admin'
    or (me.role = 'teacher' and target.role = 'student' and exists (
      select 1 from public.classes c
      where c.id = target.class_id and c.gvcn = me.code))
  ) then
    raise exception 'forbidden';
  end if;

  perform set_config('app.bypass_guard', 'on', true);
    update public.profiles
    set status = case when p_approve then 'active' else 'rejected' end
    where code = p_user;
end $$;

create or replace function public.set_red_flag(p_user text, p_value boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  me public.profiles;
  target public.profiles;
begin
  select * into me from public.profiles where id = auth.uid();
  select * into target from public.profiles where code = p_user;

  if me.id is null or me.role <> 'admin' or me.status <> 'active'
     or target.id is null or target.school_id is distinct from me.school_id
     or target.role <> 'student' then
    raise exception 'forbidden';
  end if;

  perform set_config('app.bypass_guard', 'on', true);
  update public.profiles set is_red_flag = p_value where code = p_user;
end $$;

create or replace function public.resolve_appeal(
  p_appeal text,
  p_status text,
  p_score numeric default null,
  p_note text default null
) returns void
language plpgsql security definer set search_path = public as $$
declare
  me public.profiles;
  appeal public.appeals;
  ev public.evaluations;
begin
  select * into me from public.profiles where id = auth.uid();
  select * into appeal from public.appeals where id = p_appeal;
  select * into ev from public.evaluations where id = appeal.evaluation_id;

  if me.id is null or me.status <> 'active' or appeal.id is null or ev.id is null
     or appeal.school_id is distinct from me.school_id then
    raise exception 'forbidden';
  end if;

  -- Giáo viên chỉ xử lý kháng nghị của lớp mình phụ trách; admin xử lý toàn trường.
  if me.role <> 'admin' and not (
    public.auth_is_duty() and (
      exists (select 1 from public.classes c where c.gvcn = me.code and c.id = ev.class_id)
      or exists (
        select 1 from public.rooms r join public.classes c on c.id = r.class_id
        where c.gvcn = me.code and r.id = ev.room_id)
      or exists (
        select 1 from public.areas a join public.classes c on c.id = a.class_id
        where c.gvcn = me.code and a.id = ev.area_id)
    )
  ) then
    raise exception 'forbidden';
  end if;
  if p_status not in ('accepted', 'rejected') then
    raise exception 'bad_status';
  end if;
  if appeal.status <> 'open' then
    raise exception 'already_resolved';
  end if;

  if p_score is not null then
    update public.evaluations
      set score = least(greatest(p_score, 0), ev.max_score)
      where id = appeal.evaluation_id;
  end if;

  update public.appeals
    set status = p_status,
        resolution_note = p_note,
        resolved_by = me.code
    where id = p_appeal;
end $$;

create or replace function public.decide_class_change(p_request text, p_approve boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  me public.profiles;
  req public.class_change_requests;
begin
  select * into me from public.profiles where id = auth.uid();
  select * into req from public.class_change_requests where id = p_request;

  if me.id is null or me.status <> 'active' or req.id is null
     or req.school_id is distinct from me.school_id
     or not (me.role = 'admin' or exists (
       select 1 from public.classes c
       where c.id = req.to_class_id and c.gvcn = me.code)) then
    raise exception 'forbidden';
  end if;

  if req.status <> 'pending' then
    raise exception 'already_resolved';
  end if;

  perform set_config('app.bypass_guard', 'on', true);
  if p_approve then
    update public.profiles set class_id = req.to_class_id where code = req.student_id;
  end if;
  update public.class_change_requests
    set status = case when p_approve then 'approved' else 'rejected' end,
        decided_by = me.code
    where id = p_request;
end $$;

-- Tổng điểm lớp trong khoảng thời gian: lớp + khu vực trực nhật + phòng KTX.
create or replace function public.class_scores(p_from timestamptz, p_to timestamptz)
returns table (
  class_id text,
  class_name text,
  class_points numeric,
  area_points numeric,
  dorm_points numeric,
  total numeric
)
language sql stable security invoker set search_path = public as $$
  select
    c.id,
    c.name,
    coalesce((select sum(e.score) from public.evaluations e
      where e.tab = 'class' and e.class_id = c.id
        and e.created_at >= p_from and e.created_at < p_to), 0) as class_points,
    coalesce((select sum(e.score) from public.evaluations e
      where e.tab = 'area'
        and e.area_id in (select a.id from public.areas a where a.class_id = c.id)
        and e.created_at >= p_from and e.created_at < p_to), 0) as area_points,
    coalesce((select sum(e.score) from public.evaluations e
      where e.tab = 'dorm'
        and e.room_id in (select r.id from public.rooms r where r.class_id = c.id)
        and e.created_at >= p_from and e.created_at < p_to), 0) as dorm_points,
    (
      coalesce((select sum(e.score) from public.evaluations e
        where e.tab = 'class' and e.class_id = c.id
          and e.created_at >= p_from and e.created_at < p_to), 0)
      + coalesce((select sum(e.score) from public.evaluations e
        where e.tab = 'area'
          and e.area_id in (select a.id from public.areas a where a.class_id = c.id)
          and e.created_at >= p_from and e.created_at < p_to), 0)
      + coalesce((select sum(e.score) from public.evaluations e
        where e.tab = 'dorm'
          and e.room_id in (select r.id from public.rooms r where r.class_id = c.id)
          and e.created_at >= p_from and e.created_at < p_to), 0)
    ) as total
  from public.classes c
  where c.school_id = public.auth_school()
  order by c.name
$$;

-- ─── RLS ──────────────────────────────────────────────────────

alter table public.schools enable row level security;
alter table public.classes enable row level security;
alter table public.profiles enable row level security;
alter table public.rooms enable row level security;
alter table public.areas enable row level security;
alter table public.criteria enable row level security;
alter table public.evaluations enable row level security;
alter table public.appeals enable row level security;
alter table public.class_change_requests enable row level security;

-- Trường: chỉ đọc, không client nào được ghi.
drop policy if exists schools_read on public.schools;
create policy schools_read on public.schools for select to authenticated
  using (id = (select public.auth_school()));
revoke insert, update, delete on public.schools from anon, authenticated;

drop policy if exists classes_read on public.classes;
create policy classes_read on public.classes for select to authenticated
  using (school_id = (select public.auth_school()) and (select public.auth_active()));

drop policy if exists classes_admin_write on public.classes;
create policy classes_admin_write on public.classes for all to authenticated
  using (school_id = (select public.auth_school()) and (select public.auth_is_admin()))
  with check (school_id = (select public.auth_school()) and (select public.auth_is_admin()));

drop policy if exists rooms_read on public.rooms;
create policy rooms_read on public.rooms for select to authenticated
  using (school_id = (select public.auth_school()) and (select public.auth_active()));

drop policy if exists rooms_admin_write on public.rooms;
create policy rooms_admin_write on public.rooms for all to authenticated
  using (school_id = (select public.auth_school()) and (select public.auth_is_admin()))
  with check (school_id = (select public.auth_school()) and (select public.auth_is_admin()));

drop policy if exists areas_read on public.areas;
create policy areas_read on public.areas for select to authenticated
  using (school_id = (select public.auth_school()) and (select public.auth_active()));

drop policy if exists areas_admin_write on public.areas;
create policy areas_admin_write on public.areas for all to authenticated
  using (school_id = (select public.auth_school()) and (select public.auth_is_admin()))
  with check (school_id = (select public.auth_school()) and (select public.auth_is_admin()));

drop policy if exists criteria_read on public.criteria;
create policy criteria_read on public.criteria for select to authenticated
  using (school_id = (select public.auth_school()) and (select public.auth_active()));

drop policy if exists criteria_admin_write on public.criteria;
create policy criteria_admin_write on public.criteria for all to authenticated
  using (school_id = (select public.auth_school()) and (select public.auth_is_admin()))
  with check (school_id = (select public.auth_school()) and (select public.auth_is_admin()));

-- Hồ sơ: xem của mình, hoặc cùng trường khi đã duyệt.
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or (school_id = (select public.auth_school()) and (select public.auth_active())));

drop policy if exists profiles_self_update on public.profiles;
create policy profiles_self_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- Đánh giá: xem theo phạm vi; trực ban/admin ghi.
drop policy if exists evaluations_read on public.evaluations;
create policy evaluations_read on public.evaluations for select to authenticated
  using (
    (select public.auth_active())
    and school_id = (select public.auth_school())
    and (
      (select public.auth_is_duty())
      or (select public.auth_is_admin())
      or class_id = (select public.auth_class())
      or room_id in (select r.id from public.rooms r where r.class_id = (select public.auth_class()))
      or area_id in (select a.id from public.areas a where a.class_id = (select public.auth_class()))
    )
  );

drop policy if exists evaluations_insert on public.evaluations;
create policy evaluations_insert on public.evaluations for insert to authenticated
  with check (
    school_id = (select public.auth_school())
    and scorer_id = (select public.auth_code())
    and (select public.auth_active())
    and ((select public.auth_is_duty()) or (select public.auth_is_admin()))
    and not exists (
      select 1 from public.rooms r where r.id = room_id and r.scoring_off)
  );

drop policy if exists evaluations_update on public.evaluations;
create policy evaluations_update on public.evaluations for update to authenticated
  using (scorer_id = (select public.auth_code()) or (select public.auth_is_admin()))
  with check (school_id = (select public.auth_school()));

-- Kháng nghị: chỉ học sinh của lớp bị ghi được gửi; trực ban/admin đọc và xử lý qua RPC.
drop policy if exists appeals_read on public.appeals;
create policy appeals_read on public.appeals for select to authenticated
  using (
    school_id = (select public.auth_school())
    and (student_id = (select public.auth_code()) or (select public.auth_is_duty()) or (select public.auth_is_admin()))
  );

drop policy if exists appeals_insert on public.appeals;
create policy appeals_insert on public.appeals for insert to authenticated
  with check (
    school_id = (select public.auth_school())
    and student_id = (select public.auth_code())
    and status = 'open'
    and (select public.auth_active())
    and exists (
      select 1 from public.profiles me
      where me.id = auth.uid() and me.role = 'student'
    )
    and exists (
      select 1 from public.evaluations e
      where e.id = evaluation_id
        and e.school_id = (select public.auth_school())
        and (
          e.class_id = (select public.auth_class())
          or e.room_id in (select r.id from public.rooms r where r.class_id = (select public.auth_class()))
          or e.area_id in (select a.id from public.areas a where a.class_id = (select public.auth_class()))
        )
    )
  );

drop policy if exists change_requests_read on public.class_change_requests;
create policy change_requests_read on public.class_change_requests for select to authenticated
  using (
    school_id = (select public.auth_school())
    and (
      student_id = (select public.auth_code())
      or (select public.auth_is_admin())
      or exists (
        select 1 from public.classes c
        where c.id = to_class_id and c.gvcn = (select public.auth_code()))
    )
  );

drop policy if exists change_requests_insert on public.class_change_requests;
create policy change_requests_insert on public.class_change_requests for insert to authenticated
  with check (
    school_id = (select public.auth_school())
    and student_id = (select public.auth_code())
    and status = 'pending'
    and (select public.auth_active())
    and exists (select 1 from public.classes c where c.id = to_class_id and c.school_id = school_id)
  );

-- ─── Storage: ảnh minh chứng, private ─────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('evidence', 'evidence', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false;

drop policy if exists evidence_read on storage.objects;
create policy evidence_read on storage.objects for select to authenticated
  using (
    bucket_id = 'evidence'
    and (storage.foldername(name))[1] = (select public.auth_school())::text
    and (select public.auth_active())
    and ((select public.auth_is_duty()) or (select public.auth_is_admin()))
  );

drop policy if exists evidence_write on storage.objects;
create policy evidence_write on storage.objects for insert to authenticated
  with check (
    bucket_id = 'evidence'
    and (storage.foldername(name))[1] = (select public.auth_school())::text
    and (select public.auth_active())
  );

drop policy if exists evidence_update on storage.objects;
create policy evidence_update on storage.objects for update to authenticated
  using (
    bucket_id = 'evidence'
    and (storage.foldername(name))[1] = (select public.auth_school())::text
    and (select public.auth_active())
  );

drop policy if exists evidence_delete on storage.objects;
create policy evidence_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'evidence'
    and (storage.foldername(name))[1] = (select public.auth_school())::text
  );

-- ─── Bảo mật bổ sung ───────────────────────────────────────────
-- Email không đọc được qua API; chỉ admin lấy được qua teacher_contacts().
revoke select on public.profiles from anon, authenticated;
grant select (id, code, school_id, class_id, full_name, role, is_red_flag, status, deleted_at, created_at)
  on public.profiles to authenticated;

create or replace function public.teacher_contacts()
returns table (code text, email text)
language sql stable security definer set search_path = public as $$
  select p.code, p.email
  from public.profiles p
  where public.auth_is_admin()
    and p.school_id = public.auth_school()
    and p.role = 'teacher'
    and p.deleted_at is null
  order by p.code
$$;

-- Realtime cho đề nghị xem lại + kết quả chấm (thông báo trên máy).
do $$ begin
  alter publication supabase_realtime add table public.appeals;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.evaluations;
exception when duplicate_object then null; end $$;

-- ─── Dọn dữ liệu cũ sau 7 ngày ────────────────────────────────
-- Xoá đề nghị xem lại, bản chấm + ảnh minh chứng cũ hơn 7 ngày, chạy 03:17 mỗi ngày.
create or replace function public.purge_old_evaluations()
returns void
language plpgsql
security definer
set search_path = public, storage
as $$
begin
  -- thiếu quyền trên storage thì vẫn xoá phần DB
  begin
    delete from storage.objects
    where bucket_id = 'evidence'
      and name in (
        select photo_path from public.evaluations
        where created_at < now() - interval '7 days' and photo_path is not null
        union
        select evidence_path from public.appeals
        where created_at < now() - interval '7 days' and evidence_path is not null
      );
  exception when others then null;
  end;

  delete from public.appeals where created_at < now() - interval '7 days';
  delete from public.evaluations where created_at < now() - interval '7 days';
end;
$$;

do $$
begin
  begin
    create extension if not exists pg_cron;
  exception when others then null;
  end;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('purge-evaluations', '17 3 * * *', 'select public.purge_old_evaluations()');
  end if;
end $$;

-- Dữ liệu chỉ sống trong tháng: giữ tháng này và tháng trước, dọn phần còn lại.
-- Chạy 00:00 giờ Việt Nam mỗi ngày; điều kiện chỉ khớp bản ghi cũ nên mỗi tháng dọn một lần.
-- Muốn chỉ giữ tháng hiện tại thì đổi interval '1 month' thành interval '0 month'.
create extension if not exists pg_cron;

select cron.schedule(
  'xoa-danh-gia-cu',
  '0 17 * * *',
  $$delete from public.evaluations
    where created_at < date_trunc('month', (now() at time zone 'Asia/Ho_Chi_Minh') - interval '1 month') at time zone 'Asia/Ho_Chi_Minh'$$
);
