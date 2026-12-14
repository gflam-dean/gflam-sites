-- =====================================================================
-- Migration 261: TRIVIA "NEXT QUESTION" COUNTS ONCE (11 Dec 2026; break test 11 Dec, RESULTS.md row G2)
-- ---------------------------------------------------------------------
-- WHY. Two "next question" requests a moment apart (two consoles on one quiz, or a retry after a lost reply) BOTH
-- advanced on TEST: question seq 2 was opened and at once replaced by seq 4, and got 0 answers. vp_host_question's
-- compare-and-set compares current_seq with what the SAME call read a moment before, so it only stops two calls inside
-- the same instant. A second call that starts after the first has committed reads the new question and moves on again.
--
-- WHAT. One NEW function, vp_host_question_from(game, host, from_seq). The console now sends the qseq it is leaving
-- (from_seq; 0 before the first question). The function locks the game's vp_trivia_games row ONLY while current_seq is
-- still from_seq, then runs the existing vp_host_question in the same transaction (which advances exactly as before).
-- A repeat finds the row moved on (a waiting lock re-reads the row after the first commits) and returns
-- {status:'stale', current_seq, phase} with nothing changed; the game Worker then answers that console with the
-- question that is current. Nothing else changes: vp_host_question, its grants, every table, policy and row stay as
-- they are, so an older Worker (or a console with no from_seq) works exactly as today.
--
-- RLS-BASELINE.json lists definer functions: after this is run, re-dump it
--   (python3 venueplay-backend/tools/dump-rls-baseline.py) and commit the diff (one new function, service_role only).
--
-- ORDER. Either order with the game Worker. The new Worker asks for vp_host_question_from and, while PostgREST answers
-- 404 (not run yet), guards Next with a read of current_seq before the old function (narrower, not atomic) and asks
-- again every five minutes. An older Worker never calls the new function.
--
-- COST. Creating a function takes no table lock. Safe to run twice.
--
-- WRITTEN, NOT RUN: not on TEST, not on LIVE. The file as committed carries the VP-STAGING-GUARD block, which REFUSES on
-- the live project: the LIVE run is everything after the guard's END marker. TEST first, then the READ-BACK.
--
-- READ-BACK (read only). Expect ONE row: vp_host_question_from | p_game_id uuid, p_auth_user_id uuid, p_from_seq integer
-- | security definer true | service_role can execute true | anon can execute false | authenticated can execute false.
--   select p.proname, pg_get_function_identity_arguments(p.oid) as args, p.prosecdef as security_definer,
--          has_function_privilege('service_role', p.oid, 'execute') as service_role_exec,
--          has_function_privilege('anon', p.oid, 'execute') as anon_exec,
--          has_function_privilege('authenticated', p.oid, 'execute') as authenticated_exec
--     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--    where n.nspname = 'public' and p.proname = 'vp_host_question_from';
--
-- ROLLBACK (either order with the Worker; it falls back to its read guard on the 404):
--   drop function if exists public.vp_host_question_from(uuid, uuid, int);
-- =====================================================================
-- VP-STAGING-GUARD-BEGIN
do $guard$
declare n bigint;
begin
  if to_regclass('vp_staging.vp_staging_marker') is null then
    raise exception 'REFUSED: no TEST marker here. This is not the venueplay TEST project (rkfaftxgzpsmmrzudlqy), or 01-mark-this-as-test.sql was not run. Nothing was changed.';
  end if;
  execute 'select count(*) from vp_staging.vp_staging_marker where project_ref = ''rkfaftxgzpsmmrzudlqy''' into n;
  if n <> 1 then
    raise exception 'REFUSED: the TEST marker does not name rkfaftxgzpsmmrzudlqy. Nothing was changed.';
  end if;
  select count(*) into n from auth.users
   where greatest(coalesce(last_sign_in_at, 'epoch'::timestamptz), coalesce(created_at, 'epoch'::timestamptz)) >= '2026-10-01'
     and not (coalesce(email, '') like '%@example.invalid' or coalesce(phone, '') like '6149157%');
  if n > 0 then
    raise exception 'REFUSED: % real person(s) signed in here since 1 Oct 2026. The TEST project only ever has fake users. Is this LIVE? Nothing was changed.', n;
  end if;
end
$guard$;
-- VP-STAGING-GUARD-END
set lock_timeout = '3s';
set statement_timeout = '60s';

do $m261$
begin
  if to_regprocedure('public.vp_host_question(uuid, uuid)') is null then
    raise exception 'REFUSED: public.vp_host_question(uuid, uuid) is not here (migration 73). Nothing was changed.';
  end if;
end
$m261$;

create or replace function public.vp_host_question_from(p_game_id uuid, p_auth_user_id uuid, p_from_seq int)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_cur   int;
  v_phase text;
begin
  -- Hold the row only while it is still on the question this console is leaving. A second call waits here for the
  -- first to commit, then re-reads the row: moved on, so not found, so stale.
  perform 1 from public.vp_trivia_games t
    where t.game_id = p_game_id and coalesce(t.current_seq, 0) = coalesce(p_from_seq, 0)
    for update;
  if not found then
    select coalesce(t.current_seq, 0), t.phase into v_cur, v_phase
      from public.vp_trivia_games t where t.game_id = p_game_id;
    -- No trivia row at all: vp_host_question gives its own refusal word (no_game, not_trivia), exactly as before.
    if not found then return public.vp_host_question(p_game_id, p_auth_user_id); end if;
    -- Nothing here before the host check but a status word; the Worker checks staff before it shows the question.
    return jsonb_build_object('status', 'stale', 'current_seq', v_cur, 'phase', v_phase);
  end if;
  return public.vp_host_question(p_game_id, p_auth_user_id);
end;
$$;

revoke all on function public.vp_host_question_from(uuid, uuid, int) from public, anon, authenticated;
grant execute on function public.vp_host_question_from(uuid, uuid, int) to service_role;

comment on function public.vp_host_question_from(uuid, uuid, int) is
  'POST /host/question with the qseq the console is leaving: advances (vp_host_question) only while current_seq is still p_from_seq; a repeat returns status stale and changes nothing (break test 11 Dec G2).';

-- PostgREST learns the new function now, not at its next schema reload.
notify pgrst, 'reload schema';

reset lock_timeout;
reset statement_timeout;
