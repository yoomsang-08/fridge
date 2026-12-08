-- 적용한 마이그레이션 번호 기록표
-- SQL Editor 에 손으로 실행하는 방식이라, 어느 번호까지 실행했는지 DB 안에 남겨 둡니다.
-- 앱은 이 표를 읽지 않습니다. 새 테이블 하나만 만들고 기존 것은 건드리지 않습니다.
-- 행 보안(RLS)을 켜고 정책을 두지 않아 앱(anon 키)에서는 읽고 쓸 수 없고, SQL Editor 에서만 다룹니다.
-- 여러 번 실행해도 안전합니다.

create table if not exists schema_migrations (
  version text primary key check (version ~ '^[0-9]{4}$'),
  name text,
  applied_at timestamptz not null default now()
);

alter table schema_migrations enable row level security;

-- 이 파일 자신을 기록합니다. 이전 번호(0001~0027)는 docs/migrations.md 의 "이미 적용한 번호 한 번에 기록하기"를 따르세요.
insert into schema_migrations (version, name)
values ('0028', 'schema_migrations')
on conflict (version) do nothing;
