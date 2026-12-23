-- venueplay-273-signup-pack.sql
-- THE SIGNUP PACK, PIECE 1: THE QUEUE (Dean, 23 Dec 2026, builds INBOX 1329 / 1340, Jobs row 878;
-- design ~/venue-enrich/builds/signup-pack-design-23dec.md, path B).
--
-- WRITTEN, NOT RUN. Not run on TEST, not run on LIVE. Ships only on Dean's yes. Safe to run more than once.
-- Branch r14/signup-pack-p1-23dec (base 8bbf969e6). NUMBER 273 (272 is the newest file on r13/assembly2-22dec).
--
--   vp_signup_pack_queue   one row per venue made by the self sign-up (/start, or HQ's Approve of a held start), written by
--                          the billing Worker ONLY while VPA_SIGNUP_PACK = '1' (default OFF). The Mac's autopilot drains it
--                          through the key-protected routes GET /autopilot/signup-pack/next, POST /autopilot/signup-pack/done
--                          and POST /autopilot/signup-pack/gave-up, makes the venue's TV slides with prospect-slides.py,
--                          and the hourly sweep marks a row left queued or claimed for over 24 hours gave_up (silent: no
--                          email, no note to the venue).
--
--   state      queued    waiting for the Mac
--              claimed   handed to the Mac (claimed_at, attempts + 1)
--              made      a pack was made and put on (pack = slide refs)
--              held      a pack was made but failed a check: waits in the Screen tab (last_error = why)
--              gave_up   no pack: no site, a failed check, the Mac said so, or 24 hours passed
--              removed   the venue is gone (deleted or archived) or the owner removed the pack: never handed out again
--
-- NO PERSONAL DATA: no contact name, mobile or email is kept here. The Mac reads the venue's own name, postcode and state
-- from vp_venues, and the cold-email lead id from vp_signup_starts, through the route. website_url / facebook_url /
-- logo_url / address are for PUBLIC business details the Mac finds from OUR records (piece 3); piece 1 writes none of
-- them, and nothing a person typed ever goes in them (review S2, 23 Dec: the start form's "website" is its honeypot).
-- pack holds slide ids and storage refs only, never a key or a token.
--
-- Row security ON, service role only (no policy, no grant to anon or authenticated), the same as vp_signin_texts (152).
-- AFTER IT RUNS, RLS-BASELINE.json MUST BE DUMPED AGAIN: rerun venueplay-backend/tools/dump-rls-baseline.py and commit
-- RLS-BASELINE.json (it gains "vp_signup_pack_queue": enabled), or the release check is red.
--
-- ORDER: run this BEFORE VPA_SIGNUP_PACK is set to '1'. Before it runs, with the switch OFF the Worker never touches the
-- table; with the switch ON and no table, the enqueue fails soft (the sign-up is made as today, nothing is queued) and
-- the routes answer 503.
--
-- Read back (read-only, counts only):
--   select relrowsecurity from pg_class where relname = 'vp_signup_pack_queue';                         -- true
--   select grantee, privilege_type from information_schema.role_table_grants
--    where table_name = 'vp_signup_pack_queue' and grantee in ('anon', 'authenticated', 'public');      -- no rows
--   select state, count(*) from public.vp_signup_pack_queue group by state;                             -- empty at first
--
-- Rollback (nothing else reads it; any packs already on a TV stay in vp_venue_screen):
--   drop table if exists public.vp_signup_pack_queue;

begin;

-- Give up after 3 seconds instead of queueing behind a long transaction (the foreign key takes a lock on vp_venues).
set local lock_timeout = '3s';

do $pre273$
begin
  if to_regclass('public.vp_venues') is null then
    raise exception 'REFUSED: vp_venues is missing. This is not the database this file was written for. Nothing was changed.';
  end if;
end
$pre273$;

create table if not exists public.vp_signup_pack_queue (
  id            uuid primary key default gen_random_uuid(),
  venue_id      uuid not null references public.vp_venues(id) on delete cascade,
  created_at    timestamptz not null default now(),
  state         text not null default 'queued'
                check (state in ('queued', 'claimed', 'made', 'held', 'gave_up', 'removed')),
  claimed_at    timestamptz,
  attempts      integer not null default 0 check (attempts >= 0 and attempts <= 100),
  website_url   text check (website_url is null or (length(website_url) <= 500 and website_url ~* '^https?://')),
  facebook_url  text check (facebook_url is null or (length(facebook_url) <= 500 and facebook_url ~* '^https?://')),
  logo_url      text check (logo_url is null or length(logo_url) <= 500),
  address       text check (address is null or length(address) <= 300),
  source        text not null default 'self_signup' check (source in ('self_signup', 'hq_approved')),
  last_error    text check (last_error is null or length(last_error) <= 500),
  pack          jsonb check (pack is null or jsonb_typeof(pack) = 'object'),
  made_at       timestamptz,
  constraint vp_signup_pack_queue_venue_once unique (venue_id)
);

comment on table public.vp_signup_pack_queue is
  'Migration 273 (23 Dec 2026). The sign-up pack queue: one row per self sign-up venue while VPA_SIGNUP_PACK = 1. '
  'Drained by the Mac autopilot through /autopilot/signup-pack/*. Service role only. No contact details.';

-- The Mac's next row (oldest queued first) and the hourly 24 h give-up both read by state and age.
create index if not exists vp_signup_pack_queue_state_created_idx on public.vp_signup_pack_queue (state, created_at);
create index if not exists vp_signup_pack_queue_state_claimed_idx on public.vp_signup_pack_queue (state, claimed_at);

alter table public.vp_signup_pack_queue enable row level security;
revoke all on public.vp_signup_pack_queue from public, anon, authenticated;
grant select, insert, update, delete on public.vp_signup_pack_queue to service_role;

-- SELF-CHECK: refuses to commit unless the table is locked to the service role.
do $chk273$
begin
  if not (select relrowsecurity from pg_class where oid = 'public.vp_signup_pack_queue'::regclass) then
    raise exception 'REFUSED: row security is not on for vp_signup_pack_queue. Nothing was changed.';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'vp_signup_pack_queue') then
    raise exception 'REFUSED: vp_signup_pack_queue has a policy; it must have none (service role only). Nothing was changed.';
  end if;
  -- has_table_privilege's list below covers the four row rights; TRUNCATE (which ignores row security), REFERENCES and
  -- TRIGGER are checked from the grants themselves (review NIT 5).
  if exists (select 1 from information_schema.role_table_grants
              where table_schema = 'public' and table_name = 'vp_signup_pack_queue'
                and grantee in ('PUBLIC', 'anon', 'authenticated')) then
    raise exception 'REFUSED: public, anon or authenticated holds a right on vp_signup_pack_queue (TRUNCATE included). Nothing was changed.';
  end if;
  if has_table_privilege('anon', 'public.vp_signup_pack_queue', 'select')
     or has_table_privilege('anon', 'public.vp_signup_pack_queue', 'insert')
     or has_table_privilege('anon', 'public.vp_signup_pack_queue', 'update')
     or has_table_privilege('anon', 'public.vp_signup_pack_queue', 'delete')
     or has_table_privilege('authenticated', 'public.vp_signup_pack_queue', 'select')
     or has_table_privilege('authenticated', 'public.vp_signup_pack_queue', 'insert')
     or has_table_privilege('authenticated', 'public.vp_signup_pack_queue', 'update')
     or has_table_privilege('authenticated', 'public.vp_signup_pack_queue', 'delete')
     or has_table_privilege('anon', 'public.vp_signup_pack_queue', 'truncate')
     or has_table_privilege('authenticated', 'public.vp_signup_pack_queue', 'truncate') then
    raise exception 'REFUSED: a browser role can read or write vp_signup_pack_queue. Nothing was changed.';
  end if;
  -- Tied to THIS table (review NIT 6): a table of an older shape left by "create table if not exists" is refused.
  if not exists (select 1 from pg_constraint where conname = 'vp_signup_pack_queue_venue_once'
                  and conrelid = 'public.vp_signup_pack_queue'::regclass and contype = 'u') then
    raise exception 'REFUSED: the one-row-per-venue rule is missing on vp_signup_pack_queue. Nothing was changed.';
  end if;
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'vp_signup_pack_queue'
        and column_name in ('id', 'venue_id', 'created_at', 'state', 'claimed_at', 'attempts', 'website_url', 'facebook_url',
                            'logo_url', 'address', 'source', 'last_error', 'pack', 'made_at')) <> 14 then
    raise exception 'REFUSED: vp_signup_pack_queue is not the shape this file makes (an older table is in the way). Nothing was changed.';
  end if;
end
$chk273$;

commit;
