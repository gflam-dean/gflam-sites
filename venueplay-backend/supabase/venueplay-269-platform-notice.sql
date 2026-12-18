-- =====================================================================
-- Migration 269: vp_platform_notice, the one outage notice HQ can switch on and off at once
-- ---------------------------------------------------------------------
-- Branch r12/outage-notice-18dec (ported from feature/hq-outage-banner-instant-18nov, old number 220 clashed; 269 is the next free after 268).
--
-- WRITTEN, NOT RUN. Not run on TEST, not run on LIVE.
--
-- WHAT IT IS. One row (id = 1) holding the words, the start and the end of the note shown across the top of the
-- host page. The billing Worker is the only thing that reads or writes it, with the service key:
--   - HQ owner only: POST /admin/notice/set, /admin/notice/clear, /admin/notice/get (an audit row for each change)
--   - public: GET /notice answers the active notice only (cached about 60 seconds), or {"on":false}
-- No browser ever touches the table: RLS on, NO policies, and every grant removed from public, anon and authenticated.
--
-- ORDER. Run it BEFORE the Worker that reads it is pasted (the Worker answers {"on":false} and HQ says "run migration
-- 269" until it has run, so nothing breaks either way). Additive only: one new table, one row. Safe to run twice.
-- RLS-BASELINE.json: one new table with RLS on, no policies, no grants; dump the baseline after it runs on live.
-- =====================================================================

create table if not exists public.vp_platform_notice (
  id          smallint primary key default 1 check (id = 1),        -- the one row
  is_on       boolean not null default false,
  text        text not null default '' check (char_length(text) <= 280),
  start_at    timestamptz,
  end_at      timestamptz,
  updated_at  timestamptz not null default now(),
  updated_by  text,
  check (not is_on or (char_length(btrim(text)) > 0 and start_at is not null and end_at is not null and end_at > start_at))
);

insert into public.vp_platform_notice (id, is_on, text) values (1, false, '')
on conflict (id) do nothing;

alter table public.vp_platform_notice enable row level security;
revoke all on public.vp_platform_notice from public, anon, authenticated;

comment on table public.vp_platform_notice is
  'The one outage notice for the host page. Service role only (the billing Worker). HQ owner sets and clears it, GET /notice shows it while active. Migration 269.';

-- Read back (read-only):
--   select relrowsecurity from pg_class where oid = 'public.vp_platform_notice'::regclass;   expects true
--   select count(*) from pg_policies where schemaname = 'public' and tablename = 'vp_platform_notice';   expects 0
--   select count(*) from information_schema.role_table_grants
--    where table_schema = 'public' and table_name = 'vp_platform_notice' and grantee in ('public', 'anon', 'authenticated');   expects 0
--   select is_on, text from public.vp_platform_notice;   expects one row, false, empty

-- ROLLBACK (nothing else uses it):
--   drop table if exists public.vp_platform_notice;
