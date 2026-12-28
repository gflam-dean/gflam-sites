# Notes for the email templates in venueplay/emails/

NOT PUBLISHED. The files in venueplay/emails/ are public on venueplay.com.au, so no note is written in them:
only the <!--IF:name--> / <!--ENDIF:name--> markers (and the bare OVERAGE markers in the two design references).
Write a template's notes here. tools/test-email-template-notes.js reads this file to know a note's words.
Each note below is in the order it stood in its template.

## prospect-reminder.html

```
<!--
  VenuePlay transactional email: A PROSPECT'S CARD REMINDER (Dean, 29 Oct 2026; migration 127).
  SCHEDULE (Dean, 5 Nov 2026 ~7pm, replacing 3/23/29): day 3 (early), one week before the free month ends (last:
  day 23, "One week left", with their stats) and the last day itself (final: day 30, "Today is the last day", stats,
  the pause tonight, what they keep if they come back). No day-29 email. Mon-Fri 9-12 and 2-5 venue time only; a last day on a weekend goes the
  Friday before as a "last" one, so it never says "today" on the wrong day. Earlier notes below are history.
  Sent by the billing Worker's hourly sweep (vpaProspectReminderSweep) while a prospect has no card: day 3 and
  day 23 of their free month (early), then the day before it ends (last: day 29), and no more (Dean, 30 Oct 2026),
  only in Dean's send window (7 Nov 2026): Monday to Friday, 9am to 12 noon and 2pm to 5pm, the venue's own local time (vpaSendAllowedAt). The "final" section (the last day itself) is no longer sent. Their free month started the first time they signed in.
  WHAT HAPPENS, word for word with the code: there is no card on the account, so nothing can be charged. A card
  added during the month is first charged when the month ends. With no card at the end the account PAUSES: the
  games switch off, the TV keeps showing their ads, nothing is lost, and the offer price they started on goes
  (a card added after that is at our price on that day). "Cancel, it's not for us" switches it off and stops
  these emails; the link opens a page that asks first, so a mail scanner never cancels anybody.
  Friendly, no pressure, never "about" on a price. Same frame as every VenuePlay email.
  DEAL PRICES (Dean, 2 Dec 2026): the offer section is for a venue ON A DEAL only (the Worker's vpaReminderDealRate: their own
  offer_rate, under the standard rate, month not over): its deal price, the day to add a card by to keep it ({{ends_on}}, their
  first month's last day) and the standard price after ({{standard_rate}}). No deal, or a figure missing: nooffer, no price.
  Sections kept or stripped by vpaTplSections: early / last / final (which reminder), offer / nooffer (did their first
  sign-in come by their offer's date, Dean 7 Nov 2026: offer_rate is decided then). Anything a paused prospect keeps
  after the pause is never written here (Dean: never mentioned publicly). keepdays ("We keep your paused account
  for N days") is OFF until Dean decides N (VPA_PAUSED_KEEP_DAYS in the Worker, 0 = not decided).
  stats / nostats (the last reminder only, Dean 5 Nov 2026 round 7): their free month in numbers ({{stats_line}}, made
  by the Worker from vpaVenueStats), or, read and empty, "you haven't had your first night yet" and the sign-in
  button ({{host_console_url}}). Stats that could not be read keep neither.
  Merge fields: {{greeting}} {{venue_name}} {{ends_on}} {{ends_when}} ("on Thu 26 Nov", or "this Sunday, 13 Dec" when a
    weekend last day is told on the Friday before: Dean, 9 Nov 2026) {{days_left}} {{offer_rate}} {{standard_rate}}
    {{card_url}} {{cancel_url}} {{terms_url}} {{privacy_url}} {{support_email}} {{support_phone}}
    {{support_tel}} {{unsubscribe_url}} {{signoff}} ("Cheers, <first name of whoever signed their welcome>, the venueplay team",
 Dean 9 Nov 2026; the team alone when nobody did, or when Dean did: "You can just say cheers", Dean 17 Nov 2026;
 from and replying to hello@, Dean 29 Oct 2026)
  House rules: no em dashes, ACT not "the ACT", never "roster".
-->
```

## upcoming-payment-group.html

```
<!--
  DESIGN REFERENCE ONLY. NOT THE EMAIL THAT IS SENT.
  The live reminder is built inline by vpaFireUpcomingEmail() in venueplay-backend/worker/venueplay-api-FULL.js and
  fires on Stripe's invoice.upcoming event. Nothing reads this file. Keep it as the layout
  reference, but change the Worker if you want to change what venues receive.

  VenuePlay transactional email: UPCOMING PAYMENT (GROUP version)
  Sent ahead of each renewal charge, for a GROUP (multiple venues on one account). Triggered by Stripe's invoice.upcoming webhook; Stripe owns the lead time.
  Simple merge fields:
    {{per_player_rate}}   e.g. "3.00"
    {{grand_total}}       group total, e.g. "$504.00"
    {{due_date}}          e.g. "24 September 2026"
    {{billing_url}}       link to the in-app billing screen
    {{host_console_url}}  link to the app host console
    {{support_email}}     e.g. "hello@venueplay.com.au"
  Overage block (only when a venue went over plan this cycle; else strip OVERAGE_START..OVERAGE_END):
    {{overage_licences}}  total player licences over plan across venues, e.g. "3"
    {{overage_nights}}    nights it went over, e.g. "2"
    {{overage_amount}}    extra charged, e.g. "$7.20"
  Repeatable rows:
    {{VENUE_ROWS}}        the Worker replaces this with one table row per venue,
                          built from the row template in the comment below
                          (venue name, its player count, its subtotal).
-->
```

```
<!-- per-venue breakdown -->
```

```
<!--
                VENUE ROW TEMPLATE (Worker repeats this once per venue, tokens per venue:
                {{venue_name}} {{player_count}} {{subtotal}}):

                <tr>
                  <td style="padding:12px 0;border-bottom:1px solid #f0f0f3;font-size:15px;color:#0A0A0B">{{venue_name}}</td>
                  <td align="center" style="padding:12px 0;border-bottom:1px solid #f0f0f3;font-size:15px;color:#3a3a44">{{player_count}}</td>
                  <td align="right" style="padding:12px 0;border-bottom:1px solid #f0f0f3;font-size:15px;font-weight:600;color:#0A0A0B">{{subtotal}}</td>
                </tr>
              -->
```

```
<!--OVERAGE_START: include only when one or more venues went over plan this cycle; else strip START..END -->
```

## upcoming-payment.html

```
<!--
  DESIGN REFERENCE ONLY. NOT THE EMAIL THAT IS SENT.
  The live reminder is built inline by vpaFireUpcomingEmail() in venueplay-backend/worker/venueplay-api-FULL.js and
  fires on Stripe's invoice.upcoming event. Nothing reads this file. Keep it as the layout
  reference, but change the Worker if you want to change what venues receive.

  VenuePlay transactional email: UPCOMING PAYMENT
  Sent ahead of each renewal charge, triggered by Stripe's invoice.upcoming webhook (Stripe owns the lead time; it offers 7 days).
  For GROUPS (multiple venues on one account), use upcoming-payment-group.html instead.
  Merge fields (replaced by the Worker before sending):
    {{player_count}}      current seats, e.g. "80"
    {{per_player_rate}}   e.g. "3.00"
    {{total_amount}}      e.g. "$192.00"
    {{due_date}}          e.g. "24 September 2026"
    {{billing_url}}       link to the in-app billing screen (change players / card)
    {{host_console_url}}  link to the app host console
    {{support_email}}     e.g. "hello@venueplay.com.au"
  Overage block (only when the venue went over plan this cycle; else strip OVERAGE_START..OVERAGE_END):
    {{overage_licences}}  peak player licences over plan, e.g. "3"
    {{overage_nights}}    nights it went over, e.g. "2"
    {{overage_amount}}    extra charged, e.g. "$7.20"
-->
```

```
<!-- summary card -->
```

```
<!--OVERAGE_START: the sender includes this block only when the venue went over its plan this cycle; remove the whole block (START..END) when they stayed within plan -->
```

```
<!-- change players -->
```

## venue-onboarding.html

```
<!--
  venueplay transactional email: VENUE ONBOARDING (to the OWNER)
  Sent to the account owner when they add a new venue from their account. It is
  written TO the owner, not to be forwarded (Dean, 5 Nov 2026: "who's sending it?
  hosts get a text message"): the venue is set up, then three steps in Dean's order
  (5 Nov 2026 evening): sign in, add hosts in Account > People (vpbAddHost texts each
  host "<venue> has set you up on venueplay. To sign in visit venueplay.com.au/app."
  and they sign in with their own mobile: it is not a personal link), then the TV.
  Carries NO billing detail: the owner's account handles the money.
  Section kept or stripped by vpaTplSections: multivenue, the "Pick <venue> ... or tap Switch venue" words, kept only
  when the owner's login has 2 or more venues, which is when the console asks which venue (index.html: staff.length > 1;
  Dean, 5 Nov 2026 round 5).
  Merge fields:
    {{venue_name}}        the new venue, e.g. "The Grand Hotel"
    {{host_console_url}}  link to the app host console sign-in
    {{support_email}}     e.g. "support@venueplay.com.au"
    {{support_phone}}     e.g. "07 5228 3667" (filled by the Worker, VP_SUPPORT_PHONE)
    {{support_tel}}       e.g. "+61752283667" (the tel: link)
-->
```

```
<!-- preheader (hidden) -->
```

```
<!-- header -->
```

```
<!-- hero -->
```

```
<!-- the steps, Dean's order for an added venue (5 Nov 2026 round 8): hosts first (ticked per venue), sign in,
           switch to the venue (only when the login has 2 or more), then the TV. -->
```

```
<!-- CTA -->
```

```
<!-- footer: the one ask, then the support line -->
```

## welcome-group.html

```
<!--
  VenuePlay transactional email: WELCOME / CONFIRMATION (GROUP version)
  Sent once, right after a GROUP (multiple venues on one account) signs up.
  Trimmed 23 Oct 2026 (email audit): every setup step and every billing fact kept, the plan
  stated once, below the steps; ends on "If you need any help, let us know" and the support line.
  Simple merge fields:
    {{total_players}}     total players across all venues, e.g. "210"
    {{monthly_total}}     group total, e.g. "$504.00"
    {{first_charge_date}} e.g. "24 September 2026"
    {{support_email}}     e.g. "support@venueplay.com.au"
    {{support_phone}}     e.g. "07 5228 3667" (filled by the Worker, VP_SUPPORT_PHONE)
    {{support_tel}}       e.g. "+61752283667" (the tel: link)
    {{nobingo_places}}    "South Australia" or "the Northern Territory": only inside the nobingo
                          section, which is kept for an SA or NT pub and stripped for everyone else
  Repeatable block:
    VENUE_BLOCKS (written in double braces below) the Worker replaces with one block per venue,
                          each built from this template (see the commented block below):
      the venue's name, one per line (Dean, 5 Nov 2026 round 4: "Your venues", a list, no buttons)
-->
```

```
<!-- login box -->
```

```
<!-- per-venue blocks -->
```

```
<!--
          VENUE LIST (Dean, 5 Nov 2026 round 4): the Worker writes one line per venue, its name only, in place of the
          venue-blocks tag above, in this shape:
          <p style="margin:0 0 6px;font-size:16px;line-height:1.5;font-weight:700;color:#0A0A0B">venue name</p>
        -->
```

```
<!-- the pink plan box, the same in every welcome (Dean, 5 Nov 2026 round 8) -->
```

```
<!-- SA and NT pubs: number bingo is off by law (Dean, 22 Oct 2026; migration 116) -->
```

```
<!-- 3 steps, in this order (Dean, 5 Nov 2026): sign in, add hosts, then the TV. No app detail. -->
```

```
<!-- CTA -->
```

```
<!-- what you agreed to, in plain terms: once, after the setup -->
```

```
<!-- footer: the one ask, then the support line -->
```

## welcome-host.html

```
<!--
  venueplay transactional email: WELCOME TO VENUEPLAY (a trivia or music bingo host who signed up on /host-signup)
  Sent ONCE by the billing Worker (vhsAccountReady) the moment /host-signup/verify makes the host account, together with
  one plain text from the same "venueplay" sender as their sign-in code. Self sign-up = straight away, any hour (Dean,
  27 Nov 2026). INBOX 854/973, builds/host-signup-design-30nov.md.
  ONE button: the text-code sign-in with their mobile filled in (hosts sign in by MOBILE, never email). What happens next:
  the host account starts as PENDING (HQ switches the host plan on) and HQ can only link a venue that already exists, so
  the words promise nothing more: no "is ready", no "set up your first venue" (review 30 Nov, the same words as the done
  screen and the host page's setting-up card). Every sentence here must stay TRUE for a pending account.
  THE NEXT STEP IS THEIRS (Dean, 12 Dec 2026): they add their own venues on the host page (Add a venue), by the venue
  lookup or as a new pub.
  Merge fields are filled by vhsRenderReady in the Worker: never rename one (tools/test-host-signup-worker.js pins the set).
  NO PHONE NUMBER (Dean, 10 Nov 2026: host emails carry no phone number), no price, no card ask, no free trial wording,
  no "expires in". Words never knock a host.
  Merge fields: {{greeting}} {{business_name}} {{login_mobile}} {{signin_url}} {{terms_url}} {{privacy_url}}
    {{unsubscribe_url}} {{signoff}}
  Only this top comment is stripped before sending, so notes go here, never inside the body.
  House rules: lowercase venueplay, no em dashes, ACT not "the ACT", never "roster", musical bingo is never "bingo".
-->
```

## welcome-hq.html

```
<!--
  VenuePlay transactional email: WELCOME (HQ-ONBOARDED VENUE)
  Sent when we create a venue by hand from HQ, not from a self-serve signup.
  Two flavours from ONE template, picked by the Worker:
    card  -> a normal paying venue that has no card on file yet (HQ onboarding
             takes no payment), so the email's job is to get the card added.
    comp  -> a complimentary / demo venue. No card, no charge, no billing talk.
  The IF:card / ENDIF:card marker pairs below (and the comp pair) are kept or
  stripped by vpaTplSections() in the Worker before sending. Do not write those
  markers out in full in this header: an HTML comment cannot nest, so the first
  one would close this comment and spill the rest of it into the email body.
  Merge fields:
    {{venue_name}}        the venue we just set up, e.g. "Tugun Surf Club"
    {{host_console_url}}  link to the app host console sign-in
    {{tv_url}}            the TV address, venueplay.com.au/tv (no venue in it)
    {{card_url}}          secure add-your-card link (card flavour only)
    {{player_count}}      players their plan covers, e.g. "80"
    {{player_rate}}       e.g. "$2.50"
    {{monthly_total}}     e.g. "$200.00"
    {{terms_url}} {{privacy_url}} {{support_email}} {{support_phone}} {{support_tel}}
    {{nobingo_places}}     "South Australia" or "the Northern Territory": only in the nobingo
                          section, kept for an SA or NT pub and stripped for everyone else
  Trimmed 23 Oct 2026 (email audit): ends on "If you need any help, let us know" and the support line.
-->
```

```
<!-- preheader (hidden) -->
```

```
<!-- header -->
```

```
<!-- hero -->
```

```
<!-- login box -->
```

```
<!-- on the house -->
```

```
<!-- SA and NT pubs: number bingo is off by law (Dean, 22 Oct 2026; migration 116) -->
```

```
<!-- 3 steps, in this order (Dean, 5 Nov 2026): sign in, add hosts, then the TV. No app detail. -->
```

```
<!-- CTA -->
```

```
<!-- your plan and the card link: after the setup steps (Dean, 5 Nov 2026: "if they have access, they have the games") -->
```

```
<!-- footer: the one ask, then the support line -->
```

## welcome-prospect.html

```
<!--
  VenuePlay transactional email: YOUR VENUEPLAY ACCOUNT (a prospect HQ or the autopilot set up in one step)
  Sent once by the billing Worker (vpaFireProspectWelcome) when HQ > Venues > Set up a prospect builds
  an account for a venue that replied "yes, tell me more" (Dean, 28 Oct 2026).

  VERSION 3 (Dean, 29 Oct 2026): on brand, the same frame as every other VenuePlay email (the dark
  header with the logo, the white card, the pink button), and it signs them in BY PHONE: "everyone has
  their phone in their hand and they may not be at their email." A prospect with a real Australian
  mobile has it on their login, so the button opens the sign-in on the mobile option with their number
  filled in, and the email says we will text them a code. With no mobile, the button is the one-click
  link (migration 123); without one, /app/go offers to email them a link. Never the email-code sign-in
  (Dean, 29 Oct 2026: "it's got to be phone number"); after the link, the app asks their name and mobile. It never tells a "this link works once, next time sign in
  with your email" story. Still short and in Dean's voice, the favour he promised (dean-sales-reply-tone).
  Everything else (the Terms tick, their TV, a first game, their card) lives in the app's first-run setup.
  It is transactional: they asked for it. Who we are and how to stop product emails are in the footer.
  Sections kept or stripped by vpaTplSections in the Worker: slides / noslides (did HQ load their screen
  ads), sms / oneclick / viacode / nooneclick (how they sign in; exactly one is kept; viacode is the short link, which opens the text-code sign-in), samelogin (their mobile and email
  are already one VenuePlay login at another venue), founding / foundingnodate / standard (offer: founding while their offer's
  sign-in date has not passed, Dean 7 Nov 2026: the free month must START by that date to keep the offer price).
  Merge fields:
    {{greeting}} {{venue_name}} {{signin_url}} {{login_email}} {{login_mobile}} {{player_count}} (their plan's players, 10 unless told) {{cancel_url}}
    {{player_rate}} {{plan_total}} (players x rate, e.g. $25.00) {{offer_phrase}} {{offer_deadline}} (the offer's own day, "30 November") {{terms_url}} {{privacy_url}} {{support_email}} {{support_phone}}
    {{support_tel}} {{unsubscribe_url}} {{signoff}} (Dean, 29 Oct 2026: "Cheers," then whoever's mailbox the venue
    wrote to (sender_name from the autopilot), then VenuePlay, then venueplay.com.au; "The VenuePlay team"
    without one. The email itself always comes from hello@ and replies go to hello@.)
  NOT A SIGN-UP THAT STARTS BILLING (Dean, 29 Oct 2026, phase 2, migration 127), worded to what the code does: a
  prospect's account has no Stripe customer or subscription, so nothing can be charged. Their free month starts the
  first time they sign in (/account/prospect-start). Reminders go on day 3, day 23 and day 29 (the day before it ends)
  (prospect-reminder.html). With no card at the end the account pauses (suspended, free_month_ended: games off,
  TV keeps its ads) and the offer price they were set up on goes. {{cancel_url}} asks before it cancels. Only the
  top comment is stripped before sending, so notes go here, never inside the body.
  House rules: no em dashes, ACT not "the ACT", never "roster".
-->
```

## welcome-self.html

```
<!--
  venueplay transactional email: WELCOME TO VENUEPLAY (a venue that set itself up with the no-card start)
  Sent ONCE by the billing Worker (vpsAccountReady) the moment /start/verify makes the account, together with one
  plain text from the same "venueplay" sender as their sign-in code (Dean, 6 Nov 2026: "send BOTH the text and the
  email ... Email: Welcome to venueplay with one sign-in button"). A venue made straight away is signed in on the
  screen, so this is the thing in their inbox that says what they signed up to and how to get back in if they close
  the tab at the bar (customer journey, problem 3).
  ONE button: the text-code sign-in with their mobile filled in (the login the start made is their mobile). It says
  which address our emails come from, so they look out for the next one (Dean, 6 Nov 2026). Then what to do first,
  in the first-run order (INBOX 87): sign in, the wizard asks which games, then put it on the TV with the screen code.
  No price talk and no card ask here: the free-month reminders do that (INBOX 85).
  It is transactional: they asked for it seconds ago. Who we are and how to stop product emails are in the footer.
  The easy way back in (Dean, 6 Nov 2026): venueplay.com.au/go/{screen code}, the page that sends a sign-in link to what is on
  the account (fix/signin-thread-10nov; the code is public, so it is never a login key itself).
  Merge fields: {{greeting}} {{venue_name}} {{login_mobile}} {{signin_url}} {{tv_code}} {{terms_url}} {{privacy_url}}
    {{support_phone}} {{support_tel}} {{unsubscribe_url}} {{signoff}}
  Only this top comment is stripped before sending, so notes go here, never inside the body.
  House rules: lowercase venueplay, no em dashes, ACT not "the ACT", never "roster", musical bingo is never "bingo".
-->
```

## welcome.html

```
<!--
  VenuePlay transactional email: WELCOME / CONFIRMATION
  Sent once, right after a venue signs up (Stripe checkout.session.completed).
  Trimmed 23 Oct 2026 (email audit): every setup step and every billing fact kept, the plan
  stated once, below the steps; ends on "If you need any help, let us know" and the support line.
  Merge fields (replaced by the Worker before sending):
    {{host_console_url}}  link to the app host console sign-in
    {{tv_url}}            the TV address, venueplay.com.au/tv (no venue in it)
    {{player_count}}      seats they signed up for, e.g. "80"
    {{monthly_total}}     e.g. "$192.00"
    {{first_charge_date}} e.g. "24 September 2026"
    {{support_email}}     e.g. "support@venueplay.com.au"
    {{support_phone}}     e.g. "07 5228 3667" (filled by the Worker, VP_SUPPORT_PHONE)
    {{support_tel}}       e.g. "+61752283667" (the tel: link)
    {{nobingo_places}}    "South Australia" or "the Northern Territory": only inside the nobingo
                          section, which is kept for an SA or NT pub and stripped for everyone else
  For GROUPS (multiple venues on one account), use welcome-group.html instead.
-->
```

```
<!-- preheader (hidden) -->
```

```
<!-- header -->
```

```
<!-- hero -->
```

```
<!-- login box -->
```

```
<!-- the pink plan box, the same in every welcome (Dean, 5 Nov 2026 round 8) -->
```

```
<!-- SA and NT pubs: number bingo is off by law (Dean, 22 Oct 2026; migration 116) -->
```

```
<!-- 3 steps, in this order (Dean, 5 Nov 2026): sign in, add hosts, then the TV. No app detail. -->
```

```
<!-- CTA -->
```

```
<!-- what you agreed to, in plain terms: once, after the setup -->
```

```
<!-- footer: the one ask, then the support line -->
```
