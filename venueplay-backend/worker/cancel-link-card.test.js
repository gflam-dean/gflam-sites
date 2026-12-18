/* THE OLD FREE-MONTH CANCEL LINK MUST NEVER SWITCH OFF A VENUE THAT HAS A CARD (INBOX 843, 26 Nov 2026).

   The link in every prospect email never expires. Before this check it looked up the prospect row and cancelled,
   without asking whether the account had since added a card: a paying venue could be switched off while Stripe kept
   charging it. These checks drive the real vpaProspectCancel lifted out of the Worker, with the database replaced by
   a fake that records every request, so the thing under test is the shipped code. The cancel link's own cancelling
   helper is a recording stub: a refused path must call it ZERO times and write ZERO rows. */
var bad=0, ran=0;
function pass(n,c,x){ if(typeof n!=="string")throw new Error("name first");
  if(typeof c!=="boolean")throw new Error("condition must be a boolean: "+n);
  ran++; print((c?"  ok   ":"  FAIL ")+n+(x?"   "+x:"")); if(!c)bad++; }
function find(rel){ var t=[rel,"../"+rel]; for(var i=0;i<t.length;i++){ try{var s=readFile(t[i]); if(s&&s.length>500) return s;}catch(e){} } throw new Error("cannot find "+rel); }
function lift(src,name){ var m=new RegExp("(?:async\\s+)?function\\s+"+name+"\\s*\\(").exec(src); if(!m)throw new Error("not in the Worker: "+name);
  var i=src.indexOf("{",m.index),d=0; for(var j=i;j<src.length;j++){ if(src[j]==="{")d++; else if(src[j]==="}"){d--; if(!d) return src.slice(m.index,j+1);} } return null; }
var GEV=(0,eval);
GEV("var VP_SUPPORT_PHONE='07 5228 3667'; var VP_SUPPORT_HOURS='Monday to Friday, 9am to 5pm (Brisbane time)'; var VP_SUPPORT_HOURS_LINE='Need a hand? Call us on '+VP_SUPPORT_PHONE+', '+VP_SUPPORT_HOURS+'.';");
var BILL=find("venueplay-backend/worker/venueplay-api-FULL.js");
// The Worker's own page shell carries the tab icons (row 823 follow-up, 18 Dec 2026): the constant is lifted from the Worker, as written.
(function(){ var a=BILL.indexOf("const VPA_TAB_ICONS = "), b=BILL.indexOf(";\n",a); GEV("var VPA_TAB_ICONS="+(a>0?BILL.slice(a+"const VPA_TAB_ICONS = ".length,b):"''")+";"); })();
["vpaProspectCancel","vpaProspectCardState","vpaProspectSignedUp","vpaHeaders","vpaSameSecret","vpaEsc","vpaCustomerSite",
 "vpaAudit","vpaInsert","vpaProspectRowFor","vpaSelect","vpaPatch","vpaProspectPatch","vpaCancelReasonList","vpaCancelReasonOf"].forEach(function(n){ if(n==="vpaProspectCardState"&&!/function vpaProspectCardState\(/.test(BILL)) return; GEV(lift(BILL,n)); });
/* before the fix there is no card check at all: the checks below then fail by name, not by a crash */
pass("the Worker has the card check helper", /function vpaProspectCardState\(/.test(BILL));
(function(){ var a=BILL.indexOf("const VPA_CANCEL_REASONS = {"), b=BILL.indexOf("\n};",a);
  GEV("var VPA_CANCEL_REASONS="+BILL.slice(a+"const VPA_CANCEL_REASONS = ".length,b+3)+";"); })();
eval("var VPA_CANCEL_REASONS_RETIRED=" + (/const VPA_CANCEL_REASONS_RETIRED = (\[[^\]]*\]);/.exec(BILL)||[,"[]"])[1] + ";");
function URL(u){ var q=(u.split("?")[1]||"").split("&"), m={}; q.forEach(function(kv){ var i=kv.indexOf("="); if(i>0) m[kv.slice(0,i)]=decodeURIComponent(kv.slice(i+1)); });
  this.searchParams={ get:function(k){ return k in m?m[k]:null; } }; }
function Response(body,init){ this.body=String(body); this.status=(init&&init.status)||200; }
/* the cancel link's own helpers: recorded, never real */
var TRIAL_CANCELS=0, TICKETS=0;
async function vpaProspectCancelToken(env,f){ return f?"goodtoken":""; }
async function vpaProspectTrialCancel(env,prow,venue,nowMs){ TRIAL_CANCELS++; return {keepMs:NaN}; }
async function vpaProspectTrialResume(){ return false; }
async function vpaTrialCancelAlert(){} async function vpaCancelScreen(){ return {}; }
async function vpaKeepTicket(){ TICKETS++; } async function vpaTransferTicket(){ TICKETS++; } function vpaTransferFields(){ return {}; }
var MAILS=[]; async function vpaSendEmail(env,to,subj,html){ MAILS.push({to:to,subj:subj,html:html}); return true; }
function vpaAlertSubject(k,t){ return 'CHECK: '+t; }
function vpaTrialCancelText(){ return "no card text"; } function vpaTrialCancelledText(n){ return "cancelled "+n; }
function vpaTrialKeepsUntil(){ return NaN; } function vpaPlainDateWords(){ return "x"; } function vpaProspectMonthEndMs(){ return 0; }

var CALLS=[];   // every request the code made: {method, url, body}
var DB={};      // table -> {status:number, rows:[...]} the fake answers with
function setDb(founding, foundingStatus, group){
  DB={ vp_prospects:{status:200,rows:[{venue_id:"v1",founding_id:"f1",cancelled_at:null,first_signin_at:null}]},
       vp_venues:{status:200,rows:[{id:"v1",name:"Test Pub",status:"active",suspended_reason:null,group_id:group||null}]},
       venueplay_founding:{status:foundingStatus||200,rows:founding?[founding]:[]},
       vp_admin_audit:{status:201,rows:[]} };
}
globalThis.fetch=async function(url,opts){
  opts=opts||{}; var m=/rest\/v1\/([a-z_]+)/.exec(url), t=m&&m[1], d=DB[t]||{status:404,rows:[]};
  CALLS.push({method:opts.method||"GET",url:url,body:opts.body||"",table:t});
  if(t==="vp_admin_audit" && (opts.method||"GET")==="GET" && DB.auditReal && /why=eq\.has_card_or_subscription/.test(url)) d={status:200,rows:DB.auditReal};
  if(t==="venueplay_founding" && DB.foundingById){ var fid=/id=eq\.([^&]+)/.exec(url); var row=fid&&DB.foundingById[decodeURIComponent(fid[1])];
    d={status:200,rows:row?[row]:[]}; }
  return { ok:d.status<400, status:d.status, json:async function(){ return d.rows; }, text:async function(){ return JSON.stringify(d.rows); } };
};
var env={SUPABASE_URL:"https://db.example",SUPABASE_SERVICE_KEY:"k",SITE_URL:"https://venueplay.com.au"};
function json(o,s){ return {obj:o,status:s||200}; }
function req(method,body){ return { method:method, url:"https://x.example/prospect/cancel?f=f1&t=goodtoken&reply=json", text:async function(){ return body||""; } }; }
function writes(){ return CALLS.filter(function(c){ return c.method!=="GET"; }); }
function auditRows(){ return CALLS.filter(function(c){ return c.table==="vp_admin_audit"&&c.method==="POST"; }).map(function(c){ return JSON.parse(c.body); }); }
async function run(method,body){ CALLS=[]; MAILS=[]; TRIAL_CANCELS=0; TICKETS=0; return await vpaProspectCancel(req(method,body),env,json); }

async function main(){
  /* 1. A PAYING venue: a stored Stripe subscription. */
  setDb({id:"f1",status:"active",stripe_subscription_id:"sub_123",bill_by_invoice:false});
  var r=await run("GET");
  pass("paying venue, link opened: refused with the plain page, nothing asked to cancel", r.obj.state==="bad" && /cannot cancel/.test(r.obj.title) && TRIAL_CANCELS===0);
  pass("paying venue, link opened: zero writes of any kind", writes().length===0);
  pass("the refusal points to Your account, Billing, in plain words", /Your account, then Billing/.test(r.obj.text) && /venueplay\.com\.au\/app\/billing\.html/.test(r.obj.text) && /nothing has been cancelled/.test(r.obj.text));
  pass("THE TEXT THE PAGE PAINTS (textContent) has no angle brackets, so no HTML tag can show", r.obj.text.indexOf("<")<0 && r.obj.text.indexOf(">")<0 && r.obj.title.indexOf("<")<0);
  pass("the wording is true for comp and card-in-the-month too: no 'paid plan' claim", !/paid plan/.test(r.obj.title+r.obj.text));
  r=await run("POST","f=f1&t=goodtoken&reason=expensive&reply=json");
  pass("paying venue, button pressed: refused, the cancel helper never called", r.obj.state==="bad" && TRIAL_CANCELS===0);
  var w=writes();
  pass("paying venue, button pressed: the only write is ONE audit row, no venue or prospect patch",
       w.length===1 && w[0].table==="vp_admin_audit" && !CALLS.some(function(c){ return c.method==="PATCH"; }));
  var a=auditRows()[0];
  pass("the audit row says the cancel was refused and why", a && a.action==="prospect_cancel_refused" && a.target==="venue:v1" && a.detail.why==="has_card_or_subscription");
  /* 2. card_on_file, comp, invoice, group each count as signed up */
  var kinds=[{id:"f1",status:"card_on_file"},{id:"f1",status:"comp"},{id:"f1",status:"x",bill_by_invoice:true}];
  for(var i=0;i<kinds.length;i++){ setDb(kinds[i]); await run("POST","f=f1&t=goodtoken&reply=json");
    pass("signed up by "+JSON.stringify(kinds[i])+": refused, no patch", TRIAL_CANCELS===0 && !CALLS.some(function(c){ return c.method==="PATCH"; })); }
  setDb({id:"f1",status:"trial",stripe_subscription_id:null},200,"g1"); await run("POST","f=f1&t=goodtoken&reply=json");
  pass("a venue in a group: refused", TRIAL_CANCELS===0 && !CALLS.some(function(c){ return c.method==="PATCH"; }));
  /* 3. NO card: unchanged behaviour */
  setDb({id:"f1",status:"trial",stripe_subscription_id:null,bill_by_invoice:false});
  r=await run("GET");
  pass("no-card prospect, link opened: still asked the question (state ask), nothing written", r.obj.state==="ask" && writes().length===0);
  r=await run("POST","f=f1&t=goodtoken&reply=json");
  pass("no-card prospect, button pressed: still cancelled (the helper ran once) and the audit row says prospect_cancelled",
       TRIAL_CANCELS===1 && r.obj.state==="done" && auditRows().some(function(x){ return x.action==="prospect_cancelled"; }) && !auditRows().some(function(x){ return x.action==="prospect_cancel_refused"; }));
  /* 4. LOOKUP ERRORS REFUSE */
  setDb({id:"f1",status:"trial"},500);
  r=await run("POST","f=f1&t=goodtoken&reply=json");
  pass("founding lookup answers 500: refused, nothing cancelled", r.obj.state==="bad" && TRIAL_CANCELS===0 && !CALLS.some(function(c){ return c.method==="PATCH"; }));
  pass("a lookup that failed says so in the audit row and in plain words", auditRows().some(function(x){ return x.detail.why==="could_not_check"; }) && /could not check/.test(r.obj.title));
  setDb(null);
  r=await run("POST","f=f1&t=goodtoken&reply=json");
  pass("no founding row at all: refused (never cancel on a doubt)", r.obj.state==="bad" && TRIAL_CANCELS===0);
  setDb({id:"f1",status:"trial"}); var saveF=globalThis.fetch; var n=0;
  globalThis.fetch=async function(url,o){ if(/venueplay_founding/.test(url)) throw new Error("network"); return saveF(url,o); };
  r=await run("POST","f=f1&t=goodtoken&reply=json");
  pass("founding lookup THROWS: refused", r.obj.state==="bad" && TRIAL_CANCELS===0);
  globalThis.fetch=saveF;
  /* 5. the keep/transfer actions are also refused for a card venue (it is not a prospect) */
  setDb({id:"f1",status:"active",stripe_subscription_id:"sub_1"});
  await run("POST","f=f1&t=goodtoken&action=keep&reply=json");
  pass("a paying venue pressing keep the basics through this link: no ticket either", TICKETS===0);
  /* 6. the HTML path (no reply=json) also refuses, with a real link in it */
  var htmlReq={method:"GET",url:"https://x.example/prospect/cancel?f=f1&t=goodtoken",text:async function(){return "";}};
  CALLS=[]; var h=await vpaProspectCancel(htmlReq,env,json);
  pass("HTML page for a paying venue names the billing page in words and shows no raw tag from the text", h && /Your account, then Billing/.test(h.body) && !/&lt;a|&amp;lt;/.test(h.body) && writes().length===0);
  /* 6b. THE ALERT TO HQ */
  setDb({id:"f1",status:"card_on_file",stripe_subscription_id:"sub_9"});
  await run("GET");
  pass("link opened by a paying venue (a mail scanner too): no email to HQ", MAILS.length===0);
  await run("POST","f=f1&t=goodtoken&reply=json");
  pass("a paying venue pressed cancel: one email to hello@, naming it, nothing sent to the venue",
       MAILS.length===1 && MAILS[0].to==="hello@venueplay.com.au" && /Test Pub/.test(MAILS[0].subj) && !/@/.test(MAILS[0].html));
  DB.vp_admin_audit.rows=[{id:1},{id:2}]; DB.auditReal=[{id:1},{id:2}]; await run("POST","f=f1&t=goodtoken&reply=json");
  pass("a second press the same day: no second email (once per venue per day)", MAILS.length===0);
  pass("the once-a-day count asks only for refusals that were the real alert (has_card_or_subscription)", CALLS.some(function(c){ return c.method==="GET" && c.table==="vp_admin_audit" && /why=eq\.has_card_or_subscription/.test(c.url); }));
  DB.vp_admin_audit.rows=[{id:1},{id:2}]; DB.auditReal=[{id:9}]; await run("POST","f=f1&t=goodtoken&reply=json");
  pass("an earlier could_not_check row the same day does not suppress the real alert", MAILS.length===1);
  setDb({id:"f1",status:"trial"},500); await run("POST","f=f1&t=goodtoken&reply=json");
  pass("a lookup failure sends no email to HQ (nothing is known about the venue)", MAILS.length===0);
  /* 6c. THE VENUE'S OWN ACCOUNT, not only the link's */
  setDb({id:"f1",status:"trial"}); DB.vp_venues.rows[0].founding_id="f2";
  DB.foundingById={ f1:{id:"f1",status:"trial",stripe_subscription_id:null}, f2:{id:"f2",status:"card_on_file",stripe_subscription_id:"sub_2"} };
  await run("POST","f=f1&t=goodtoken&reply=json");
  pass("link's account has no card but the venue's own (moved) account does: refused", TRIAL_CANCELS===0 && !CALLS.some(function(c){ return c.method==="PATCH"; }));
  DB.foundingById.f2={id:"f2",status:"trial",stripe_subscription_id:null}; await run("POST","f=f1&t=goodtoken&reply=json");
  pass("both accounts without a card: still cancels", TRIAL_CANCELS===1);
  DB.foundingById.f2=undefined; await run("POST","f=f1&t=goodtoken&reply=json");
  pass("the venue's own account cannot be read: refused", TRIAL_CANCELS===0);
  /* 7. a bad token still refuses before any database read */
  CALLS=[]; r=await vpaProspectCancel({method:"POST",url:"https://x.example/prospect/cancel?f=f1&t=wrong&reply=json",text:async function(){return "";}},env,json);
  pass("a wrong token: refused before any lookup", CALLS.length===0 && r.obj.state==="bad");
  /* 8. the guard sits BEFORE the cancel in the shipped source (a reorder would pass the fakes but not this) */
  var src=lift(BILL,"vpaProspectCancel");
  pass("the card check comes before the first cancelling call in the source", src.indexOf("vpaProspectCardState(")>0 && src.indexOf("vpaProspectCardState(")<src.indexOf("vpaProspectTrialCancel(env"));
}
var finished=false, failure=null;
main().then(function(){ finished=true; }, function(e){ finished=true; failure=e; });
drainMicrotasks();
pass("the test body actually ran to the end", finished===true, "a pending promise here means every check silently never ran");
if(failure) { print("  EXCEPTION: "+failure); bad++; }
print((bad?"  "+bad+" FAILED, ":"  ALL ")+ran+" CHECKS"+(bad?"":" PASSED"));
if(bad) throw new Error(bad+" failed");
