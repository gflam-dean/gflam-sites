/* The two emails a leaving venue gets, RUN rather than read.

   Before 16 Sep 2026 a venue that cancelled was told nothing. These checks drive the real
   functions lifted out of the Worker, with Supabase, Stripe and Resend replaced by fakes
   that record what they were asked for, so the thing under test is the shipped code and
   not a description of it. */
var bad=0, ran=0;
function pass(n,c,x){ if(typeof n!=="string")throw new Error("name first");
  if(typeof c!=="boolean")throw new Error("condition must be a boolean: "+n);
  ran++; print((c?"  ok   ":"  FAIL ")+n+(x?"   "+x:"")); if(!c)bad++; }
function find(rel){ var t=[rel,"../"+rel]; for(var i=0;i<t.length;i++){ try{var s=readFile(t[i]); if(s&&s.length>500) return s;}catch(e){} } throw new Error("cannot find "+rel); }
function lift(src,name){ var m=new RegExp("(?:async\\s+)?function\\s+"+name+"\\s*\\(").exec(src); if(!m)return null;
  var i=src.indexOf("{",m.index),d=0; for(var j=i;j<src.length;j++){ if(src[j]==="{")d++; else if(src[j]==="}"){d--; if(!d) return src.slice(m.index,j+1);} } return null; }

var BILL=find("venueplay-backend/worker/venueplay-api-FULL.js");
var VP_ABN=(/const VP_ABN = '([^']+)'/.exec(BILL)||[,""])[1];
/* The support phone (20 Oct 2026): every venue email's footer is vpaVenueEmailFoot now, so the
   lifted senders need it and the two constants it reads, from the Worker itself. */
var VP_SUPPORT_PHONE=(/const VP_SUPPORT_PHONE = '([^']+)'/.exec(BILL)||[,""])[1];
var VP_SUPPORT_TEL=(/const VP_SUPPORT_TEL = '([^']+)'/.exec(BILL)||[,""])[1];
var VP_SUPPORT_HOURS=(/const VP_SUPPORT_HOURS = '([^']+)'/.exec(BILL)||[,""])[1];   // INBOX 884: the hours line the foot carries
/* Don't contact (Jobs row 248): the lifted senders ask it; here no venue is switched on. Its own reads, holds and
   every send path are run against the whole Worker in tools/test-no-contact-248.js. */
var vpaNcHolds=async function(){ return false; }, vpaNcAccountHolds=async function(){ return false; }, vpaNcAccountHoldsByCustomer=async function(){ return false; };
eval(lift(BILL,"vpaFootPhone"));
eval(lift(BILL,"vpaEmailFootBlock"));
eval(lift(BILL,"vpaSupportHoursLines"));
eval(lift(BILL,"vpaSupportPhoneLines"));   // the shared foot (Dean, 12 Nov 2026)
eval(lift(BILL,"vpaSupportPhoneHtml"));
eval(lift(BILL,"vpaVenueEmailFoot"));
/* The sign-off (main 1181 (b), 7 Dec 2026): the manager, else "The venueplay team", lifted with the two constants it reads. */
var VPA_SIGNOFF_P=(/const VPA_SIGNOFF_P = '([^']+)'/.exec(BILL)||[,""])[1];
var VPA_SIGNOFF_MAX=parseInt((/const VPA_SIGNOFF_MAX = (\d+);/.exec(BILL)||[,"0"])[1],10);
eval(lift(BILL,"vpaVenueSignoffHtml"));
eval(lift(BILL,"vpaVenueSignoffFor"));
eval(lift(BILL,"vpaVenueSignoffForCustomer"));
/* The shell (23 Oct 2026): every venue email is now a full document in the shared card. */
eval(lift(BILL,"vpaEmailDocument"));
eval(lift(BILL,"vpaVenueEmailCard"));
eval(lift(BILL,"vpaStaffSubject"));
eval(lift(BILL,"vpaStaffPill"));
eval(lift(BILL,"vpaStaffCard"));

eval(lift(BILL,"vpaEsc"));
eval(lift(BILL,"vpaFmtDate"));
eval(lift(BILL,"vpaAccountContacts"));
/* d30 (21 Dec 2026): a host login gets the leaving and wrap-up emails only when the host is PAYING. The REAL vphHostPaying is lifted; the host tables are
   read from TABLES, and the plan's start day and the bill maths are stood in for (tools/test-host-emails-neutral-21dec.js runs those for real). */
eval(lift(BILL,"vphHostPaying"));
var VPH_UUID=/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
function vphTeamMissing(e){ return !!(e && e.status===404); }
function vpaBneDay(ms){ return new Date(ms+36000000).toISOString().slice(0,10); }
async function vphRead(env,table,q){ var m=/(auth_user_id|id)=eq\.([^&]+)/.exec(q); return (TABLES[table]||[]).filter(function(r){ return !m || r[m[1]]===decodeURIComponent(m[2]); }); }
async function vphPlanStart(env,hostId){ return (TABLES.plan_start||{})[hostId]||null; }
function vphNextBill(start){ return start ? {free_until:start} : {error:"no start"}; }
eval(lift(BILL,"vpaLeavingHtml"));
eval(lift(BILL,"vpaVenueStats"));
eval(lift(BILL,"vpaWrapHtml"));
eval(lift(BILL,"vpaTenureWords"));
eval(lift(BILL,"vpaTenureMonths"));
eval(lift(BILL,"vpaFormatWord"));
eval(lift(BILL,"vpaFireDeliveryFailure"));
eval(lift(BILL,"vpaGreeting"));
eval(lift(BILL,"vpaFirstName"));
eval(lift(BILL,"vpaHello"));
eval(lift(BILL,"vpaCustomerSite"));
eval(lift(BILL,"vpaEmailButton"));
eval(lift(BILL,"vpaTimeWithUsHtml"));
eval(lift(BILL,"vpaStatTilesHtml"));
eval(lift(BILL,"vpaGoodbyeHtml"));
/* THE CONSTANTS TOO, and this is not housekeeping. vpaVenueStats reads VPA_NOT_PLAYED and
   is wrapped in its own try/catch so a goodbye email still goes out when the numbers cannot
   be gathered. Lift the functions without the constants and it throws ReferenceError on
   every call, the catch swallows it, ok comes back false, and the wrap silently renders as
   an empty string. The email still sends and every other check stays green: exactly the
   shape of the tvStatus fault that reached a venue TV on 16 Sep. Read from the Worker, not
   retyped, so they cannot drift. */
eval("var VPA_FORMAT_WORDS=" + (/const VPA_FORMAT_WORDS = (\{[\s\S]*?\});/.exec(BILL)||[,"{}"])[1] + ";");
eval("var VPA_NOT_DEMO=" + (/const VPA_NOT_DEMO = ('[^']*');/.exec(BILL)||[,"''"])[1] + ";");   // the try-it demo filter (migration 172), lifted like the rest
eval("var VPA_NOT_PLAYED=" + (/const VPA_NOT_PLAYED = (new Set\([^;]*\));/.exec(BILL)||[,"new Set()"])[1] + ";");
eval("var VPA_OVERAGE_CENTS=" + (/const VPA_OVERAGE_CENTS = (\d+);/.exec(BILL)||[,"200"])[1] + ";");
eval("var VPA_WRAP_MAX_PER_PLAYER=" + (/const VPA_WRAP_MAX_PER_PLAYER = ([\d.]+);/.exec(BILL)||[,"1"])[1] + ";");
pass("the wrap's constants were lifted, not defaulted",
     typeof VPA_NOT_PLAYED==="object" && VPA_NOT_PLAYED.has("raffle")
     && VPA_FORMAT_WORDS.bingo90==="bingo",
     "a default here would make every wrap check below it meaningless");
eval(lift(BILL,"vpaFireCancelConfirm"));
eval(lift(BILL,"vpaLocalHour"));
eval(lift(BILL,"vpaLocalDate"));
eval(lift(BILL,"vpaLocalWeekday"));
eval(lift(BILL,"vpaLocalDateWords"));   // the last day's date on the venue's clock (INBOX 1077)
eval(lift(BILL,"vpaLastNightTs"));      // the venue's last NIGHT, 5 hours and a second before the end (review of INBOX 1077)
eval(lift(BILL,"vpaDaysBetween"));
eval(lift(BILL,"vpaLastDaySweep"));
/* DEAN'S SEND WINDOW (INBOX 720 and 722, 19 Nov 2026): the due day and the window, lifted from the Worker. */
eval(lift(BILL,"vpaAddDays"));
eval(lift(BILL,"vpaWeekday"));
eval(lift(BILL,"vpaLastDayDue"));
eval(lift(BILL,"vpaLastDayToldFor")||"");
eval(lift(BILL,"vpaLastDayClaim"));
eval(lift(BILL,"vpaLastDayRecord"));
eval(lift(BILL,"vpaNoWindowBeforeLastDay"));
eval("var VPA_SEND_TZ=" + (/const VPA_SEND_TZ = (\{[\s\S]*?\});/.exec(BILL)||[,"{}"])[1] + ";");
eval("var VPA_SEND_HOURS=" + (/const VPA_SEND_HOURS = (\[[^\]]*\]);/.exec(BILL)||[,"[]"])[1] + ";");
var VPA_SEND_FMT={};
eval(lift(BILL,"vpaSendTz"));
eval(lift(BILL,"vpaSendLocal"));
/* INBOX 853 (26 Nov 2026): the window now skips closed dates. This suite pins the ordinary window, so it runs with none (tools/test-christmas-hours.js pins the closed dates). */
var VPA_CLOSED_DATES=[];
eval(lift(BILL,"vpaClosedOn"));
eval(lift(BILL,"vpaSendOpen"));
eval(lift(BILL,"vpaSendAllowedAt"));
eval(lift(BILL,"vpaSendState"));
eval(lift(BILL,"vpaInSendWindow"));
eval(lift(BILL,"vpaLastDayWindowOpen"));
eval(lift(BILL,"vpaMrGet"));
function vpaHeaders(){ return {}; }   // vpaMrGet sends these; the fake fetch below ignores them
eval(lift(BILL,"vpaEndAfterLastNight"));

/* THE REAL ONES, KEPT. Everything lifted above lives at TOP LEVEL, so a stub declared
   inside main() is invisible to it: the function under test resolves vpaLocalHour from
   the scope it was defined in, not from the scope calling it. Eleven checks failed that
   way on the first run and not one of them was the Worker's fault. Stubs are therefore
   assigned over the real bindings out here, and the originals are kept so the date
   arithmetic can still be tested for real. */
var REAL_hour=vpaLocalHour, REAL_date=vpaLocalDate, REAL_weekday=vpaLocalWeekday;
var REAL_window=typeof vpaLastDayWindowOpen==="function" ? vpaLastDayWindowOpen : null, REAL_mrget=typeof vpaMrGet==="function" ? vpaMrGet : null;
pass("the four new functions are all in the Worker",
     typeof vpaAccountContacts==="function" && typeof vpaLeavingHtml==="function"
     && typeof vpaFireCancelConfirm==="function" && typeof vpaLastDaySweep==="function");

/* --- fakes -------------------------------------------------------------

   EVERY FAKE IS ASYNC. The real vpaSelect, vpaInsert, vpaSendEmail, vpaAuthGetUser and
   vpbStripeGet are all async and the Worker calls .catch() on several of them. A
   synchronous fake returns a plain array, .catch is undefined, and the code under test
   throws inside a try that swallows it, so the emails silently never send and the suite
   reports a pass. The first run of this file did exactly that.
   ---------------------------------------------------------------------- */
var SENT=[], AUDIT=[], SELECTS=[], STRIPE={};
async function vpaSendEmail(env,to,subject,html){ SENT.push({to:to,subject:subject,html:html}); return true; }
/* The audit lock is claimed (a row with an id) and then updated by that id (review 1 of INBOX 720, 19 Nov 2026).
   INSERT_FAILS: the next N inserts fail, as a PostgREST error makes the real vpaInsert throw. */
var AUDIT_ID=0, INSERT_FAILS=0;
async function vpaInsert(env,table,row){ if(INSERT_FAILS>0){ INSERT_FAILS--; throw new Error(table+" insert failed: blip"); }
  row=Object.assign({id:"au"+(++AUDIT_ID)},row); AUDIT.push(row); return row; }
async function vpaAuthGetUser(env,id){ return USERS[id]||null; }
async function vpbStripeGet(env,path){ var id=path.split("/")[1]; return STRIPE[id]||{}; }
var USERS={}, TABLES={};
var AUDIT_READ_FAILS=false;
async function vpaSelect(env,table,q){
  SELECTS.push(table+"?"+q);
  if(AUDIT_READ_FAILS && table==="vp_admin_audit") return [];   // the real vpaSelect answers [] on any non-2xx
  var rows=TABLES[table]||[];
  return rows.filter(function(r){
    /* THE FAKE HONOURS THE ACTUAL FILTER, action by action. The first version matched any
       row whose action merely started venue_last_day_, so narrowing the Worker's lock back
       to eq.venue_last_day_emailed changed nothing and the check stayed green while a
       refused venue would have been retried every hour for the rest of the day. */
    var am=/action=eq\.([^&]+)/.exec(q), ain=/action=in\.\(([^)]*)\)/.exec(q);
    if(am||ain){
      var want = ain ? ain[1].split(",").map(function(x){return decodeURIComponent(x.trim());})
                     : [decodeURIComponent(am[1])];
      var t=/target=eq\.([^&]+)/.exec(q);
      if(want.indexOf(r.action)===-1) return false;
      return !t || r.target===decodeURIComponent(t[1]);
    }
    /* venue_id is tested BEFORE id. "venue_id=eq.v1" contains the substring "id=eq.v1",
       so an unanchored id test matched the staff query, compared against a column the
       staff rows do not have, and returned nobody. Three checks failed on that and none
       of them were the Worker's fault. */
    var v=/venue_id=eq\.([^&]+)/.exec(q);
    if(v) return r.venue_id===decodeURIComponent(v[1]);
    var m=/(?:^|&|\?)id=eq\.([^&]+)/.exec(q);
    if(m) return r.id===decodeURIComponent(m[1]);
    return true;
  });
}
var env={ RESEND_API_KEY:"re_x", STRIPE_SECRET_KEY:"sk_x", SITE_URL:"https://venueplay.com.au",
          STRIPE_PRICE_MONTHLY:"price_founding_m", STRIPE_PRICE_ANNUAL:"price_founding_a" };

/* Clock stubs, assigned over the real bindings at top level so the lifted functions see
   them. END_TS is a sentinel: the only timestamp the stub calls "the last day". */
var END_TS=1789084740, FAKE_HOUR=8, TODAY="2026-09-16", LASTDAY="2026-09-18";
/* THE STUBS MUST HONOUR tz OR THEY CANNOT CATCH A HARDCODED CLOCK. The first version
   ignored the argument, so replacing the venue's timezone with a literal
   "Australia/Brisbane" inside the sweep passed all 49 checks. Perth is given its own hour
   and its own date here, which is what makes that mutation go red. */
var PERTH_HOUR=6, TODAY_PERTH="2026-09-15";
vpaLocalHour=function(tz){ return tz==="Australia/Perth" ? PERTH_HOUR : FAKE_HOUR; };
vpaLocalDate=function(ts,tz){
  /* The last day is the venue's last NIGHT (vpaLastNightTs, review of INBOX 1077): only that time stamp is "the last
     day" here, so a caller that names the day from the raw end again reads "today" and goes red. */
  if(ts===vpaLastNightTs(END_TS)) return LASTDAY;
  return tz==="Australia/Perth" ? TODAY_PERTH : TODAY;
};
vpaLocalWeekday=function(ts,tz){ return "Friday"; };
/* THE WINDOW, HELD (19 Nov 2026). Open on a weekday, 9 to 12 and 2 to 5, by the same fake hour and date as above,
   per venue (Perth has its own). The real vpaLastDayWindowOpen is tested on its own further down with a pinned clock. */
vpaLastDayWindowOpen=function(v){
  var perth=v && v.timezone==="Australia/Perth", h=perth?PERTH_HOUR:FAKE_HOUR, d=perth?TODAY_PERTH:TODAY, wd=vpaWeekday(d);
  return wd>=1 && wd<=5 && [9,10,11,14,15,16].indexOf(h)!==-1;
};
/* The audit read: vpaMrGet's shape. A failed read is { ok:false }, as the real one gives on a non-2xx. */
vpaMrGet=async function(env,table,q){ if(AUDIT_READ_FAILS && table==="vp_admin_audit") return { ok:false, rows:[] }; return { ok:true, rows: await vpaSelect(env,table,q) }; };
var PATCHED=[];
async function vpaPatch(env,table,filter,obj){ PATCHED.push({filter:filter,obj:obj});
  var idm=/^id=eq\.(.+)$/.exec(filter);
  if(table==="vp_admin_audit" && idm) AUDIT.filter(function(a){ return a.id===decodeURIComponent(idm[1]); }).forEach(function(a){ for(var k in obj) a[k]=obj[k]; });
  return {}; }
async function vpaVenuesForCustomer(env,cust){
  return [[{id:"vA",name:"Cancelled",status:"active",cancel_at_period_end:true},
           {id:"vB",name:"Chargeback",status:"active",cancel_at_period_end:false}],{id:"f1"}];
}

/* The functions under test are async. jsc has no top-level await, so the body runs inside
   an async main() and the microtask queue is drained at the end. Without the drain the
   script exits with every check still pending and reports a cheerful zero failures, which
   is the worst possible outcome for a test. */
async function main(){
/* --- who gets told ------------------------------------------------------ */
USERS={ u1:{email:"manager@thepub.com.au"}, u2:{email:"Owner@ThePub.com.au"}, u3:{email:null} };
TABLES={ vp_venue_staff:[ {venue_id:"v1",auth_user_id:"u1"},
                          {venue_id:"v1",auth_user_id:"u2"},
                          {venue_id:"v1",auth_user_id:"u3"} ] };
var who = await vpaAccountContacts(env, {contact_email:"accounts@thepub.com.au"}, "v1");
pass("the billing contact is told", who.indexOf("accounts@thepub.com.au")!==-1, who.join(", "));
pass("every manager login is told too", who.indexOf("manager@thepub.com.au")!==-1 && who.indexOf("owner@thepub.com.au")!==-1);
pass("a login with no email address cannot add an empty recipient", who.length===3, who.length+" recipients");
/* The billing contact IS one of the managers here, in different capitals. Three rows
   describe two people, so two emails go out. The first version of this check expected
   three and was simply wrong about its own fixture. */
var dup = await vpaAccountContacts(env, {contact_email:"MANAGER@thepub.com.au"}, "v1");
pass("the same person under two roles is only emailed once", dup.length===2, dup.join(", "));
pass("and the address is normalised, so capitals cannot sneak a duplicate through",
     dup.indexOf("manager@thepub.com.au")!==-1 && dup.indexOf("MANAGER@thepub.com.au")===-1);

/* --- the confirmation --------------------------------------------------- */
SENT=[]; AUDIT=[];
await vpaFireCancelConfirm(env, {venueId:"v1", name:"The Pub", ends:"18 September 2026",
                           account:{contact_email:"accounts@thepub.com.au"}});
pass("everyone on the account gets the confirmation", SENT.length===3, SENT.length+" sent");
var c=SENT[0]||{subject:"",html:""};
pass("the subject says what it is", c.subject.indexOf("cancellation is confirmed")!==-1, c.subject);
pass("the last day is in the subject, not just buried in the body", c.subject.indexOf("18 September 2026")!==-1);
pass("the body names the venue", c.html.indexOf("The Pub")!==-1);
pass("it says the service runs until the last day", c.html.indexOf("Your account stays on until midnight on <b>18 September 2026</b>")!==-1,
     (c.html.match(/You have cancelled[^.]*\.[^.]*\./)||[""])[0]);
/* MIDNIGHT ON THE NAMED DAY (Dean 4 Dec 2026, INBOX 1106/1113 option A): the access line says "until midnight on <day>",
   the undo line says "any time on <day>" (the undo ends at the Stripe end, 9:59:59pm in Perth), and "close" is gone. */
pass("MIDNIGHT: the confirmation says no \"close\" for the last day any more (no \"until close\", \"up to close\", \"to close\")",
     !/until close|up to close|to close|Until close/i.test(c.html), (c.html.match(/[^.>]*(until close|up to close|to close)[^.<]*/i)||[""])[0]);
pass("MIDNIGHT: the confirmation's row is \"Until midnight that day\"", c.html.indexOf("Until midnight that day")!==-1);
pass("MIDNIGHT: the confirmation's undo line is \"any time on 18 September 2026\", with no \"until\"",
     /Changed your mind\? You can undo this yourself on your billing page any time on 18 September 2026, and nothing will have been interrupted\./.test(c.html)
     && !/until/.test((c.html.match(/Changed your mind\?[^<]*/)||[""])[0]), (c.html.match(/Changed your mind\?[^<]*/)||[""])[0]);
pass("MIDNIGHT: the confirmation's preheader says \"Undo it any time on your last day.\"",
     c.html.indexOf("Undo it any time on your last day.")!==-1 && c.html.indexOf("up to close")===-1);
pass("and that the screens keep earning until close",
     c.html.indexOf("TVs keep showing your advertising")!==-1);
pass("it says there is no further charge", c.html.indexOf("no further charge")!==-1);
/* NO DAY COUNT (INBOX 1012, 2 Dec 2026). The 90 days is a hidden buffer, never told to a venue (Dean, 23 Nov:
   memory no-90-day-link-email), and the locked privacy page (21 Nov) gives no day count either. The email says what
   is true in the privacy page's own words and links to it. */
var cTxt=c.html.replace(/<[^>]+>/g," ").replace(/&#39;/g,"'").replace(/\s+/g," ");
pass("NO DAY COUNT: the confirmation names no number of days, months or weeks for what is kept (never \"90 days\")",
     !/\b\d+\s*(days?|months?|weeks?)\b|\bninety\b|three months/i.test(cTxt), (cTxt.match(/[^.]*\b\d+\s*(days?|months?|weeks?)\b[^.]*/i)||[""])[0]);
pass("it says what stays, and what the privacy page says happens after, in its words",
     cTxt.indexOf("Your members list, your advertising slides, your raffle and members draw history all stay on the account after your last day, so if you come back soon everything is where you left it. Some time after an account closes, the names and contact details on its player list and members list are deleted, as our privacy policy explains.")!==-1, cTxt.slice(cTxt.indexOf("Nothing is thrown"), cTxt.indexOf("Nothing is thrown")+420));
pass("and links to the privacy page it is quoting", c.html.indexOf("/privacy")!==-1);
pass("it tells them how to undo it", c.html.indexOf("Undo this cancellation")!==-1);
pass("the confirmation has no Gflam Group or ABN either",
     c.html.indexOf("Gflam Group")===-1 && c.html.indexOf("ABN")===-1);
/* The confirmation is sent the second they click, when they have not decided anything
   they can regret yet. The price warning belongs on the one that lands two days out. */
pass("and it does NOT carry the price warning, which belongs on the 48-hour email",
     c.html.indexOf("the rate does not come back")===-1);
/* A SERVICE MESSAGE MUST NOT CARRY ONE. An unsubscribe on a notice that your service is
   stopping invites someone to switch off the one email they cannot afford to miss. */
pass("it carries NO unsubscribe link", c.html.indexOf("unsubscribe")===-1 && c.html.indexOf("Unsubscribe")===-1);
pass("it is recorded in the audit", AUDIT.length===1 && AUDIT[0].action==="venue_cancel_confirm_emailed");
pass("and the audit names who Resend ACCEPTED it for",
     (AUDIT[0].detail.accepted||[]).length===3 && (AUDIT[0].detail.refused||[]).length===0,
     JSON.stringify(AUDIT[0].detail.accepted));

/* --- the real date maths, before anything is stubbed ---------------------- */
/* CANCELLING INSIDE THE LAST TWO DAYS GETS THE GOODBYE, NOT THE CONFIRMATION.
   The sweep only ever fires at exactly two days out, so these venues used to get the plain
   confirmation and never saw the wrap, the price warning or "we are sorry to see you go". */
SENT=[]; AUDIT=[];
/* The same three-address account the confirmation test uses, so "one each, no duplicates"
   is actually testing something: a single recipient could not tell one email per address
   from one email in total. */
USERS={ u1:{email:"manager@thepub.com.au"}, u2:{email:"Owner@ThePub.com.au"}, u3:{email:null} };
TABLES={ venueplay_founding:[{id:"f1",contact_email:"accounts@thepub.com.au",contact_name:"Dean Tindale"}],
         vp_venue_staff:[{venue_id:"v1",auth_user_id:"u1"},{venue_id:"v1",auth_user_id:"u2"},
                         {venue_id:"v1",auth_user_id:"u3"}],
         vp_admin_audit:[] };
await vpaFireCancelConfirm(env, {venueId:"v1", name:"The Pub", ends:"18 September 2026",
  /* The WHOLE account object, the way vpbCancelVenue passes o.account. A bare {id} left the
     billing contact out of the recipients, and that is the person most likely to act on a
     cancellation. The fixture, not the Worker, but a test that quietly drops a recipient is
     a test that would not notice the Worker doing it. */
  account:{id:"f1",contact_email:"accounts@thepub.com.au",contact_name:"Dean Tindale"},
  endTs:END_TS, timezone:"Australia/Brisbane",
  createdAt:new Date(END_TS*1000 - 305*86400000).toISOString(),
  players:20, rateCents:250, rate:"$2.50", founding:true, contactName:"Dean Tindale"});
var near=SENT[0]||{subject:"",html:""};
pass("cancelling one day out sends the GOODBYE, not the confirmation",
     near.subject.indexOf("last day on venueplay")!==-1, near.subject);
/* Dean, 17 Sep 2026: "just send the second one if they are inside the window." ONE email,
   not both. Two arriving a second apart, one of them saying less than the other, reads as a
   system with a stutter and buries the one that matters. */
pass("and ONLY that one: no confirmation goes with it",
     SENT.every(function(m){ return m.subject.indexOf("cancellation is confirmed")===-1; }),
     SENT.map(function(m){ return m.subject; }).join(" | "));
/* Not a fixed count: what matters is that each address got it ONCE. Asserting "3" would
   break the day somebody changes the fixture and would say nothing about duplicates. */
pass("each address gets it exactly once",
     SENT.length >= 2 && new Set(SENT.map(function(m){ return String(m.to||"").toLowerCase(); })).size === SENT.length,
     SENT.map(function(m){ return m.to; }).join(" | "));
/* Dean, 5 Nov 2026 round 6: the goodbye is rewritten short, warm and plain, true facts only. No price box. */
pass("and it carries the warm goodbye the confirmation does not, with no price talk",
     near.html.indexOf("We&#39;re sorry to see you go, and thank you.")!==-1
     && near.html.indexOf("a player a month")===-1, "sorry, thanks, no price box");
pass("it is logged under the SWEEP's action so the sweep cannot send a second one",
     AUDIT.some(function(a){ return a.action==="venue_last_day_emailed"; }),
     JSON.stringify(AUDIT.map(function(a){return a.action;})));
pass("and it wishes them well",
     near.html.indexOf("all the very best")!==-1);

/* THE WEBHOOK ONLY CARES ABOUT THE TWO EMAILS THAT MATTER. A pattern that matched
   everything would fill the audit table at the rate we send; one that matched nothing would
   quietly record no deliveries at all and look identical to a webhook nobody configured. */
eval("var VPA_LEAVING_SUBJECT=" + (/const VPA_LEAVING_SUBJECT = (\/.*\/i);/.exec(BILL)||[,"/$^/"])[1] + ";");
pass("the leaving-subject pattern matches BOTH real subjects",
     VPA_LEAVING_SUBJECT.test("Friday is your last day on venueplay")
     && VPA_LEAVING_SUBJECT.test("Your venueplay cancellation is confirmed - last day 19 September 2026"));
pass("and does not match the everyday mail",
     !VPA_LEAVING_SUBJECT.test("Your VenuePlay receipt")
     && !VPA_LEAVING_SUBJECT.test("Welcome to venueplay")
     && !VPA_LEAVING_SUBJECT.test("Your upcoming payment"));
pass("the webhook records delivery for a leaving email, and ignores the rest",
     /email\.delivered/.test(BILL) && /venue_leaving_email_delivered/.test(BILL)
     && /ignored: 'delivered, not a leaving email'/.test(BILL));

pass("two whole days apart is two, across a month end",
     vpaDaysBetween("2026-09-30","2026-10-02")===2, String(vpaDaysBetween("2026-09-30","2026-10-02")));
pass("the same day is zero", vpaDaysBetween("2026-09-16","2026-09-16")===0);
pass("a past date is negative, so it can never look like 2",
     vpaDaysBetween("2026-09-18","2026-09-16")===-2);
/* 1789084800 is Fri 18 Sep 2026 10:19 Brisbane, which is Wellshot's real cancel_at. */
pass("the weekday is named from the venue's own clock",
     REAL_weekday(1789084740,"Australia/Brisbane")==="Friday",
     REAL_weekday(1789084740,"Australia/Brisbane"));
pass("and Perth reads the same instant as its own day",
     REAL_weekday(1789084740,"Australia/Perth")==="Friday");
/* 15:00 UTC is already the next day in Brisbane and still the previous evening in Perth.
   That two-hour gap is the whole reason the timezone column is used rather than one
   national clock: a single Brisbane clock would end a Perth venue's night on the wrong
   date entirely. The first version of this check used a timestamp where the two agreed,
   so it could not have caught a Brisbane-only implementation. */
pass("a venue's day is its own, not Brisbane's",
     REAL_date(1789657200,"Australia/Brisbane")!==REAL_date(1789657200,"Australia/Perth"),
     REAL_date(1789657200,"Australia/Brisbane")+" vs "+REAL_date(1789657200,"Australia/Perth"));

/* --- the 48-hour warning ------------------------------------------------- */
async function sweepWith(lastDay, hour, alreadySent){
  SENT=[]; AUDIT=[]; LASTDAY=lastDay; FAKE_HOUR=hour;
  TABLES={
    /* A VENUE WITH A HISTORY, because the wrap is now the point of this email.
       created_at and max_players drive "for the last N months" and the per-player figure;
       the sessions, games and players drive everything inside the box. Without them the
       wrap returns an empty string and the checks below cannot tell a broken wrap from a
       venue that never played. Ten months back, so the tenure reads in months not weeks. */
    vp_venues:[{id:"v1",name:"The Pub",founding_id:"f1",timezone:"Australia/Brisbane",
                created_at:new Date(END_TS*1000 - 305*86400000).toISOString(), max_players:20}],
    venueplay_founding:[{id:"f1",contact_email:"accounts@thepub.com.au",stripe_subscription_id:"sub_1"}],
    vp_venue_staff:[{venue_id:"v1",auth_user_id:"u1"}],
    vp_sessions:[{id:"s1",venue_id:"v1",started_at:"2026-08-06T10:00:00.000Z",overage_approved_count:4},
                 {id:"s2",venue_id:"v1",started_at:"2026-08-13T10:00:00.000Z",overage_approved_count:0}],
    vp_games:[{session_id:"s1",format:"bingo90"},{session_id:"s1",format:"trivia"},
              {session_id:"s2",format:"bingo90"},{session_id:"s2",format:"raffle"}],
    vp_players:[{session_id:"s1"},{session_id:"s1"},{session_id:"s1"},
                {session_id:"s2"},{session_id:"s2"},
                {session_id:"s1",is_test:true}],
    vp_admin_audit: alreadySent ? [{action:"venue_last_day_emailed",target:"venue:v1"}] : [],
  };
  STRIPE={ sub_1:{ cancel_at: END_TS, items:{data:[{price:{id:"price_standard_m",unit_amount:300}}]} } };
  return vpaLastDaySweep(env);
}

var r1=await sweepWith("2026-09-18",10,false);
pass("two days out, a Wednesday at 10am, they are told", r1.sent===1 && SENT.length===2, "sent "+SENT.length+" email(s)");
var d=SENT[0]||{subject:"",html:""};
pass("the subject NAMES THE DAY, which is what a publican plans around",
     d.subject==="Friday is your last day on venueplay", d.subject);
pass("the body names the day too", d.html.indexOf("Friday is your last day")!==-1);
pass("it says the account stays on until MIDNIGHT on the last day, games and ads included",
     /Your account stays on until midnight on <b>Friday \d{1,2} September 2026<\/b>\. Keep running games, and your screens keep showing your ads until then\./.test(d.html),
     (d.html.match(/Your account stays on until midnight on <b>[^.]*\./)||[""])[0]);
pass("and that they can undo it, with ONE button, any time ON that day (no \"until close\")",
     /<b>Changed your mind\?<\/b> You can undo this any time on Friday \d{1,2} September 2026\./.test(d.html)
     && (d.html.match(/<a href="[^"]*" style="display:inline-block;background:#FF1F8E/g)||[]).length===1);
var dBody=d.html.replace(/<div[^>]*display:none[^>]*>[\s\S]*?<\/div>/g,"");
pass("MIDNIGHT: the goodbye has no \"until close on\" (or any \"close\" for the last day) left",
     !/until close|up to close|to close|Until close/i.test(d.html), (d.html.match(/[^.>]*(until close|up to close|to close)[^.<]*/i)||[""])[0]);
pass("MIDNIGHT: \"until midnight on\" is in the body ONCE, in the access line",
     (dBody.match(/until midnight on/g)||[]).length===1 && /<p[^>]*>Your account stays on until midnight on <b>/.test(dBody),
     (dBody.match(/until midnight on/g)||[]).length+" in the body");
pass("MIDNIGHT: the undo line has no \"until\" (the undo really ends at the Stripe end, 9:59:59pm in Perth)",
     /<b>Changed your mind\?<\/b> You can undo this any time on /.test(d.html) && !/until/.test((d.html.match(/<b>Changed your mind\?<\/b>[^<]*/)||[""])[0]),
     (d.html.match(/<b>Changed your mind\?<\/b>[^<]*/)||[""])[0]);
pass("MIDNIGHT: the preheader reads \"Your account stays on until midnight on Friday 18 September 2026, and you can undo this any time on Friday 18 September 2026.\"",
     d.html.indexOf("Your account stays on until midnight on Friday 18 September 2026, and you can undo this any time on Friday 18 September 2026.")!==-1
     && d.html.indexOf("any time until then")===-1);
/* The "two days seemed fairer" line was cut on Dean's instruction, 17 Sep 2026. What
   replaced it as the opening is the thing worth protecting: this email exists to be warm
   before it is administrative, so it must still open by being sorry they are going and
   naming how long they stayed. */
/* THE GREETING IS THE VENUE'S OWN CLOCK, and only a real first name. */
pass("it opens with a greeting", /Good (morning|afternoon|evening)/.test(d.html), (d.html.match(/Good (morning|afternoon|evening)[^<]*/)||[""])[0]);
pass("morning, afternoon and evening are told apart by the venue's hour",
     REAL_hour && (function(){
       var save=vpaLocalHour, got=[];
       [8,14,20].forEach(function(h){ vpaLocalHour=function(){ return h; }; got.push(vpaGreeting("Australia/Brisbane")); });
       vpaLocalHour=save;
       return got.join("|")==="Good morning|Good afternoon|Good evening";
     })());
pass("a first name is used, a trading name is not",
     vpaFirstName("Dean Tindale","The Pub")==="Dean"
     && vpaFirstName("The Mini Bar","The Mini Bar")===""
     && vpaFirstName("manager","The Pub")===""
     && vpaFirstName("","The Pub")==="",
     "contact_name holds whatever was typed at signup");
pass("it opens by being sorry to see them go, and thanks them",
     d.html.indexOf("We&#39;re sorry to see you go, and thank you.")!==-1);
pass("and says how long they have been with us",
     /It&#39;s been a pleasure having The Pub with us for the last (\d+ months|month|year|few weeks)\./.test(d.html), (d.html.match(/pleasure having[^.]*\./)||[""])[0]);
pass("it never asks why they are leaving (they were asked when they cancelled), and drops the old repeats",
     !/why|what went wrong|did not work|stays yours|one click/i.test(d.html.replace(/<[^>]+>/g," ")));
/* THE PRICE BOX IS GONE (Dean, 5 Nov 2026 round 6). It printed whatever o.rate held, and one email read "you are on
   true a player a month". The goodbye now says no price at all, and nothing it prints can be a stray value. */
pass("no price, no rate warning", d.html.indexOf("a player a month")===-1 && d.html.indexOf("the price will not wait")===-1 && d.html.indexOf("the rate does not come back")===-1);
var junk = vpaGoodbyeHtml(env, { day: "Friday", dated: "18 September 2026", name: "The Pub", hello: "Hi Sam,", tenure: true, rate: true, founding: true, wrap: "", stats: { ok: true, nights: "x" } });
var junkText = junk.replace(/<!--[\s\S]*?-->/g," ").replace(/<style[\s\S]*?<\/style>/g," ").replace(/<[^>]+>/g," ");
pass("THE FILL BUG: given true, undefined or junk for the rate, the tenure or the stats, no stray value reaches the words",
     !/\b(true|false|undefined|null|NaN)\b|\[object/.test(junkText) && junkText.indexOf("for the last")===-1 && junkText.indexOf("Your time with venueplay")===-1, junkText.slice(0,400));
var none = vpaGoodbyeHtml(env, { day: "Friday", dated: "18 September 2026", name: "The Pub", hello: "Hi Sam,", tenure: "7 months", stats: { ok: true, nights: 0, totalGames: 0, totalPlayers: 0 } });
pass("a venue that never ran a night gets the goodbye without a \"time with venueplay\" box", none.indexOf("Your time with venueplay")===-1 && none.indexOf("for the last 7 months")!==-1);
var withStats = vpaGoodbyeHtml(env, { day: "Friday", dated: "18 September 2026", name: "The Pub", tenure: "7 months",
  stats: { ok: true, nights: 13, totalGames: 31, totalPlayers: 1204, regulars: 88, subscribers: 236, biggest: { players: 74, at: "2026-08-14T09:30:00Z" } } }).replace(/<[^>]+>/g," ").replace(/&#9656;/g,"▸").replace(/&#39;/g,"'").replace(/\s+/g," ");
/* Round 8: the numbers as tiles (games, players, subscribers), then nights, regulars and the biggest night. */
pass("with their numbers, right after the thank you: tiles for games, players and subscribers, then nights, regulars and the biggest night",
     withStats.indexOf("for the last 7 months. Your time with venueplay 31 games 1,204 players 236 subscribers ▸ 13 nights of games ▸ 88 regulars came back for another night ▸ Your biggest night: 74 players on 14 August 2026") !== -1, withStats.slice(0, 600));
var noSubs = vpaGoodbyeHtml(env, { day: "Friday", dated: "18 September 2026", name: "The Pub", tenure: "7 months", stats: { ok: true, nights: 2, totalGames: 3, totalPlayers: 40, subscribers: null } });
pass("subscribers that could not be read get no tile (never a 0)", noSubs.indexOf("subscriber") === -1 && noSubs.indexOf(">3</div>") !== -1);
var keep = vpaGoodbyeHtml(env, { day: "Friday", dated: "18 September 2026", name: "The Pub" }).replace(/<[^>]+>/g," ").replace(/&#9656;/g,"▸").replace(/&#39;/g,"'").replace(/\s+/g," ");
pass("the pink box says what stays on the account (members list, ad slides, draw history, billing page) and what the privacy page says comes after, with no day count",
     keep.indexOf("Here's what stays on your account ▸ Your members list ▸ Your ad slides ▸ Your raffle and members draw history ▸ Your billing page Come back soon and everything is where you left it. Some time after an account closes, the names and contact details on its player list and members list are deleted, as our privacy policy explains.") !== -1, keep.slice(0, 900));
pass("NO DAY COUNT in the goodbye (INBOX 1012): no number of days, months or weeks anywhere in it (never \"90 days\")",
     !/\b\d+\s*(days?|months?|weeks?)\b|\bninety\b|three months/i.test(keep), (keep.match(/[^.]*\b\d+\s*(days?|months?|weeks?)\b[^.]*/i)||[""])[0]);
/* THE PRIVACY PAGE IS THE SOURCE (locked 21 Nov 2026): the sentence both emails echo must still be on it, word for word.
   If the page ever changes, this goes red and the emails are re-worded to match, never the other way round. */
var PRIV=find("venueplay/privacy.html").replace(/<[^>]+>/g," ").replace(/&#39;|&rsquo;/g,"'").replace(/\s+/g," ");
pass("the privacy page still says it: \"Some time after a venue closes its account, we delete the names and contact details on its player list and members list.\" (and gives no day count there)",
     PRIV.indexOf("Some time after a venue closes its account, we delete the names and contact details on its player list and members list.")!==-1);
/* Dean: "remove gflam group from the bottom of it." */
pass("the holding company and the ABN are NOT on a leaving email",
     d.html.indexOf("Gflam Group")===-1 && d.html.indexOf("ABN")===-1);
var dTxt=d.html.replace(/<[^>]+>/g," ").replace(/&#39;/g,"'").replace(/\s+/g," ").replace(/with us for the last [^.]*\./,"with us for the last TENURE.");   // their time with us is not a retention promise
pass("NO DAY COUNT in the goodbye the cancel sends (INBOX 1012): no \"90 days\" and no other number of days, months or weeks",
     !/\b\d+\s*(days?|months?|weeks?)\b|\bninety\b|three months/i.test(dTxt), (dTxt.match(/[^.]*\b\d+\s*(days?|months?|weeks?)\b[^.]*/i)||[""])[0]);
/* The wrap is the last appeal, so it has to actually be in there. Counted rather than
   matched on wording, because the copy inside it will keep changing. */
pass("it carries their time with venueplay, from the same numbers the wrap read", d.html.indexOf("Your time with venueplay")!==-1);
pass("its one button keeps the account", d.html.indexOf(">Keep my account</a>")!==-1);
pass("the warning carries NO unsubscribe", d.html.toLowerCase().indexOf("unsubscribe")===-1);

/* DON'T CONTACT (Jobs row 248): the same due venue with HQ's switch on (the real vpaNcHolds and its reads are run against
   the whole Worker in tools/test-no-contact-248.js; here the sweep's own call to it is what is proven). */
var NC_SEEN=[];
vpaNcHolds=async function(env,id){ NC_SEEN.push(id); return id==="v1"; };
var rNc=await sweepWith("2026-09-18",10,false);
pass("row 248: Don't contact on: no last-day email, nothing claimed, and the reason is written down",
     rNc.sent===0 && SENT.length===0 && NC_SEEN.indexOf("v1")!==-1 && (rNc.why||[]).join(" ").indexOf("Don't contact is on")!==-1
     && !AUDIT.some(function(a){ return /venue_last_day/.test(String(a.action||"")); }), JSON.stringify(rNc.why));
vpaNcHolds=async function(){ return false; };

/* And now the founding case, which is the only one allowed to promise the rate is held. */
SENT=[]; AUDIT=[];
TABLES={
  vp_venues:[{id:"v1",name:"The Pub",founding_id:"f1",timezone:"Australia/Brisbane"}],
  venueplay_founding:[{id:"f1",contact_email:"accounts@thepub.com.au",stripe_subscription_id:"sub_1"}],
  vp_venue_staff:[{venue_id:"v1",auth_user_id:"u1"}], vp_admin_audit: [],
};
LASTDAY="2026-09-18"; FAKE_HOUR=10;
STRIPE={ sub_1:{ cancel_at: END_TS, items:{data:[{price:{id:"price_founding_m",unit_amount:250}}]} } };
var rF=await vpaLastDaySweep(env);
/* d30: THE REAL SWEEP, with a free host and a paying host on the pub's staff (role host). The free host gets nothing; the paying host gets the goodbye. */
var UUF="70000000-0000-4000-8000-000000000001", UUP="70000000-0000-4000-8000-000000000002", HF="70000000-0000-4000-8000-0000000000a1", HP="70000000-0000-4000-8000-0000000000a2";
SENT=[]; AUDIT=[];
USERS={ u1:{email:"manager@thepub.com.au"}}; USERS[UUF]={email:"freehost@quiz.example"}; USERS[UUP]={email:"payinghost@quiz.example"};
TABLES={
  vp_venues:[{id:"v1",name:"The Pub",founding_id:"f1",timezone:"Australia/Brisbane",created_at:"2026-01-01T00:00:00Z",max_players:20}],
  venueplay_founding:[{id:"f1",contact_email:"accounts@thepub.com.au",stripe_subscription_id:"sub_1"}],
  vp_venue_staff:[{venue_id:"v1",auth_user_id:"u1",role:"manager"},{venue_id:"v1",auth_user_id:UUF,role:"host"},{venue_id:"v1",auth_user_id:UUP,role:"host"}],
  vp_host_accounts:[{id:HF,auth_user_id:UUF,status:"active",plan_on:false},{id:HP,auth_user_id:UUP,status:"active",plan_on:true}],
  plan_start:{}, vp_admin_audit: [],
};
TABLES.plan_start[HP]="2026-01-01";
LASTDAY="2026-09-18"; FAKE_HOUR=10;
STRIPE={ sub_1:{ cancel_at: END_TS, items:{data:[{price:{id:"price_standard_m",unit_amount:300}}]} } };
var rH=await vpaLastDaySweep(env);
var hostTo=SENT.reduce(function(a,m){ return a.concat(m.to); },[]);
pass("REAL last-day sweep with a free host and a paying host: the goodbye went out", rH.sent>=1 && SENT.length>=1, JSON.stringify(rH));
pass("the free host gets NO goodbye and NO wrap-up", hostTo.indexOf("freehost@quiz.example")===-1, hostTo.join(", "));
pass("the paying host still gets it, with the wrap-up in it", hostTo.indexOf("payinghost@quiz.example")!==-1, hostTo.join(", "));
pass("the pub's own people are unchanged", hostTo.indexOf("accounts@thepub.com.au")!==-1 && hostTo.indexOf("manager@thepub.com.au")!==-1, hostTo.join(", "));
TABLES.plan_start={};
SENT=[]; AUDIT=[]; TABLES.vp_admin_audit=[];
await vpaLastDaySweep(env);
pass("a host whose plan start is not on record gets nothing either (fails closed)", SENT.reduce(function(a,m){ return a.concat(m.to); },[]).indexOf("payinghost@quiz.example")===-1);
/* back to the plain founding case */
SENT=[]; AUDIT=[]; USERS={ u1:{email:"manager@thepub.com.au"}, u2:{email:"Owner@ThePub.com.au"}, u3:{email:null} };
TABLES={
  vp_venues:[{id:"v1",name:"The Pub",founding_id:"f1",timezone:"Australia/Brisbane"}],
  venueplay_founding:[{id:"f1",contact_email:"accounts@thepub.com.au",stripe_subscription_id:"sub_1"}],
  vp_venue_staff:[{venue_id:"v1",auth_user_id:"u1"}], vp_admin_audit: [],
};
STRIPE={ sub_1:{ cancel_at: END_TS, items:{data:[{price:{id:"price_founding_m",unit_amount:250}}]} } };
rF=await vpaLastDaySweep(env);
f=SENT[0]||{html:""};
pass("a founding venue gets the same plain goodbye: no rate promise and no price box",
     rF.sent===1 && f.html.indexOf("a player a month")===-1 && f.html.indexOf("held for as long as you stay")===-1 && f.html.indexOf("We&#39;re sorry to see you go")!==-1);

/* A QUIET RUN MUST SAY WHY IT WAS QUIET. The first hour this was live was spent unable
   to tell "the cron has not fired" from "it fired and decided not to send". */
var quiet = await sweepWith("2026-09-19",10,false);
pass("three days out, nothing yet", quiet.sent===0);
pass("and it says WHY it sent nothing, rather than looking like a cron that never ran",
     (quiet.why||[]).length===1 && quiet.why[0].indexOf("3 day(s) out, not due")!==-1 && quiet.why[0].indexOf("due 2026-09-17")!==-1,
     JSON.stringify(quiet.why));
pass("the reason names the dates it compared, so a timezone fault is visible",
     (quiet.why[0]||"").indexOf("today 2026-09-16")!==-1 && (quiet.why[0]||"").indexOf("last day 2026-09-19")!==-1);
var early = await sweepWith("2026-09-18",6,false);
pass("waiting for the send window says so",
     (early.why||[]).length===1 && early.why[0].indexOf("waiting for the send window")!==-1,
     JSON.stringify(early.why));
var told = await sweepWith("2026-09-18",10,true);
pass("already told says so too", (told.why||[]).join().indexOf("already told")!==-1, JSON.stringify(told.why));
/* A12-2 (audit 28 Dec 2026): the "already told" lock is per CANCELLATION (the subscription's end date), not once per venue for ever. */
async function sweepOld(row){ await sweepWith("2026-09-18",6,false); TABLES.vp_admin_audit=[row]; SENT=[]; AUDIT=[]; FAKE_HOUR=10; return vpaLastDaySweep(env); }
function oldRow(detail, at, action){ return {action:action||"venue_last_day_emailed",target:"venue:v1",detail:detail,created_at:at}; }
var march=END_TS-180*86400;
pass("told on a March cancellation, cancels again for September: told again",
     (await sweepOld(oldRow({end_ts:march}, new Date((march-2*86400)*1000).toISOString()))).sent===1 && SENT.length===2, "sent "+SENT.length);
pass("and a March refusal does not hold the September one either",
     (await sweepOld(oldRow({end_ts:march}, new Date((march-2*86400)*1000).toISOString(), "venue_last_day_NOT_emailed"))).sent===1);
pass("the new claim carries the end date it was for", AUDIT.length===1 && AUDIT[0].detail.end_ts===END_TS, JSON.stringify(AUDIT[0]&&AUDIT[0].detail));
pass("the same end date is still told only once",
     (await sweepOld(oldRow({end_ts:END_TS}, new Date((END_TS-2*86400)*1000).toISOString()))).sent===0);
pass("an old row with no end date, written days before THIS end, still counts as told",
     (await sweepOld(oldRow({}, new Date((END_TS-3*86400)*1000).toISOString()))).sent===0);
pass("an old row with no end date from March does not",
     (await sweepOld(oldRow({}, new Date((march-86400)*1000).toISOString()))).sent===1);
pass("the scheduled handler records EVERY run, not only the ones that send",
     /await vpaAudit\(env, actor, 'last_day_sweep_ran'/.test(BILL));
/* INSIDE THE WINDOW, LATE BEATS NEVER (19 Nov 2026). The window shuts at 5pm, so a venue whose due day closed
   before it was told (a cancel after 5pm, a missed run) is told in the next window, up to the day before its last
   day. It used to be "one day out, the moment has passed"; with the window that would lose it. */
pass("one day out and never told: it goes in the next window",
     (await sweepWith("2026-09-17",10,false)).sent===1);
pass("one day out at 8am: still waits for 9", (await sweepWith("2026-09-17",8,false)).sent===0);
pass("the last day itself, nothing", (await sweepWith("2026-09-16",10,false)).sent===0);
pass("two days out but 8am (the old send time), it waits for 9", (await sweepWith("2026-09-18",8,false)).sent===0);
/* IN THE WINDOW, not AT one hour. An exact hour means a single missed cron run loses the message.
   Wellshot was 47.9 hours from cancelling when this shipped at 10:13. Late is fine; never is not. */
pass("two days out at 10am, a missed 9am run still sends it",
     (await sweepWith("2026-09-18",10,false)).sent===1);
pass("two days out at 4pm, the last hour of the window, it goes",
     (await sweepWith("2026-09-18",16,false)).sent===1);
pass("the lunch gap (12 to 2) and 5pm on: nothing",
     (await sweepWith("2026-09-18",12,false)).sent===0 && (await sweepWith("2026-09-18",13,false)).sent===0
     && (await sweepWith("2026-09-18",17,false)).sent===0);
pass("two days out at 11pm, nothing any more (it used to go)",
     (await sweepWith("2026-09-18",23,false)).sent===0);
pass("and never before 9am, so nobody is woken at 4",
     (await sweepWith("2026-09-18",4,false)).sent===0);
/* A LAST DAY AFTER A WEEKEND IS TOLD ON THE FRIDAY (INBOX 722). Wed 16 Sep 2026 is the fake today. */
pass("the due day, read alone: two days before, or the Friday before when that is a weekend",
     vpaLastDayDue("2026-09-18")==="2026-09-16" && vpaLastDayDue("2026-09-20")==="2026-09-18"
     && vpaLastDayDue("2026-09-21")==="2026-09-18" && vpaLastDayDue("2026-09-22")==="2026-09-18"
     && vpaLastDayDue("2026-09-23")==="2026-09-21" && vpaLastDayDue("")==="",
     [vpaLastDayDue("2026-09-20"),vpaLastDayDue("2026-09-21"),vpaLastDayDue("2026-09-22"),vpaLastDayDue("2026-09-23")].join());
var SAVE_TODAY=TODAY;
TODAY="2026-09-18";
pass("a Monday last day: told on the Friday at 10am",
     (await sweepWith("2026-09-21",10,false)).sent===1);
/* ONE CLOCK FOR THE DAY AND THE DATE (INBOX 1077, 3 Dec 2026). The sweep decides the last day with vpaLocalDate on the
   venue's clock; the date in the email came from vpaFmtDate (Brisbane's), so the two could differ. Here the stubbed
   venue clock says the last day is Monday 21 September while END_TS on Brisbane's calendar is 11 September: the email
   must carry the venue's date. */
var monSent=SENT.filter(function(m){ return /last day/i.test(m.subject); });
pass("the email's date is the venue's last day (21 September), the same clock the sweep decided it on, not Brisbane's",
     monSent.length>=1 && monSent.every(function(m){ return m.html.indexOf("21 September 2026")!==-1 && m.html.indexOf("11 September 2026")===-1; }),
     monSent.length ? (monSent[0].html.match(/\d{1,2} [A-Z][a-z]+ 2026/g)||[]).join("|") : "no email");
var tue = await sweepWith("2026-09-22",10,false);
pass("a Tuesday last day: told on the Friday too, not left to a Sunday", tue.sent===1, JSON.stringify(tue.why));
TODAY="2026-09-19";
var sat = await sweepWith("2026-09-21",10,false);
pass("never on a Saturday, even at 10am", sat.sent===0 && (sat.why||[]).join().indexOf("waiting for the send window")!==-1, JSON.stringify(sat.why));
TODAY="2026-09-20";
pass("never on a Sunday either", (await sweepWith("2026-09-22",10,false)).sent===0);
TODAY="2026-09-17";
pass("a Monday last day is not told on the Thursday (it is due Friday)", (await sweepWith("2026-09-21",10,false)).sent===0);
TODAY=SAVE_TODAY;
/* FAIL CLOSED (INBOX 720 item 2). The "already told" look used to be vpaSelect(...).catch(() => []), and vpaSelect
   answers [] on any non-2xx, so a database blip read as "not told yet" and the venue got the email again. */
AUDIT_READ_FAILS=true;
var blip = await sweepWith("2026-09-18",10,true);
AUDIT_READ_FAILS=false;
pass("a look at the audit that fails sends nothing, even to a venue already told",
     blip.sent===0 && SENT.length===0 && AUDIT.length===0, "sent "+SENT.length);
pass("and says it held", (blip.why||[]).join().indexOf("could not read whether already told")!==-1, JSON.stringify(blip.why));
/* The real window helper, on a pinned clock: the venue's STATE clock, Dean's hours, weekdays only. */
var REAL_NOW_FN=Date.now, AT=function(iso){ Date.now=function(){ return Date.parse(iso); }; };
if(REAL_window){
  AT("2026-09-16T00:00:00Z");   // Wed 10am Brisbane, 8am Perth
  var qOpen=REAL_window({au_state:"QLD"}), waShut=!REAL_window({au_state:"WA"}), noState=REAL_window({});
  AT("2026-09-16T02:30:00Z");   // Wed 12:30pm Brisbane
  var lunch=!REAL_window({au_state:"QLD"});
  AT("2026-09-19T00:00:00Z");   // Sat 10am Brisbane
  var satShut=!REAL_window({au_state:"QLD"});
  AT("2026-09-16T02:00:00Z");   // Wed 12 noon Brisbane, 10am Perth
  var waOpen=REAL_window({au_state:"WA"});
  Date.now=REAL_NOW_FN;
  pass("the real window: Wed 10am QLD open, a state unknown is Brisbane's clock", qOpen && noState);
  pass("the real window: each venue's own state clock (Perth at 8am shut, at 10am open)", waShut && waOpen);
  pass("the real window: the lunch gap and a Saturday are shut", lunch && satShut);
} else pass("the real window helper is in the Worker", false);
if(REAL_mrget){
  var SAVE_FETCH=globalThis.fetch;
  globalThis.fetch=async function(){ return { ok:false, status:503, json:async function(){ return []; } }; };
  var bad503=await REAL_mrget(env,"vp_admin_audit","x");
  globalThis.fetch=SAVE_FETCH;
  pass("the real look answers ok:false on a database error, which is what holds the email", bad503.ok===false);
} else pass("vpaMrGet is in the Worker", false);
/* TWO VENUES, TWO CLOCKS, AND THE TWO CASES HAVE TO BE SEPARATED.

   A single mixed case cannot tell you which clock is wrong. If Perth differs in BOTH the
   hour and the date, then hardcoding either one still excludes it and the check stays
   green while the code is broken. That happened: replacing the venue's timezone with a
   literal "Australia/Brisbane" in the date lookup passed 51 checks, because the Perth
   venue was being excluded by its hour anyway.

   So: one case where only the DATE differs, one where only the HOUR does. */
function twoVenues(){
  SENT=[]; AUDIT=[];
  TABLES={
    vp_venues:[{id:"v1",name:"The Pub",founding_id:"f1",timezone:"Australia/Brisbane"},
               {id:"v2",name:"The Sandgroper",founding_id:"f1",timezone:"Australia/Perth"}],
    venueplay_founding:[{id:"f1",contact_email:"accounts@thepub.com.au",stripe_subscription_id:"sub_1"}],
    vp_venue_staff:[{venue_id:"v1",auth_user_id:"u1"},{venue_id:"v2",auth_user_id:"u1"}],
    vp_admin_audit: [],
  };
  STRIPE={ sub_1:{ cancel_at: END_TS, items:{data:[{price:{id:"price_standard_m",unit_amount:300}}]} } };
}
/* Same hour in both, different DATE: Brisbane has two days to go, Perth three. */
LASTDAY="2026-09-18"; FAKE_HOUR=10; PERTH_HOUR=10; TODAY="2026-09-16"; TODAY_PERTH="2026-09-15";
twoVenues();
var rDate=await vpaLastDaySweep(env);
pass("the DAY is counted on each venue's own calendar, not one national one",
     rDate.sent===1 && AUDIT.length===1 && AUDIT[0].target==="venue:v1",
     "emailed "+rDate.sent+" venue(s): "+(AUDIT.map(function(a){return a.target;}).join(", ")||"none"));
/* Same date in both, different HOUR: Perth is still at 6am. */
TODAY_PERTH="2026-09-16"; PERTH_HOUR=6;
twoVenues();
var rHour=await vpaLastDaySweep(env);
pass("the send window is counted on each venue's own clock, not one national one",
     rHour.sent===1 && AUDIT.length===1 && AUDIT[0].target==="venue:v1",
     "emailed "+rHour.sent+" venue(s): "+(AUDIT.map(function(a){return a.target;}).join(", ")||"none"));
TODAY_PERTH="2026-09-15";

var r4=await sweepWith("2026-09-18",10,true);
pass("a venue already warned is never warned twice", r4.sent===0 && SENT.length===0,
     "this is what stops the hourly cron sending it every hour of that morning");

/* WHEN RESEND REFUSES. The audit row used to say "emailed" regardless, because the return
   value of vpaSendEmail was thrown away at both call sites. A record that cannot be wrong
   is not a record. */
var REALSEND = vpaSendEmail;
vpaSendEmail = async function(env,to,subject,html){ SENT.push({to:to,subject:subject,html:html}); return false; };
var refused = await sweepWith("2026-09-18",10,false);
pass("a venue Resend refused is NOT counted as sent", refused.sent===0, "sent="+refused.sent);
pass("it is filed under its own action so it can be found",
     AUDIT.length===1 && AUDIT[0].action==="venue_last_day_NOT_emailed", AUDIT.length?AUDIT[0].action:"nothing");
pass("the refused addresses are named", (AUDIT[0].detail.refused||[]).length===2,
     JSON.stringify(AUDIT[0].detail.refused));
pass("and the sweep says so in its reasons",
     (refused.why||[]).join().indexOf("Resend refused")!==-1, JSON.stringify(refused.why));
/* and it must not then retry that venue every hour for the rest of the day */
TABLES.vp_admin_audit=[{action:"venue_last_day_NOT_emailed",target:"venue:v1"}];
SENT=[]; AUDIT=[];
var again = await vpaLastDaySweep(env);
pass("a refused venue is not retried every hour", again.sent===0 && SENT.length===0);
vpaSendEmail = REALSEND;

/* THE LOCK IS CLAIMED BEFORE THE SEND (review 1 of INBOX 720, 19 Nov 2026). It used to be written after the send
   with its error swallowed, so a write that failed meant the same email every hour in the window. */
INSERT_FAILS=1;
var noLock = await sweepWith("2026-09-18",10,false);
INSERT_FAILS=0;
pass("the sweep: a lock that cannot be written sends nothing", noLock.sent===0 && SENT.length===0, "sent "+SENT.length);
pass("and says it held", (noLock.why||[]).join().indexOf("the lock could not be written")!==-1, JSON.stringify(noLock.why));
var lockFirst=true, SEND2=vpaSendEmail;
vpaSendEmail = async function(env,to,subject,html){ if(!AUDIT.some(function(a){ return a.target==="venue:v1" && /^venue_last_day_/.test(a.action); })) lockFirst=false; return SEND2(env,to,subject,html); };
var withLock = await sweepWith("2026-09-18",10,false);
vpaSendEmail = SEND2;
pass("the sweep: every last-day email goes only after its lock row is in", withLock.sent===1 && lockFirst && SENT.length===2);
pass("ONE row: the claim, then updated with what Resend accepted", AUDIT.length===1 && AUDIT[0].action==="venue_last_day_emailed"
     && (AUDIT[0].detail.accepted||[]).length===2 && AUDIT[0].detail.day==="Friday", JSON.stringify(AUDIT));
/* The cancel's own goodbye (inside two days) claims the same lock first. A claim that fails sends the plain
   confirmation instead, and the sweep tells them in a later window. */
function cancelNear(extra){
  SENT=[]; AUDIT=[];
  TABLES={ venueplay_founding:[{id:"f1",contact_email:"accounts@thepub.com.au",contact_name:"Dean Tindale"}],
           vp_venue_staff:[{venue_id:"v1",auth_user_id:"u1"}], vp_admin_audit:[] };
  return vpaFireCancelConfirm(env, Object.assign({venueId:"v1", name:"The Pub", ends:"18 September 2026",
    account:{id:"f1",contact_email:"accounts@thepub.com.au",contact_name:"Dean Tindale"},
    endTs:END_TS, timezone:"Australia/Brisbane", createdAt:new Date(END_TS*1000 - 305*86400000).toISOString(),
    players:20, rateCents:250, rate:"$2.50", founding:true, contactName:"Dean Tindale"}, extra||{}));
}
LASTDAY="2026-09-17"; TODAY="2026-09-16";
var lockFirst2=true;
vpaSendEmail = async function(env,to,subject,html){ if(/last day on venueplay/.test(subject) && !AUDIT.some(function(a){ return a.action==="venue_last_day_emailed"; })) lockFirst2=false; return SEND2(env,to,subject,html); };
await cancelNear();
vpaSendEmail = SEND2;
pass("the cancel's goodbye: its lock is claimed before it goes, and updated after",
     lockFirst2 && SENT.length===2 && SENT.every(function(m){ return /last day on venueplay/.test(m.subject); })
     && AUDIT.filter(function(a){ return a.action==="venue_last_day_emailed"; }).length===1 && (AUDIT.filter(function(a){ return a.action==="venue_last_day_emailed"; })[0].detail.accepted||[]).length===2,
     JSON.stringify(AUDIT.map(function(a){ return [a.action,a.detail&&a.detail.accepted]; })));
pass("the cancel's claim carries the end date too, so the sweep reads it as told for THIS cancellation only",
     AUDIT.length===1 && AUDIT[0].detail.end_ts===END_TS, JSON.stringify(AUDIT[0]&&AUDIT[0].detail));
INSERT_FAILS=1;
await cancelNear();
INSERT_FAILS=0;
pass("the cancel's goodbye: a lock that cannot be written sends the plain confirmation instead, never an unlocked goodbye",
     SENT.length===2 && SENT.every(function(m){ return /cancellation is confirmed/.test(m.subject); }), SENT.map(function(m){ return m.subject; }).join(" | "));
/* NO WINDOW LEFT BEFORE THE LAST DAY (review 1 SHOULD 6): three days out, but the window will not open again
   before the last day (a Monday last day cancelled on a Friday evening): the goodbye goes now. */
LASTDAY="2026-09-19"; TODAY="2026-09-16";
var SAVE_NW=vpaNoWindowBeforeLastDay, NW_ARGS=null;
vpaNoWindowBeforeLastDay=function(state,tz,endTs,now){ NW_ARGS=[state,tz,endTs]; return true; };
await cancelNear({sendState:"WA"});
pass("three days out with no window left: the goodbye goes at once, locked",
     SENT.length===2 && SENT.every(function(m){ return /last day on venueplay/.test(m.subject); })
     && AUDIT.some(function(a){ return a.action==="venue_last_day_emailed" && /no send window left/.test(a.detail.why||""); }), SENT.map(function(m){ return m.subject; }).join(" | "));
pass("and the window is asked on the venue's own state clock", NW_ARGS && NW_ARGS[0]==="WA" && NW_ARGS[1]==="Australia/Brisbane" && NW_ARGS[2]===vpaLastNightTs(END_TS), JSON.stringify(NW_ARGS));
vpaNoWindowBeforeLastDay=function(){ return false; };
await cancelNear();
pass("three days out with a window still to come: the plain confirmation, as before",
     SENT.length===2 && SENT.every(function(m){ return /cancellation is confirmed/.test(m.subject); }));
vpaNoWindowBeforeLastDay=SAVE_NW;
LASTDAY="2026-09-18"; TODAY="2026-09-16";
/* The rule read alone, on real clocks and real dates (Brisbane, no daylight saving): */
var SAVE_LD=vpaLocalDate; vpaLocalDate=REAL_date;
var monEnd=Date.UTC(2026,8,21,13,59,59)/1000, tueEnd=Date.UTC(2026,8,22,13,59,59)/1000;   // 11:59:59pm Mon 21 / Tue 22 Sep, Brisbane
var friEve=Date.UTC(2026,8,18,8,0,0), friMorn=Date.UTC(2026,8,18,0,0,0);                  // 6pm / 10am Fri 18 Sep, Brisbane
var nw1=vpaNoWindowBeforeLastDay("QLD","Australia/Brisbane",monEnd,friEve), nw2=vpaNoWindowBeforeLastDay("QLD","Australia/Brisbane",monEnd,friMorn),
    nw3=vpaNoWindowBeforeLastDay("QLD","Australia/Brisbane",tueEnd,friEve);
/* Review 2 SHOULD 1: the sweep looks at the top of each UTC hour, so the last open hour on Friday counts as no window left. */
var adlEnd=Date.UTC(2026,11,7,13,29,59)/1000;                                                     // 11:59:59pm Mon 7 Dec, Adelaide (+10:30)
var nw4=vpaNoWindowBeforeLastDay("QLD","Australia/Brisbane",monEnd,Date.UTC(2026,8,18,6,30,0)),     // 4:30pm Fri Brisbane: next tick 5pm, shut
    nw5=vpaNoWindowBeforeLastDay("QLD","Australia/Brisbane",monEnd,Date.UTC(2026,8,18,5,30,0)),     // 3:30pm Fri: the 4pm tick is still open
    nw6=vpaNoWindowBeforeLastDay("SA","Australia/Adelaide",adlEnd,Date.UTC(2026,11,4,6,5,0)),       // 4:35pm Fri Adelaide: its next tick is 5:30pm
    nw7=vpaNoWindowBeforeLastDay("SA","Australia/Adelaide",adlEnd,Date.UTC(2026,11,4,5,25,0));      // 3:55pm Fri Adelaide: the 4:30pm tick is open
vpaLocalDate=SAVE_LD;
pass("no window left: a Monday last day at 6pm Friday yes; at 10am Friday no; a Tuesday last day at 6pm Friday no (Monday's window)",
     nw1===true && nw2===false && nw3===false, [nw1,nw2,nw3].join());
pass("the last open hour counts from the sweep's next tick: 4:30pm Friday Brisbane yes, 3:30pm no; Adelaide 4:35pm yes, 3:55pm no",
     nw4===true && nw5===false && nw6===true && nw7===false, [nw4,nw5,nw6,nw7].join());
/* Review 2 SHOULD 2: the cancel reads the venue row the owner session selects; it must carry au_state, the sweep's clock. */
var ownerSel=(BILL.match(/'&select=id,name,founding_id,group_id,max_players,pending_players,status,slug,cancel_at_period_end,suspended_reason,timezone,created_at,postcode[^']*'/g)||[]);
pass("both owner-session venue reads carry au_state, so the cancel and the sweep use the same state clock",
     ownerSel.length===2 && ownerSel.every(function(x){ return /,au_state,/.test(x); }), ownerSel.join(" | "));

/* --- THE LAST-DAY EMAIL ON THE REAL CLOCK (review of INBOX 1077, 3 Dec 2026) ---------------------------------------
   Every sweep check above stubs vpaLocalDate, so the zone it is handed was never looked at: the email's date put back on
   Brisbane's clock (vpaLocalDateWords(nightTs, null)) passed all of them. Here the sweep runs with the REAL vpaLocalDate
   and vpaLocalWeekday, a pinned Date.now and a real subscription end, so the venue's zone and its last NIGHT
   (vpaLastNightTs) decide the words.
     Sydney in summer, an /add-card end at 11:59:59pm Brisbane Thursday 24 December (12:59:59am Friday in Sydney): the
       last night is Thursday 24 December, never Friday 25 (it is switched off at 3am that Friday).
     Perth, a checkout end at 4:00am Thursday 24 December Perth (6:00am Brisbane, off at Perth's 4am sweep): the last night is Wednesday 23
       December where the pub is; on Brisbane's clock that same night is already the 24th. */
async function realClockSweep(tz, endTs, nowIso){
  SENT=[]; AUDIT=[];
  TABLES={
    vp_venues:[{id:"v9",name:"The Corner",founding_id:"f9",timezone:tz,created_at:"2026-01-05T00:00:00Z",max_players:20}],
    venueplay_founding:[{id:"f9",contact_email:"accounts@thecorner.com.au",stripe_subscription_id:"sub_9"}],
    vp_venue_staff:[], vp_admin_audit:[],
  };
  STRIPE={ sub_9:{ cancel_at: endTs, items:{data:[{price:{id:"price_standard_m",unit_amount:300}}]} } };
  var sLD=vpaLocalDate, sWD=vpaLocalWeekday;
  vpaLocalDate=REAL_date; vpaLocalWeekday=REAL_weekday; AT(nowIso);
  try { return await vpaLastDaySweep(env); }
  finally { vpaLocalDate=sLD; vpaLocalWeekday=sWD; Date.now=REAL_NOW_FN; }
}
var SV_H=FAKE_HOUR, SV_PH=PERTH_HOUR, SV_T=TODAY, SV_TP=TODAY_PERTH;
FAKE_HOUR=10; TODAY="2026-12-22";                              // the window stub: Tuesday 22 December, 10am
var sydR=await realClockSweep("Australia/Sydney", Date.UTC(2026,11,24,13,59,59)/1000, "2026-12-21T23:00:00Z");   // now 10am Tue 22 Dec Sydney
var sydM=SENT[0]||{subject:"",html:""};
pass("REAL clock, Sydney in summer, an end at 11:59:59pm Brisbane Thu 24 Dec: told on the Tuesday, \"Thursday is your last day\", dated 24 December, never Friday the 25th",
     sydR.sent===1 && sydM.subject==="Thursday is your last day on venueplay" && sydM.html.indexOf("24 December 2026")!==-1 && sydM.html.indexOf("25 December 2026")===-1,
     sydM.subject+" | "+(sydM.html.match(/\d{1,2} [A-Z][a-z]+ 2026/g)||[]).join("|")+" | "+JSON.stringify(sydR.why));
PERTH_HOUR=10; TODAY_PERTH="2026-12-21";                       // the window stub: Monday 21 December, 10am Perth
var perR=await realClockSweep("Australia/Perth", Date.UTC(2026,11,23,20,0,0)/1000, "2026-12-21T02:00:00Z");      // now 10am Mon 21 Dec Perth
var perM=SENT[0]||{subject:"",html:""};
pass("REAL clock, Perth, an end at 4:00am Thu 24 Dec Perth: \"Wednesday is your last day\", dated 23 December (Perth's night), not Brisbane's 24 December",
     perR.sent===1 && perM.subject==="Wednesday is your last day on venueplay" && perM.html.indexOf("23 December 2026")!==-1 && perM.html.indexOf("24 December 2026")===-1,
     perM.subject+" | "+(perM.html.match(/\d{1,2} [A-Z][a-z]+ 2026/g)||[]).join("|")+" | "+JSON.stringify(perR.why));
/* The cancel button's email on the REAL clock: vpaFireCancelConfirm names the weekday, counts the days left and asks
   whether a send window is left, all from the last NIGHT (vpaLastNightTs). Sydney in summer, ends 11:59:59pm Brisbane. */
async function realClockCancel(endTs, nowIso, ends){
  var sLD=vpaLocalDate, sWD=vpaLocalWeekday;
  vpaLocalDate=REAL_date; vpaLocalWeekday=REAL_weekday; AT(nowIso);
  try { await cancelNear({ endTs:endTs, timezone:"Australia/Sydney", sendState:"NSW", ends:ends }); }
  finally { vpaLocalDate=sLD; vpaLocalWeekday=sWD; Date.now=REAL_NOW_FN; }
  return SENT[0]||{subject:"",html:""};
}
var cc1=await realClockCancel(Date.UTC(2026,11,24,13,59,59)/1000, "2026-12-21T23:00:00Z", "24 December 2026");   // cancelled 10am Tue 22 Dec Sydney
pass("REAL clock, cancel on Tue 22 Dec, Sydney ending 11:59:59pm Brisbane Thu 24 Dec: two days left, so the goodbye goes, \"Thursday is your last day\" (never Friday)",
     cc1.subject==="Thursday is your last day on venueplay", cc1.subject);
var cc2=await realClockCancel(Date.UTC(2026,11,28,13,59,59)/1000, "2026-12-25T07:00:00Z", "28 December 2026");   // cancelled 6pm Fri 25 Dec Sydney
pass("REAL clock, cancel at 6pm Fri 25 Dec, Sydney's last night Monday 28 Dec: no send window left before it (Monday 9am IS the last day), so the goodbye goes at once",
     cc2.subject==="Monday is your last day on venueplay", cc2.subject);
/* THE DAY IN THE ACCESS LINE IS THE DAY IN THE SUBJECT (INBOX 1113): the words changed, the named day did not. */
function accessDay(h){ var m=/Your account stays on until midnight on <b>([A-Z][a-z]+day),? (\d{1,2} [A-Z][a-z]+ 2026)<\/b>/.exec(h||""); return m ? m[1]+" "+m[2] : null; }
function undoDay(h){ var m=/(?:<b>Changed your mind\?<\/b> You can undo this|on your billing page) any time on ([A-Z][a-z]+day),? (\d{1,2} [A-Z][a-z]+ 2026)/.exec(h||""); return m ? m[1]+" "+m[2] : null; }
function subjDay(s){ var m=/^([A-Z][a-z]+day) is your last day on venueplay$/.exec(s||""); return m ? m[1] : null; }
pass("MIDNIGHT, Sydney summer (end 11:59:59pm Brisbane Thu 24 Dec): the access and undo lines name \"Thursday 24 December 2026\", the subject's Thursday",
     accessDay(sydM.html)==="Thursday 24 December 2026" && undoDay(sydM.html)==="Thursday 24 December 2026" && subjDay(sydM.subject)==="Thursday", accessDay(sydM.html)+" | "+undoDay(sydM.html)+" | "+sydM.subject);
pass("MIDNIGHT, Perth (end 4:00am Thu 24 Dec Perth): the access and undo lines name \"Wednesday 23 December 2026\", the subject's Wednesday",
     accessDay(perM.html)==="Wednesday 23 December 2026" && undoDay(perM.html)==="Wednesday 23 December 2026" && subjDay(perM.subject)==="Wednesday", accessDay(perM.html)+" | "+undoDay(perM.html)+" | "+perM.subject);
pass("MIDNIGHT, cancel two days out, Sydney: the goodbye's access line names the subject's day (Thursday 24 December 2026)",
     accessDay(cc1.html)==="Thursday 24 December 2026" && subjDay(cc1.subject)==="Thursday", accessDay(cc1.html)+" | "+cc1.subject);
pass("MIDNIGHT, cancel at 6pm Fri 25 Dec, Sydney: the goodbye's access line names the subject's day (Monday 28 December 2026)",
     accessDay(cc2.html)==="Monday 28 December 2026" && subjDay(cc2.subject)==="Monday", accessDay(cc2.html)+" | "+cc2.subject);
FAKE_HOUR=10; TODAY="2026-12-22";
var adlR=await realClockSweep("Australia/Adelaide", Date.UTC(2026,11,24,13,59,59)/1000, "2026-12-21T23:30:00Z");   // now 10am Tue 22 Dec Adelaide
var adlM=SENT[0]||{subject:"",html:""};
pass("MIDNIGHT, Adelaide summer (end 11:59:59pm Brisbane Thu 24 Dec = 12:29:59am Fri Adelaide): \"Thursday is your last day\", access and undo lines name Thursday 24 December 2026",
     adlR.sent===1 && subjDay(adlM.subject)==="Thursday" && accessDay(adlM.html)==="Thursday 24 December 2026" && undoDay(adlM.html)==="Thursday 24 December 2026",
     adlM.subject+" | "+accessDay(adlM.html)+" | "+JSON.stringify(adlR.why));
var cc3=await realClockCancel(Date.UTC(2026,11,24,13,59,59)/1000, "2026-12-13T23:00:00Z", "24 December 2026");   // cancelled 10am Mon 14 Dec Sydney
pass("REAL clock, cancel ten days out: the plain confirmation, naming \"Thursday, 24 December 2026\"",
     /cancellation is confirmed/.test(cc3.subject) && cc3.html.indexOf("Thursday, 24 December 2026")!==-1 && !/Friday, \d{1,2} [A-Z][a-z]+ 2026/.test(cc3.html),
     cc3.subject+" | "+(cc3.html.match(/[A-Z][a-z]+day, \d{1,2} [A-Z][a-z]+ 2026/g)||[]).join("|"));
pass("MIDNIGHT, the plain confirmation (Sydney): access and undo lines name \"Thursday, 24 December 2026\", the subject's date",
     accessDay(cc3.html)==="Thursday 24 December 2026" && undoDay(cc3.html)==="Thursday 24 December 2026" && /last day 24 December 2026$/.test(cc3.subject),
     accessDay(cc3.html)+" | "+undoDay(cc3.html)+" | "+cc3.subject);
FAKE_HOUR=SV_H; PERTH_HOUR=SV_PH; TODAY=SV_T; TODAY_PERTH=SV_TP;

/* --- the last night is kept, and only for a real cancellation ------------- */
SENT=[]; AUDIT=[];
await vpaEndAfterLastNight(env,"cus_1");
var marked=PATCHED.filter(function(p){ return p.obj.suspended_reason==="ending" && !p.obj.status; });
var offNow=PATCHED.filter(function(p){ return p.obj.status==="suspended"; });
pass("a venue the owner cancelled is MARKED, not switched off, so it keeps its last night",
     marked.length===1 && marked[0].filter.indexOf("vA")!==-1, JSON.stringify(marked));
pass("it is left ACTIVE, which is the only thing that lets a game run",
     marked.length===1 && marked[0].obj.status===undefined);
pass("a chargeback is switched off immediately and gets no free night",
     offNow.length===1 && offNow[0].filter.indexOf("vB")!==-1, JSON.stringify(offNow));

/* --- the game Worker ends it, on the same clock as the sessions ----------- */
var GAME=find("venueplay-backend/worker/venueplay-game.js");
pass("the game Worker has the sweep that ends the last night",
     /async function sweepEndingVenues\(env\)/.test(GAME));
pass("it only looks at venues marked 'ending' that are still active",
     /status=eq\.active&suspended_reason=eq\.ending/.test(GAME));
pass("it uses the venue's OWN clock, the same helper the session sweep uses",
     /venueLocalHour\(sweepEndingTz\(v\)\)/.test(GAME));
pass("the window is 3 to 5am, so one missed cron cannot buy a free extra night",
     /h >= 3 && h <= 5/.test(GAME));
pass("it runs from the trigger that actually exists, in its own waitUntil",
     /ctx\.waitUntil\(sweepEndingVenues\(env\)/.test(GAME));

/* --- it is actually wired in -------------------------------------------- */
pass("the cancel endpoint calls the confirmation", /vpaFireCancelConfirm\(env, \{/.test(BILL));
pass("the confirmation is NOT sent on an undo", /if \(!undo\) \{\s*await vpaFireCancelConfirm/.test(BILL));
pass("the scheduled handler runs the day-before sweep", /await vpaLastDaySweep\(env\)/.test(BILL));
/* A12-3 (audit 28 Dec 2026): RUN, not word-searched. The REAL scheduled() handler is lifted and its archive sweep made to throw; the last-day
   sweep must still run. (The old check grepped for the try and was green while that try sat INSIDE the archive's own.) The later sweeps are not
   lifted here: each has its own try, so each just fails alone. */
var SCHED=/async scheduled\(event, env, ctx\) \{[\s\S]*?\n  \},\n\};/.exec(BILL);
var scheduled=SCHED && eval("(async function scheduled"+SCHED[0].slice("async scheduled".length).replace(/\},\n\};$/,"}")+")");
var vpgInstall=function(){}, vpgStagingProblem=function(){ return null; }, vpaClosedInstall=function(){};
var RAN=0, AUDITS=[], ARCHIVE_THROWS=true, SAVE_LDS=vpaLastDaySweep;
var vpaAudit=async function(env,actor,action,target,detail){ AUDITS.push(action); return true; };
var vpaAutoArchiveSweep=async function(){ if(ARCHIVE_THROWS) throw new Error("a page of vp_sessions failed"); return {archived:[],checked:0}; };
vpaLastDaySweep=async function(){ RAN++; return {sent:0,checked:0,why:[]}; };
pass("the scheduled handler was lifted", typeof scheduled==="function");
await scheduled({},env,{waitUntil:function(){}});
pass("the archive sweep throws: the last-day sweep still runs, once, and both are recorded",
     RAN===1 && AUDITS.indexOf("auto_archive_failed")!==-1 && AUDITS.indexOf("last_day_sweep_ran")!==-1, "ran "+RAN+" "+AUDITS.join(","));
RAN=0; AUDITS=[]; ARCHIVE_THROWS=false; await scheduled({},env,{waitUntil:function(){}});
pass("a healthy night: the last-day sweep runs once, not twice", RAN===1 && AUDITS.indexOf("auto_archive_failed")===-1, "ran "+RAN+" "+AUDITS.join(","));
RAN=0; AUDITS=[]; vpaLastDaySweep=async function(){ throw new Error("Stripe down"); }; await scheduled({},env,{waitUntil:function(){}});
pass("a last-day sweep that throws says so under its own action, not as an archive fault",
     AUDITS.indexOf("last_day_sweep_failed")!==-1 && AUDITS.indexOf("auto_archive_failed")===-1, AUDITS.join(","));
vpaLastDaySweep=SAVE_LDS;

}
var finished=false, failure=null;
main().then(function(){ finished=true; }, function(e){ finished=true; failure=e; });
drainMicrotasks();
pass("the test body actually ran to the end", finished===true,
     "a pending promise here means every check below it silently never ran");
if(failure) { print("  EXCEPTION: "+failure); bad++; }
print((bad?"  "+bad+" FAILED, ":"  ALL ")+ran+" CHECKS"+(bad?"":" PASSED"));
if(bad) throw new Error(bad+" failed");
