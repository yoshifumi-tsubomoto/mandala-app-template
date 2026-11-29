-- =====================================================================
-- マンダラアプリ 11個目の SQL（011_name_key.sql）
-- 010 を実行したあとに、Supabase の「SQL Editor」で1回だけ実行する。
-- 実行したら、Supabase の係 school-login を置き直す（名前の鍵を入れるようにした版）。
--
-- ⑨ 氏名は学校の中だけに置く（設計図：docs/設計_氏名は学校の中だけ.md）
--   氏名は学校の Google（Classroom と、手で足す表）だけに置く。ここ（学校の外）には、
--   意味のない「名前の鍵」（本人の印の先頭16文字）だけを置く。画面に名前を出すときは、
--   学校の GAS からログインのときに受け取った「名前の鍵 → 氏名」の表で、ブラウザの中で直す。
--
--   1. profiles に name_key（名前の鍵）を足す。見られる人は今と同じ（本人と、同じ学校の先生）
--   2. 学校のアカウントの人の app_metadata に name_key を入れる（本人の画面で、自分の名前を引くため）
--   3. 今入っている表示名（生徒や先生が打った名前。氏名もありうる）を、仮の名前（「学校の生徒 1a2b」）にもどす
--      ・profiles の表示名、ログインのアカウントの表示名（user_metadata.full_name）、部屋に入ったときの名前
--      ・名簿にいない人は、次に開いたときに、ニックネームを決める画面が出る
--
-- 学校のアカウントの人は、メール欄が「本人の印の先頭32文字@school.mandala.invalid」（⑧）なので、
-- 名前の鍵はその先頭16文字、仮の名前はその先頭4文字から作れる。
-- =====================================================================

-- 1. 名前の鍵の欄
alter table public.profiles
  add column name_key text check (name_key is null or name_key ~ '^[0-9a-f]{16}$');

-- 学校のアカウントの人の仮の名前（「学校の先生 1a2b」「学校の生徒 1a2b」）
create or replace function private.school_default_name(p_email text, p_role text)
returns text
language sql immutable set search_path = ''
as $$
  select case when p_role = 'teacher' then '学校の先生 ' else '学校の生徒 ' end || left(p_email, 4)
$$;

-- 2・3. profiles：名前の鍵を入れ、表示名を仮の名前にもどす
update public.profiles p
   set name_key     = left(u.email, 16),
       display_name = private.school_default_name(u.email, u.raw_app_meta_data ->> 'school_role'),
       updated_at   = now()
  from auth.users u
 where u.id = p.user_id
   and u.email like '%@school.mandala.invalid';

-- 2・3. ログインのアカウント：app_metadata に名前の鍵、user_metadata の表示名を仮の名前に
update auth.users
   set raw_app_meta_data  = coalesce(raw_app_meta_data, '{}'::jsonb)
                            || jsonb_build_object('name_key', left(email, 16)),
       raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb)
                            || jsonb_build_object('full_name', private.school_default_name(email, raw_app_meta_data ->> 'school_role'))
 where email like '%@school.mandala.invalid';

-- 3. 部屋に入ったときの名前（学校のアカウントの人だけ。部屋の合言葉だけで入った人の名前はそのまま）
update public.mandala_members m
   set display_name = private.school_default_name(u.email, u.raw_app_meta_data ->> 'school_role')
  from auth.users u
 where u.id = m.user_id
   and m.display_name is not null
   and u.email like '%@school.mandala.invalid';
