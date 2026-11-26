-- =====================================================================
-- Migration 232: true words in the help FAQ and the saved replies (INBOX 826, claims audit part 2, 26 Nov 2026)
-- ---------------------------------------------------------------------
--   NOT RUN. Needs Dean's 'wording yes' with the rest of branch fix/player-data-faq-26nov. Words only: no table,
--   column, policy or grant. Safe to run any number of times: every update matches the words it replaces, so a row
--   Dean has edited in HQ since is left exactly as he wrote it (then change it by hand, the new words are in
--   venueplay/data/help-faq.json and venueplay/app/vp-helpdesk-hq.js).
--   Run AFTER 106, 112, 113, 120, 131, 138, 156, 162 (it changes rows they seeded or changed).
--
-- WHY. Since 21-22 Nov every player is asked a first name and a mobile and sees the three consent boxes, so the
-- patron FAQ "What happens to my details?" and the venue FAQ "Your players' details" were no longer true; the venue
-- FAQ "Contacting us" sends venues to a billing menu option nobody has proved; four saved replies promised or
-- implied more than we can show. tools/help-seed-matches-faq.test.py and tools/test-help-saved-replies.js apply this
-- file after the earlier ones and hold the repo copies to it.
--
-- IT SAYS WHAT IT DID. An HQ-edited row is skipped on purpose, so the closing block at the end counts the rows now
-- carrying 'migration 232', RAISES NOTICE naming every row it skipped (rewrite that one by hand against the live
-- words), and RAISES AN EXCEPTION only when NOTHING changed (a run that did nothing at all must not look like success;
-- 162 does the same). Read-back and rollback are at the foot of the file.
-- =====================================================================


update public.vp_help_faq
   set answer = 'Every venue asks for your first name and mobile, and you can still join trivia, musical bingo and bingo with just a name. Some venues also ask for a last name, email or postcode. You choose which of venueplay, the venue and, when one is running the game, a visiting host can send you news and offers. The venue holds the details given at that venue, and venueplay keeps your first name and mobile so you are not asked again. To be taken off a list, ask the venue or contact us and we will remove you. The full privacy policy is at venueplay.com.au/privacy.',
       updated_at = now(),
       updated_by = 'migration 232'
 where id = 'd5534a18-4428-586e-9793-f9acbf9574a1'
   and answer = 'To play you only need a name. Some venues also ask for an email, a mobile or a postcode, and may ask whether you would like to hear from them; that is always your choice and is never needed to play. Those details belong to the venue. To be taken off a venue''s list, ask the venue or contact us and we will remove you. The full privacy policy is at venueplay.com.au/privacy.';

update public.vp_help_faq
   set answer = 'Player details collected at your venue belong to your venue. Every player is asked for a first name and mobile. You choose whether to also ask for a last name, email or postcode. Players see an unticked box to hear from your venue, and only players who tick it are added to your marketing list, once you switch on Ask players to opt in in Settings. The account owner can download players who opted in. When an account is closed, the details that identify players are deleted within 90 days.',
       updated_at = now(),
       updated_by = 'migration 232'
 where id = '774e96e6-3a02-5cd1-b3ec-66dcda83efec'
   and answer = 'Player details collected at your venue belong to your venue. You choose what is collected, and asking for an email or a marketing tick is off until you switch it on. The account owner can download players who opted in. When an account is closed, the details that identify players are deleted within 90 days.';

update public.vp_help_faq
   set answer = 'If a game is on right now and something is going wrong, call 07 5228 3667 and press 2. For anything else, use the form below and we will reply by email (sent from your console while a game is on, it comes to us marked urgent), or email support@venueplay.com.au. For billing, email accounts@venueplay.com.au.',
       updated_at = now(),
       updated_by = 'migration 232'
 where id = 'df7d1acb-f519-5a1a-8889-518c0d69cb87'
   and answer = 'If a game is on right now and something is going wrong, call 07 5228 3667 and press 2. For anything else, use the form below and we will reply by email (sent from your console while a game is on, it comes to us marked urgent), or email support@venueplay.com.au. For billing, email accounts@venueplay.com.au, or call and press 4.';

update public.vp_help_saved_replies
   set body = E'Hi {first_name},\n\nThere\'s no password to remember. To sign in:\n\n1. Go to venueplay.com.au/app\n2. Put in your mobile number.\n3. We send you a code. Type it in and you\'re in.\n\nIf the code doesn\'t arrive within a minute, check it\'s the number on your account and ask for a new code. If your number has changed, reply with the new one and we\'ll update it for you.\n\nCheers,',
       updated_at = now(),
       updated_by = 'migration 232'
 where seed_key = E'venue-signin'
   and body = E'Hi {first_name},\n\nThere\'s no password to remember. To sign in:\n\n1. Go to venueplay.com.au/app\n2. Put in your mobile number (or your email, if that\'s how your login was set up).\n3. We send you a code. Type it in and you\'re in.\n\nIf the code doesn\'t arrive within a minute, check it\'s the number on your account and ask for a new code. If your number has changed, reply with the new one and we\'ll update it for you.\n\nCheers,';

update public.vp_help_saved_replies
   set body = E'Hi {first_name},\n\nThanks for letting us know. Refunds and cancellations are looked after by our accounts team, so I\'ve passed this on and they\'ll come back to you as soon as they can, usually within a business day.\n\nIf you\'d like to cancel, the account owner can also do it any time from the Account page. A monthly plan runs to the end of the current month, and an annual plan to the end of the period already paid for.\n\nCheers,',
       updated_at = now(),
       updated_by = 'migration 232'
 where seed_key = E'venue-refund'
   and body = E'Hi {first_name},\n\nThanks for letting us know. Refunds and cancellations are looked after by our accounts team, so I\'ve passed this on and they\'ll come back to you within one business day.\n\nIf you\'d like to cancel, the account owner can also do it any time from the Account page. A monthly plan runs to the end of the current month, and an annual plan to the end of the period already paid for.\n\nCheers,';

update public.vp_help_saved_replies
   set body = E'Hi {first_name},\n\nHappy to help. Could you reply with the name of the venue you played at, and the email or mobile you gave them? Once we have those, we\'ll take you off that venue\'s list, and off venueplay\'s list too if you\'d like.\n\nCheers,',
       updated_at = now(),
       updated_by = 'migration 232'
 where seed_key = E'player-details'
   and body = E'Hi {first_name},\n\nHappy to help. Could you reply with the name of the venue you played at, and the email or mobile you gave them? Once we have those, we\'ll take you off that venue\'s list.\n\nCheers,';

update public.vp_help_saved_replies
   set body = E'Hi {first_name},\n\nThanks for getting in touch. Here\'s how refunds work: within 7 days of buying, before you press start, it\'s a full refund. After 7 days, before you press start, your licence stays ready for you for a year. Once a party has started, we can\'t refund it.\n\nI\'ve passed your request to our accounts team and they\'ll come back to you as soon as they can, usually within a business day.\n\nCheers,',
       updated_at = now(),
       updated_by = 'migration 232'
 where seed_key = E'pp-refund'
   and body = E'Hi {first_name},\n\nThanks for getting in touch. Here\'s how refunds work: within 7 days of buying, before you press start, it\'s a full refund. After 7 days, before you press start, your licence stays ready for you for a year. Once a party has started, we can\'t refund it.\n\nI\'ve passed your request to our accounts team and they\'ll come back to you within one business day.\n\nCheers,';

-- The check. Words only: it reads, never writes.
do $$
declare
  done_faq int; done_rep int; skipped text := '';
  r record;
begin
  select count(*) into done_faq from public.vp_help_faq where id in ('d5534a18-4428-586e-9793-f9acbf9574a1','774e96e6-3a02-5cd1-b3ec-66dcda83efec','df7d1acb-f519-5a1a-8889-518c0d69cb87') and updated_by = 'migration 232';
  select count(*) into done_rep from public.vp_help_saved_replies where seed_key in ('venue-signin','venue-refund','player-details','pp-refund') and updated_by = 'migration 232';
  for r in select id::text as k from public.vp_help_faq where id in ('d5534a18-4428-586e-9793-f9acbf9574a1','774e96e6-3a02-5cd1-b3ec-66dcda83efec','df7d1acb-f519-5a1a-8889-518c0d69cb87') and coalesce(updated_by, '') <> 'migration 232' loop
    skipped := skipped || ' faq ' || r.k;
  end loop;
  for r in select seed_key as k from public.vp_help_saved_replies where seed_key in ('venue-signin','venue-refund','player-details','pp-refund') and coalesce(updated_by, '') <> 'migration 232' loop
    skipped := skipped || ' reply ' || r.k;
  end loop;
  if done_faq + done_rep = 0 then
    raise exception 'Migration 232 changed nothing: every help FAQ row and saved reply it targets has been edited since (or the earlier migrations have not run). Rewrite the words by hand from venueplay/data/help-faq.json and venueplay/app/vp-helpdesk-hq.js.';
  end if;
  raise notice 'Migration 232: % of 3 FAQ rows and % of 4 saved replies changed.%', done_faq, done_rep,
    case when skipped = '' then ' None skipped.' else ' Skipped (edited in HQ since, change by hand):' || skipped end;
end $$;

-- Read it back (read only):
--   select id, left(answer, 60), updated_by from public.vp_help_faq where updated_by = 'migration 232';
--   select seed_key, left(body, 60), updated_by from public.vp_help_saved_replies where updated_by = 'migration 232';

-- Rollback: put back the words 126/106 and the earlier migrations left (they are the "and answer = / and body =" text of each
-- update above), one row at a time, only where updated_by is still 'migration 232' (so a later HQ edit is never undone).
