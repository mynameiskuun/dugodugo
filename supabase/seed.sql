-- 로컬 개발 전용 시드 (pnpm db:start / db:reset 때 적용). 클라우드(운영·스테이징)에는 적용하지 않는다.
-- 개발 모드 로그인 화면의 "테스트 계정으로 로그인"이 쓰는 계정. OAuth 키 없이 기기·브라우저에서 이후 흐름을 확인하기 위함.
-- 비밀번호는 로컬 테스트 값이다 — scripts/env-local.mjs 가 같은 값을 apps/app/.env.local 에 넣는다.
--   dev1@moa.test : 프로필 있음 → 바로 보관함
--   dev2@moa.test : 프로필 없음 → 온보딩(프로필 입력)부터

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
select
  '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
  extensions.crypt('moa-dev-password', extensions.gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(),
  '', '', '', ''
from (values
  ('d0000000-0000-4000-8000-000000000001'::uuid, 'dev1@moa.test'),
  ('d0000000-0000-4000-8000-000000000002'::uuid, 'dev2@moa.test')
) as u(id, email)
on conflict (id) do nothing;

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), u.id, u.id::text, 'email',
  jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), now(), now(), now()
from auth.users u
where u.email in ('dev1@moa.test', 'dev2@moa.test')
on conflict do nothing;

-- dev1만 프로필 생성 (CAT-01 트리거가 기본 카테고리 7개를 만든다)
insert into public.profiles (id, display_name, avatar_color)
values ('d0000000-0000-4000-8000-000000000001', '개발자', '#208AEF')
on conflict (id) do nothing;

-- M8 알림 발송(로컬): pg_cron이 1분마다 부를 Edge Function 주소·비밀값 (public.run_dispatch가 Vault에서 읽는다).
-- 로컬 테스트 값이다 — scripts/env-local.mjs 가 같은 DISPATCH_SECRET을 supabase/functions/.env 에 넣는다.
-- 운영·스테이징은 SQL Editor에서 실제 값으로 직접 만든다 (docs/deploy-staging.md).
select vault.create_secret('http://kong:8000/functions/v1/dispatch_notifications', 'moa_dispatch_url');
select vault.create_secret('local-dispatch-secret', 'moa_dispatch_secret');
