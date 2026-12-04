-- ═══════════════════════════════════════════════════════════════
-- Thi đua — seed.sql
-- Chạy SAU schema.sql, trong SQL Editor (quyền postgres).
-- 1 trường PTDTNT · 1 lớp 12A2 · 4 tài khoản.
-- Mật khẩu mọi tài khoản: Demo@12345
-- Chạy lại nhiều lần được (insert on conflict / update).
--
-- Mã định danh ngắn:
--   trường     ptdtnt
--   người      ptdtnt-u01 … ptdtnt-u04
--   lớp        ptdtnt-12a2
--   phòng/khu  ptdtnt-p101 · ptdtnt-san-truoc
--   tiêu chí   ptdtnt-d001 (d = kí túc, a = khu vực, c = lớp học)
--   bản chấm   ptdtnt-e-0001
-- uuid chỉ còn ở profiles.id (khoá của auth.users).
-- ═══════════════════════════════════════════════════════════════

-- ─── Trường + lớp (trước khi tạo tài khoản để profiles.class_id hợp lệ) ─
insert into public.schools (id, name) values
  ('ptdtnt', 'PTDTNT')
on conflict (id) do update set name = excluded.name;

insert into public.classes (id, school_id, name) values
  ('ptdtnt-12a2', 'ptdtnt', '12A2')
on conflict (id) do nothing;

-- ─── Tài khoản (uuid bắt buộc cho auth.users) ─────────────────
do $$
declare u record;
begin
  for u in
    select * from (values
      ('c0000001-0000-4000-8000-000000000001'::uuid, 'quanly@gmail.com',          'Quản lý',          'admin',   null::text),
      ('c0000002-0000-4000-8000-000000000002'::uuid, 'laithiemtruong@gmail.com',  'Lài Thiêm Trường', 'student', 'ptdtnt-12a2'),
      ('c0000003-0000-4000-8000-000000000003'::uuid, 'linhthiha@gmail.com',       'Linh Thị Hà',      'student', 'ptdtnt-12a2'),
      ('c0000004-0000-4000-8000-000000000004'::uuid, 'phamhonghoa@gmail.com',     'Phạm Hồng Hoa',    'teacher', 'ptdtnt-12a2')
    ) as t(id, email, full_name, role, class_id)
  loop
    insert into auth.users (
      id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at
    ) values (
      u.id,
      '00000000-0000-0000-0000-000000000000',
      'authenticated',
      'authenticated',
      u.email,
      crypt('Demo@12345', gen_salt('bf')),
      now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object(
        'full_name', u.full_name,
        'role', u.role,
        'school_id', 'ptdtnt',
        'class_id', u.class_id
      ),
      now(),
      now()
    ) on conflict (id) do nothing;

    insert into auth.identities (
      id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at
    ) values (
      u.id, u.id, u.id::text, 'email',
      jsonb_build_object('sub', u.id::text, 'email', u.email),
      now(), now(), now()
    ) on conflict do nothing;
  end loop;
end $$;

-- ─── Sửa cột token NULL của auth.users (nếu không, đăng nhập 500) ─
do $$
declare c text;
begin
  for c in
    select column_name from information_schema.columns
    where table_schema = 'auth' and table_name = 'users'
      and column_name in ('confirmation_token', 'recovery_token', 'email_change',
        'email_change_token_new', 'email_change_token_current',
        'phone_change', 'phone_change_token', 'reauthentication_token')
  loop
    execute format('update auth.users set %I = %L where %I is null', c, '', c);
  end loop;
end $$;

-- ─── Mã người dùng ngắn (thay uuid khi tham chiếu) ────────────
update public.profiles p
set code = u.code, status = 'active', deleted_at = null, role = u.role, is_red_flag = u.red
from (values
  ('c0000001-0000-4000-8000-000000000001'::uuid, 'ptdtnt-u01', 'admin',   false),
  ('c0000002-0000-4000-8000-000000000002'::uuid, 'ptdtnt-u02', 'student', false),
  ('c0000003-0000-4000-8000-000000000003'::uuid, 'ptdtnt-u03', 'student', true),
  ('c0000004-0000-4000-8000-000000000004'::uuid, 'ptdtnt-u04', 'teacher', false)
) as u(id, code, role, red)
where p.id = u.id;

-- ─── GVCN 12A2 ────────────────────────────────────────────────
update public.classes set gvcn = 'ptdtnt-u04' where id = 'ptdtnt-12a2';

-- ─── Tiêu chí ─────────────────────────────────────────────────
insert into public.criteria (id, school_id, tab, name, max_score) values
  ('ptdtnt-d001', 'ptdtnt', 'dorm',  'Vệ sinh phòng',   20),
  ('ptdtnt-d002', 'ptdtnt', 'dorm',  'Gấp chăn màn',     10),
  ('ptdtnt-d003', 'ptdtnt', 'dorm',  'Giờ giấc',         10),
  ('ptdtnt-a001', 'ptdtnt', 'area',  'Sạch rác',         20),
  ('ptdtnt-a002', 'ptdtnt', 'area',  'Dụng cụ đúng chỗ', 10),
  ('ptdtnt-a003', 'ptdtnt', 'area',  'Không vi phạm',    10),
  ('ptdtnt-c001', 'ptdtnt', 'class', 'Nề nếp truy bài',  20),
  ('ptdtnt-c002', 'ptdtnt', 'class', 'Đồng phục',        10),
  ('ptdtnt-c003', 'ptdtnt', 'class', 'Vệ sinh lớp',      10)
on conflict (id) do nothing;

-- ─── Phòng KTX + Khu vực: tất cả thuộc 12A2 ───────────────────
insert into public.rooms (id, school_id, name, class_id) values
  ('ptdtnt-p101', 'ptdtnt', 'P101', 'ptdtnt-12a2'),
  ('ptdtnt-p102', 'ptdtnt', 'P102', 'ptdtnt-12a2'),
  ('ptdtnt-p201', 'ptdtnt', 'P201', 'ptdtnt-12a2')
on conflict (id) do nothing;

insert into public.areas (id, school_id, name, class_id) values
  ('ptdtnt-san-truoc', 'ptdtnt', 'Sân trước',        'ptdtnt-12a2'),
  ('ptdtnt-hanh-lang', 'ptdtnt', 'Hành lang tầng 1', 'ptdtnt-12a2'),
  ('ptdtnt-nha-xe',    'ptdtnt', 'Nhà xe',           'ptdtnt-12a2')
on conflict (id) do nothing;

-- ─── Bản đánh giá mẫu ─────────────────────────────────────────
insert into public.evaluations (
  id, school_id, tab, criterion_id, criterion_name, max_score,
  class_id, room_id, area_id, score, note, scorer_id, scorer_name, created_at
) values
  ('ptdtnt-e-0001', 'ptdtnt', 'dorm',
   'ptdtnt-d001', 'Vệ sinh phòng', 20, null, 'ptdtnt-p101', null, 18,
   'Sàn sạch, còn bụi ở gầm giường', 'ptdtnt-u04', 'Phạm Hồng Hoa', now() - interval '1 day'),
  ('ptdtnt-e-0002', 'ptdtnt', 'dorm',
   'ptdtnt-d002', 'Gấp chăn màn', 10, null, 'ptdtnt-p101', null, 10,
   'Không vi phạm', 'ptdtnt-u04', 'Phạm Hồng Hoa', now() - interval '1 day'),
  ('ptdtnt-e-0003', 'ptdtnt', 'class',
   'ptdtnt-c001', 'Nề nếp truy bài', 20, 'ptdtnt-12a2', null, null, 20,
   'Không vi phạm', 'ptdtnt-u03', 'Linh Thị Hà', now() - interval '1 day'),
  ('ptdtnt-e-0004', 'ptdtnt', 'class',
   'ptdtnt-c002', 'Đồng phục', 10, 'ptdtnt-12a2', null, null, 7,
   'Ba bạn thiếu phù hiệu', 'ptdtnt-u03', 'Linh Thị Hà', now() - interval '1 day'),
  ('ptdtnt-e-0005', 'ptdtnt', 'area',
   'ptdtnt-a001', 'Sạch rác', 20, null, null, 'ptdtnt-san-truoc', 14,
   'Còn lá rụng ở góc sân', 'ptdtnt-u04', 'Phạm Hồng Hoa', now() - interval '2 days'),
  ('ptdtnt-e-0006', 'ptdtnt', 'area',
   'ptdtnt-a003', 'Không vi phạm', 10, null, null, 'ptdtnt-nha-xe', 10,
   'Không vi phạm', 'ptdtnt-u03', 'Linh Thị Hà', now() - interval '2 days')
on conflict (id) do nothing;

-- ─── Kiểm tra nhanh ───────────────────────────────────────────
-- select code, full_name, role, status, is_red_flag from public.profiles order by code;
-- select id, name, gvcn from public.classes;
