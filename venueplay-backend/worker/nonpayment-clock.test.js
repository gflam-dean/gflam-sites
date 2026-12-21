/* THE FAILED-CARD 90-DAY CLOCK, billing side (INBOX 843, migration 233, 26 Nov 2026).
   vpaSuspendForNonpayment stamps nonpayment_since with the switch-off; if the column is not there yet the venue is STILL switched
   off (billing safety first); vpaReactivateOnPayment clears it AFTER switching the venue on and never lets a refused clear stop that.
   Drives the real functions lifted from the Worker, database replaced by a recording fake. */
var bad=0, ran=0;
function pass(n,c,x){ if(typeof n!=="string")throw new Error("name first");
  if(typeof c!=="boolean")throw new Error("condition must be a boolean: "+n);
  ran++; print((c?"  ok   ":"  FAIL ")+n+(x?"   "+x:"")); if(!c)bad++; }
function find(rel){ var t=[rel,"../"+rel]; for(var i=0;i<t.length;i++){ try{var s=readFile(t[i]); if(s&&s.length>500) return s;}catch(e){} } throw new Error("cannot find "+rel); }
function lift(src,name){ var m=new RegExp("(?:async\\s+)?function\\s+"+name+"\\s*\\(").exec(src); if(!m)throw new Error("not in the Worker: "+name);
  var i=src.indexOf("{",m.index),d=0; for(var j=i;j<src.length;j++){ if(src[j]==="{")d++; else if(src[j]==="}"){d--; if(!d) return src.slice(m.index,j+1);} } return null; }
var GEV=(0,eval);
var BILL=find("venueplay-backend/worker/venueplay-api-FULL.js");
/* The two payment functions log through vpaLogErrText, which uses vpaLogSafe: lifted whole, between the two markers (a lift() by brace count chokes on the } in vpaLogSafe's regexes). */
GEV(BILL.slice(BILL.indexOf("function vpaLogSafe("), BILL.indexOf("function vpaLogLine500(")));
["vpaSuspendForNonpayment","vpaReactivateOnPayment","vpaClearNonpaymentClock","vpbRestartSwitchOn"].forEach(function(n){ GEV(lift(BILL,n)); });
var LOGS=[]; var console={log:function(m){ LOGS.push(String(m)); }};   // the Worker's catches log; a missing console must not be what makes a check pass or fail
async function sbUpdate(){}
var PATCHES=[], INSERTS=[], REFUSE_COLUMN=false, OTHER_ERROR=false, VENUES=[];
async function vpaVenuesForCustomer(){ return [VENUES,{id:"acct1"}]; }
async function vpaPaidInvoiceLiftsSuspension(){ return true; }
async function vpaPatch(env,table,filter,obj){ PATCHES.push({filter:filter,obj:obj});
  if(OTHER_ERROR && ("nonpayment_since" in obj)) throw new Error("vp_venues update failed: 503 upstream timeout");
  if(REFUSE_COLUMN && ("nonpayment_since" in obj)) throw new Error("vp_venues update failed: column nonpayment_since does not exist"); }
async function vpaInsert(env,table,obj){ INSERTS.push(obj); return null; }
async function main(){
  var env={};
  VENUES=[{id:"v1",status:"active",suspended_reason:null}];
  await vpaSuspendForNonpayment(env,"cus_1");
  pass("switched off for non-payment: the clock is stamped in the same write",
       PATCHES.length===1 && PATCHES[0].obj.status==="suspended" && PATCHES[0].obj.suspended_reason==="nonpayment" && !!Date.parse(PATCHES[0].obj.nonpayment_since));
  pass("closed_at is NOT written (Your account must keep saying update your card)", !("closed_at" in PATCHES[0].obj));
  PATCHES=[]; INSERTS=[]; REFUSE_COLUMN=true; VENUES=[{id:"v1",status:"active",suspended_reason:null}];
  await vpaSuspendForNonpayment(env,"cus_1");
  pass("column not there yet (233 not run): the venue is STILL switched off, without the clock",
       PATCHES.length===2 && PATCHES[1].obj.status==="suspended" && PATCHES[1].obj.suspended_reason==="nonpayment" && !("nonpayment_since" in PATCHES[1].obj));
  pass("and the audit row still says one venue was switched off", INSERTS.length===1 && INSERTS[0].detail.venues===1);
  PATCHES=[]; REFUSE_COLUMN=false; VENUES=[{id:"v1",status:"suspended",suspended_reason:"manual"}];
  await vpaSuspendForNonpayment(env,"cus_1");
  pass("a venue already off (by hand) is left alone, reason and clock", PATCHES.length===0);
  PATCHES=[]; VENUES=[{id:"v1",status:"active",suspended_reason:null}];
  await vpaSuspendForNonpayment(env,"cus_1","chargeback");
  pass("any other reason carries no failed-card clock", PATCHES.length===1 && !("nonpayment_since" in PATCHES[0].obj));
  /* back on payment */
  PATCHES=[]; INSERTS=[]; VENUES=[{id:"v1",status:"suspended",suspended_reason:"nonpayment"}];
  await vpaReactivateOnPayment(env,"cus_1",{});
  pass("a payment switches the venue on first", PATCHES[0] && PATCHES[0].obj.status==="active" && PATCHES[0].obj.suspended_reason===null);
  pass("then clears its failed-card clock", PATCHES[1] && PATCHES[1].obj.nonpayment_since===null && Object.keys(PATCHES[1].obj).length===1);
  PATCHES=[]; INSERTS=[]; REFUSE_COLUMN=true; VENUES=[{id:"v1",status:"suspended",suspended_reason:"nonpayment"}];
  await vpaReactivateOnPayment(env,"cus_1",{});
  pass("column missing: the paid-up venue is STILL switched on and the audit row written", PATCHES[0].obj.status==="active" && INSERTS.length===1);
  PATCHES=[]; REFUSE_COLUMN=false; VENUES=[{id:"v1",status:"suspended",suspended_reason:"manual"}];
  await vpaReactivateOnPayment(env,"cus_1",{});
  pass("a venue turned off by hand is not switched on by a payment", PATCHES.length===0);
  /* review fixes (26 Nov): the plain fallback ONLY for a missing column */
  PATCHES=[]; INSERTS=[]; REFUSE_COLUMN=false; OTHER_ERROR=true; VENUES=[{id:"v1",status:"active",suspended_reason:null}];
  await vpaSuspendForNonpayment(env,"cus_1");
  pass("a stamped write that fails for another reason is tried ONCE more, never written plain (no stale clock left on the row)",
       PATCHES.length===2 && PATCHES.every(function(x){ return "nonpayment_since" in x.obj; }) && INSERTS.length===0);
  pass("and that failure leaves a log line naming the venue", LOGS.some(function(l){ return /switching venue v1 off FAILED/.test(l); }));
  OTHER_ERROR=false;
  /* a refused clear never keeps a venue off, and does not throw */
  PATCHES=[]; INSERTS=[]; REFUSE_COLUMN=true; VENUES=[{id:"v1",status:"suspended",suspended_reason:"nonpayment"}];
  var threw=false; try{ await vpaReactivateOnPayment(env,"cus_1",{}); }catch(e){ threw=true; }
  pass("payment with the clear refused: the venue is switched on, the audit row is written, and nothing throws", !threw && PATCHES[0].obj.status==="active" && INSERTS.length===1);
  /* every other way a venue is switched back on clears the clock */
  REFUSE_COLUMN=false; PATCHES=[];
  await vpbRestartSwitchOn(env,"f1","v1","existing",null,null);
  pass("the self-serve restart switches the venue on, then clears its failed-card clock",
       PATCHES[0].obj.status==="active" && PATCHES[1] && PATCHES[1].obj.nonpayment_since===null);
  var hq=lift(BILL,"vpaHandleVenueStatus");
  pass("HQ's by-hand switch-on clears it too (status active), after the status write",
       /await vpaPatch\(env, 'vp_venues', 'id=eq\.' \+ encodeURIComponent\(venueId\), statusPatch\);\s*if \(status === 'active'\) await vpaClearNonpaymentClock\(env, venueId\);/.test(hq));
  var rv=BILL.slice(BILL.indexOf("const reviving = !!twin"));
  pass("a revived twin venue clears it as well", /revived: no failed-card clock left/.test(rv));
}
var finished=false, failure=null;
main().then(function(){ finished=true; }, function(e){ finished=true; failure=e; });
drainMicrotasks();
pass("the test body actually ran to the end", finished===true, "a pending promise here means every check silently never ran");
if(failure) { print("  EXCEPTION: "+failure); bad++; }
print((bad?"  "+bad+" FAILED, ":"  ALL ")+ran+" CHECKS"+(bad?"":" PASSED"));
if(bad) throw new Error(bad+" failed");
