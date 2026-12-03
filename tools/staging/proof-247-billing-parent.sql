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
-- =====================================================================================================================
-- TEST ONLY. THE PROOF OF MIGRATION 247 (one billing parent, the host plan as the third kind). Run AFTER 247 on TEST:
--   python3 tools/staging/run-on-test.py run tools/staging/proof-247-billing-parent.sql --who "main 247 proof"
-- It makes two throwaway host accounts and one throwaway venue billed by a host, tries every way a venue could end up
-- billed twice (or by nobody), and then UNDOES EVERYTHING with a deliberate error caught at the end, so no row is left
-- (the last select counts them: 0). Never on LIVE: the guard above refuses any project that is not TEST, and this file
-- is kept apart from the migration so pasting 247 into LIVE never runs a write-and-undo there.
-- PASS = the notice "247 PROOF PASSED" and the final row: result 247 PROOF PASSED, rows_left 0.
-- =====================================================================================================================
do $proof$
declare
  v_paid  uuid;          -- a venue with its own venueplay account (founding_id)
  v_fid   uuid;          -- that account
  v_ha    uuid;          -- throwaway host A
  v_hb    uuid;          -- throwaway host B
  v_shell uuid := gen_random_uuid();
  v_slug  text := 'test-proof-247-' || substr(md5(random()::text), 1, 8);
  v_out   text := '';
  v_want  text;
begin
  if to_regclass('public.vp_host_venues') is null
     or not exists (select 1 from pg_attribute where attrelid = 'public.vp_venues'::regclass and attname = 'host_account_id' and not attisdropped) then
    raise exception 'PROOF NOT RUN: migration 247 (or 235) has not run here. Nothing was changed.';
  end if;
  select v.id, v.founding_id into v_paid, v_fid from public.vp_venues v
   where v.founding_id is not null and v.closed_at is null order by v.created_at limit 1;
  if v_paid is null then
    raise exception 'PROOF NOT RUN: no open TEST venue with its own account (the seed has Test Alpha). Nothing was changed.';
  end if;

  begin
    insert into public.vp_host_accounts (trading_name, status) values ('Proof 247 Host A', 'pending') returning id into v_ha;
    insert into public.vp_host_accounts (trading_name, status) values ('Proof 247 Host B', 'pending') returning id into v_hb;

    -- 1. a host plan link at a venue its own account pays for: REFUSED by the trigger.
    begin
      insert into public.vp_host_venues (host_id, venue_id, games, team_count) values (v_ha, v_paid, array['trivia'], 5);
      v_out := v_out || '1:ALLOWED ';
    exception when check_violation then
      v_out := v_out || case when sqlerrm like 'VP_BILLING_PARENT%' then '1:ok ' else '1:other(' || sqlerrm || ') ' end;
    end;
    -- 2. a venue billed by nobody: REFUSED by the rule.
    begin
      insert into public.vp_venues (id, slug, name, state, au_state, postcode, suburb, status, timezone, included_players, hide_from_trusted)
      values (gen_random_uuid(), v_slug || '-none', 'Proof 247 Nobody Pays', 'QLD', 'QLD', '4220', 'Burleigh Heads', 'active', 'Australia/Brisbane', 40, true);
      v_out := v_out || '2:ALLOWED ';
    exception when check_violation then
      v_out := v_out || case when sqlerrm like '%vp_venues_one_billing_parent%' then '2:ok ' else '2:other(' || sqlerrm || ') ' end;
    end;
    -- 3. a venue billed by its own account AND a host: REFUSED by the rule.
    begin
      insert into public.vp_venues (id, founding_id, host_account_id, slug, name, state, au_state, postcode, suburb, status, timezone, included_players, hide_from_trusted)
      values (gen_random_uuid(), v_fid, v_ha, v_slug || '-two', 'Proof 247 Two Payers', 'QLD', 'QLD', '4220', 'Burleigh Heads', 'active', 'Australia/Brisbane', 40, true);
      v_out := v_out || '3:ALLOWED ';
    exception when check_violation then
      v_out := v_out || case when sqlerrm like '%vp_venues_one_billing_parent%' then '3:ok ' else '3:other(' || sqlerrm || ') ' end;
    end;
    -- 4. the venue shell billed by host A: ALLOWED. 5. host A's link there: ALLOWED.
    insert into public.vp_venues (id, host_account_id, slug, name, state, au_state, postcode, suburb, status, timezone, included_players, hide_from_trusted)
    values (v_shell, v_ha, v_slug, 'Proof 247 Shell', 'QLD', 'QLD', '4220', 'Burleigh Heads', 'active', 'Australia/Brisbane', 40, true);
    v_out := v_out || '4:ok ';
    insert into public.vp_host_venues (host_id, venue_id, games, team_count) values (v_ha, v_shell, array['trivia'], 6);
    v_out := v_out || '5:ok ';
    -- 6. host B linking the same venue while A runs it: REFUSED (host B does not bill it).
    begin
      insert into public.vp_host_venues (host_id, venue_id, games, team_count) values (v_hb, v_shell, array['trivia'], 6);
      v_out := v_out || '6:ALLOWED ';
    exception when check_violation or unique_violation then
      v_out := v_out || case when sqlerrm like 'VP_BILLING_PARENT%' then '6:ok ' else '6:other(' || sqlerrm || ') ' end;
    end;
    -- 7. moving the payer to host B under A's live link: REFUSED.
    begin
      update public.vp_venues set host_account_id = v_hb where id = v_shell;
      v_out := v_out || '7:ALLOWED ';
    exception when check_violation then
      v_out := v_out || case when sqlerrm like 'VP_BILLING_PARENT%' then '7:ok ' else '7:other(' || sqlerrm || ') ' end;
    end;
    -- 8. the venue taking its own account under A's live link (host cleared in the same write): REFUSED.
    begin
      update public.vp_venues set founding_id = v_fid, host_account_id = null where id = v_shell;
      v_out := v_out || '8:ALLOWED ';
    exception when check_violation then
      v_out := v_out || case when sqlerrm like 'VP_BILLING_PARENT%' then '8:ok ' else '8:other(' || sqlerrm || ') ' end;
    end;
    -- 9. its own account put on top of the host (host kept): REFUSED by the rule (two payers).
    begin
      update public.vp_venues set founding_id = v_fid where id = v_shell;
      v_out := v_out || '9:ALLOWED ';
    exception when check_violation then
      v_out := v_out || case when sqlerrm like '%vp_venues_one_billing_parent%' then '9:ok ' else '9:other(' || sqlerrm || ') ' end;
    end;
    -- 10. UNLINK, then MOVE: A's link ended, the payer moves to B, B links: ALLOWED.
    update public.vp_host_venues set status = 'ended', ended_at = now(), ended_reason = 'proof 247' where venue_id = v_shell and status = 'active';
    update public.vp_venues set host_account_id = v_hb where id = v_shell;
    insert into public.vp_host_venues (host_id, venue_id, games, team_count) values (v_hb, v_shell, array['musical'], 4);
    v_out := v_out || '10:ok ';
    -- 11. re-opening A's ended link while B bills the venue: REFUSED.
    begin
      update public.vp_host_venues set status = 'active', ended_at = null where venue_id = v_shell and host_id = v_ha;
      v_out := v_out || '11:ALLOWED ';
    exception when check_violation or unique_violation then
      v_out := v_out || case when sqlerrm like 'VP_BILLING_PARENT%' then '11:ok ' else '11:other(' || sqlerrm || ') ' end;
    end;
    -- 12. B's link ended, the venue takes its OWN account (host cleared in the same write): ALLOWED (its own billing).
    update public.vp_host_venues set status = 'ended', ended_at = now(), ended_reason = 'proof 247' where venue_id = v_shell and status = 'active';
    update public.vp_venues set founding_id = v_fid, host_account_id = null where id = v_shell;
    v_out := v_out || '12:ok ';

    raise exception 'vp-247-proof-undo';   -- undoes every row written above
  exception
    when raise_exception then
      if sqlerrm <> 'vp-247-proof-undo' then raise; end if;
  end;

  v_want := '1:ok 2:ok 3:ok 4:ok 5:ok 6:ok 7:ok 8:ok 9:ok 10:ok 11:ok 12:ok ';
  if v_out <> v_want then
    raise exception '247 PROOF FAILED: % (wanted %). Nothing was kept.', v_out, v_want;
  end if;
  raise notice '247 PROOF PASSED: %', v_out;
end
$proof$;
select '247 PROOF PASSED' as result,
       (select count(*) from public.vp_host_accounts where trading_name like 'Proof 247 %')
       + (select count(*) from public.vp_venues where slug like 'test-proof-247-%')            as rows_left;   -- expects 0
