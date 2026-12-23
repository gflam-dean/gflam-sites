/* A RIG, not a test. Built by the audit of 20 Sep 2026 and kept. load() it from a test, from the
   repo root. It runs the REAL billing Worker (export stripped, nothing else) against a small fake
   PostgREST, a fake Stripe, a fake Resend that records what was sent, and the REAL email
   templates read off disk, so a test sees the email a customer would get.
   FAIL['table:METHOD'] = n makes the next n such requests answer 503, which is how a resumed
   provision is exercised. */
var console = { log: function () {}, warn: function () {}, error: function () {} };
/* jsc has neither of these and the Worker uses both to put a deadline on a slow lookup. Without
   them every such lookup throws and is swallowed, which reads as "found nothing". */
if (typeof AbortController === 'undefined') { AbortController = function () { this.signal = {}; }; AbortController.prototype.abort = function () {}; }
if (typeof setTimeout === 'undefined') { setTimeout = function () { return 0; }; }
if (typeof clearTimeout === 'undefined') { clearTimeout = function () {}; }   // jsc has setTimeout and NOT clearTimeout
var TPL = {};
['welcome.html', 'welcome-group.html', 'welcome-hq.html', 'venue-onboarding.html', 'welcome-prospect.html', 'prospect-reminder.html', 'welcome-self.html'].forEach(function (n) {
  try { TPL[n] = readFile('venueplay/emails/' + n); } catch (e) {}
});
// Minimal PostgREST-like fake: eq/neq filters, or=(), order ignored, offset then limit, max-rows 1000.
/* Migration 235's columns for its four tables, read from the migration itself (see SELECT IS HONOURED below). */
var RIG_235=(function(){var out={};try{var sql=readFile('venueplay-backend/supabase/venueplay-235-host-plan.sql'),re=/create table if not exists public\.(vp_host_(?:accounts|venues|bills|events)) \(([\s\S]*?)\n  \);/g,m;
  while((m=re.exec(sql))){out[m[1]]=m[2].split('\n').map(function(l){var w=/^\s*([a-z_]+)\s+[a-z]/.exec(l);return w?w[1]:null;}).filter(function(c){return c&&['primary','unique','constraint','check','foreign'].indexOf(c)===-1;});}}catch(e){}
  /* MIGRATION 263 (the host's card, 11 Dec 2026): its added columns, read from the file the same way, unless a suite models
     the database before 263 with MIG263 = false (set before this rig is loaded). */
  if(!(typeof MIG263!=='undefined'&&MIG263===false)){try{var s263=readFile('venueplay-backend/supabase/venueplay-263-host-card-billing.sql'),r2=/^\s*alter table public\.(vp_host_(?:accounts|bills)) add column if not exists ([a-z_0-9]+) /mg,m2;
    while((m2=r2.exec(s263))){if(out[m2[1]]&&out[m2[1]].indexOf(m2[2])===-1)out[m2[1]].push(m2[2]);}}catch(e){}}
  return out;})();
var DB={}, sent=[], stripeCalls=[], FAIL={};  // FAIL[table+':'+method] = n times to fail
function tbl(n){return DB[n]||(DB[n]=[]);}
var uid=0; function newId(){uid++;return '00000000-0000-0000-0000-'+('000000000000'+uid).slice(-12);}
function parseQ(qs){var o={};(qs||'').split('&').filter(Boolean).forEach(function(kv){var i=kv.indexOf('=');o[decodeURIComponent(kv.slice(0,i))]=decodeURIComponent(kv.slice(i+1));});return o;}
/* POSTGREST LOGIC, NESTED (21 Oct 2026, for HQ's audit search): and=(a,or(b,c),and(d,e)), with
   col.like.x*, col.not.like.x*, col.in.("a","b"), col.is.null, col.not.is.null, eq/neq/gte/lte/gt/lt.
   Quoted values may hold commas and brackets. like follows SQL LIKE: * or % any run, _ one char. */
function logicSplit(s){ var out=[],d=0,q=false,cur=''; for(var i=0;i<s.length;i++){ var c=s[i];
    if(q){ cur+=c; if(c==='\\'){ cur+=s[++i]; continue; } if(c==='"') q=false; continue; }
    if(c==='"'){ q=true; cur+=c; continue; } if(c==='(') d++; if(c===')') d--;
    if(c===','&&d===0){ out.push(cur); cur=''; continue; } cur+=c; } if(cur) out.push(cur); return out; }
function logicUnq(v){ v=String(v); return /^".*"$/.test(v) ? v.slice(1,-1).replace(/\\(.)/g,'$1') : v; }
function likeRx(p,ci){ var rx=''; for(var i=0;i<p.length;i++){ var c=p[i]; rx += (c==='*'||c==='%')?'.*':(c==='_'?'.':c.replace(/[.+?^${}()|[\]\\]/g,'\\$&')); } return new RegExp('^'+rx+'$',ci?'i':''); }
function logicCmp(have,op,val){
  if(op==='is') return val==='null' ? have==null : String(have)===val;
  if(op==='in'){ var list=logicSplit(val.replace(/^\(|\)$/g,'')).map(logicUnq); return have!=null && list.indexOf(String(have))!==-1; }
  if(op==='like'||op==='ilike') return have!=null && likeRx(logicUnq(val),op==='ilike').test(String(have));
  var v=logicUnq(val);
  if(op==='eq') return have!=null && String(have)===v;
  if(op==='neq') return have==null || String(have)!==v;
  if(have==null) return false;
  var a=Date.parse(have), b=Date.parse(v), cmp=(isFinite(a)&&isFinite(b)&&/\d{4}-\d\d-\d\d/.test(String(have))&&/\d{4}-\d\d-\d\d/.test(v))?(a-b):(String(have)<v?-1:String(have)>v?1:0);
  if(op==='gte') return cmp>=0; if(op==='lte') return cmp<=0; if(op==='gt') return cmp>0; if(op==='lt') return cmp<0;
  throw new Error('the fake database cannot answer the operator '+op);
}
function logicEval(row,node){
  node=String(node).trim(); var neg=false;
  if(/^not\.(and|or)\(/.test(node)){ neg=true; node=node.slice(4); }
  var g=/^(and|or)\((.*)\)$/.exec(node);
  if(g){ var parts=logicSplit(g[2]); var r=g[1]==='and' ? parts.every(function(p){return logicEval(row,p);}) : parts.some(function(p){return logicEval(row,p);}); return neg?!r:r; }
  /* col->>key inside the logic too (15 Dec 2026, the audit search's detail->>venue_id): a jsonb field read as text. */
  var m=/^([a-z_]+)(?:->>([a-z_]+))?\.(not\.)?(eq|neq|gte|lte|gt|lt|like|ilike|in|is)\.([\s\S]*)$/.exec(node);
  if(!m) throw new Error('the fake database cannot answer '+node);
  var have=row[m[1]];
  if(m[2]){ have=(have && typeof have==='object' && have[m[2]]!=null) ? (typeof have[m[2]]==='object' ? JSON.stringify(have[m[2]]) : String(have[m[2]])) : null; }
  var r2=logicCmp(have,m[4],m[5]); return m[3]?!r2:r2;
}
function match(row,q){
  for(var k in q){ if(['select','order','limit','offset','on_conflict'].indexOf(k)!==-1) continue;
    var v=q[k];
    if(k==='and'||k==='or'){ if(!logicEval(row,k+v)) return false; continue; }
    if(k==='or'){ var parts=v.replace(/^\(|\)$/g,'').split(','); var any=false;
      parts.forEach(function(p){
        /* or=(col.gte.x,...) as /admin/quiet-venues asks it (19 Oct 2026): compared through the same rules as a plain filter. */
        var g=/^([a-z_]+)\.(gte|lte|gt|lt)\.(.*)$/.exec(p); if(g){ var one={}; one[g[1]]=g[2]+'.'+g[3]; if(match(row,one)) any=true; return; }
        var m=/^([a-z_]+)\.(eq|ilike)\.(.*)$/.exec(p); if(!m) return; var have=String(row[m[1]]==null?'':row[m[1]]);
        if(m[2]==='eq' ? have===m[3] : new RegExp('^'+m[3].replace(/[.+?^${}()|[\]\\]/g,'\\$&').replace(/_/g,'.')+'$','i').test(have)) any=true;}); if(!any) return false; continue;}
    if(k==='and'){ var conds=v.replace(/^\(|\)$/g,'').split(','); var all=true;   // and=(col.op.val,...), as PostgREST
      conds.forEach(function(c){ var mm=/^([a-z_]+)\.(eq|gte|lte|gt|lt)\.(.*)$/.exec(c); if(!mm) throw new Error('the fake database cannot answer and='+v);
        var one={}; one[mm[1]]=mm[2]+'.'+mm[3]; if(!match(row,one)) all=false; }); if(!all) return false; continue; }
    /* col->>key (12 Dec 2026, the coaster push sweep's detail->>lead=eq.true): a jsonb field read as text, eq / neq / is only. */
    var jp=/^([a-z_]+)->>([a-z_]+)$/.exec(k);
    if(jp){ var jv=row[jp[1]]==null||typeof row[jp[1]]!=='object'?null:row[jp[1]][jp[2]]; var js=jv==null?null:String(jv); var jm=/^(eq|neq|is)\.(.*)$/.exec(v);
      if(!jm) throw new Error('the fake database cannot answer '+k+'='+v);
      if(jm[1]==='eq' && js!==jm[2]) return false; if(jm[1]==='neq' && js===jm[2]) return false;
      if(jm[1]==='is' && (jm[2]==='null' ? js!=null : js!==jm[2])) return false; continue; }
    /* not.is.true, as Postgres IS NOT TRUE: false AND null pass (the demo filter, VPA_NOT_DEMO, migration 172). */
    if(v==='not.is.true'){ if(row[k]===true) return false; continue; }
    /* not.is.null, as Postgres IS NOT NULL (7 Nov 2026). The header always said it was answered; it threw instead, and the
       hourly sweep's paused-venue card check (paused_at=not.is.null) swallowed the throw, so no suite ever ran that loop. */
    if(v==='not.is.null'){ if(row[k]==null) return false; continue; }
    var m=/^(eq|neq|is|in|gte|lte|gt|lt|ilike|like)\.(.*)$/.exec(v); if(!m) throw new Error('the fake database cannot answer '+k+'='+v);
    /* A plain col=like.x* (28 Oct 2026). Until then it threw, and the help desk's once-only acknowledgement
       guard "passed" only because the throw was caught and read as "do not send": prove-checks found the
       guard could be deleted with every check still green. SQL LIKE, case-sensitive, through likeRx. */
    if(m[1]==='like'){ if(!(row[k]!=null && likeRx(m[2],false).test(String(row[k])))) return false; continue; }
    var have=row[k];
    if(m[1]==='in'){ var list=m[2].replace(/^\(|\)$/g,'').split(',').map(function(x){return x.replace(/^"|"$/g,'');}); if(list.indexOf(String(have))===-1) return false; continue; }
    if(m[1]==='gt'){ if(!(have!=null && String(have)>m[2])) return false; continue; }
    /* Timestamps compare as instants, not strings: the help desk sends +10:00 offsets and rows are Z. */
    if(m[1]==='gte'||m[1]==='lte'){ var a1=Date.parse(have), b1=Date.parse(m[2]); var cmp=(isFinite(a1)&&isFinite(b1))?(a1-b1):(String(have)<m[2]?-1:String(have)>m[2]?1:0);
      if(have==null || (m[1]==='gte'?cmp<0:cmp>0)) return false; continue; }
    if(m[1]==='lt'){ if(!(have!=null && String(have)<m[2])) return false; continue; }
    if(m[1]==='is'){ if(m[2]==='null' ? have!=null : String(have)!==m[2]) return false; continue; }
    if(m[1]==='ilike'){ var rx=new RegExp('^'+m[2].replace(/[.+?^${}()|[\]\\]/g,'\\$&').replace(/\*/g,'.*').replace(/_/g,'.')+'$','i'); if(!rx.test(String(have==null?'':have))) return false; continue; }
    if(m[1]==='eq' && String(row[k])!==m[2]) return false;   // case-sensitive, like Postgres text =
    if(m[1]==='neq' && String(row[k])===m[2]) return false;
  } return true;}
function resp(status,body){return {ok:status>=200&&status<300,status:status,json:function(){return Promise.resolve(body)},text:function(){return Promise.resolve(typeof body==='string'?body:JSON.stringify(body))}};}
globalThis.fetch=function(url,opts){
  url=String(url); opts=opts||{}; var method=opts.method||'GET';
  if(url.indexOf('/emails/')!==-1){var n=url.split('/emails/')[1];return Promise.resolve(resp(200,TPL[n]));}
  if(url.indexOf('api.resend.com')!==-1){sent.push(JSON.parse(opts.body));return Promise.resolve(resp(200,{id:'em'}));}
  /* THE METHOD IS RECORDED (1 Dec 2026, review-host-proof-a-1dec F2): a DELETE (a subscription cancel) and a POST with no
     params have no body, so {url, body} alone could not tell them from a read. Additive: url and body are as before. */
  if(url.indexOf('api.stripe.com')!==-1){stripeCalls.push({url:url,body:String(opts.body||''),method:String(method).toUpperCase()});return Promise.resolve(resp(200,{id:'cs_x',url:'https://stripe/checkout',client_secret:'sec'}));}
  if(url.indexOf('/auth/v1/admin/users')!==-1){
    if(method==='POST'){var b=JSON.parse(opts.body);var ex=tbl('auth').filter(function(u){return u.phone===b.phone.replace('+','')})[0];
      if(ex) return Promise.resolve(resp(422,{msg:'Phone number already registered by another user',error_code:'phone_exists'}));
      var u={id:newId(),phone:b.phone.replace('+','')};tbl('auth').push(u);return Promise.resolve(resp(200,u));}
    var one=/\/auth\/v1\/admin\/users\/([0-9a-fA-F-]{36})/.exec(url); if(one){ var hit=tbl('auth').filter(function(u){return u.id===one[1]})[0];
      /* THE ADMIN UPDATE (12 Dec 2026, host sign-up's one code then in): a PUT that names an email puts it on the login, as Auth
         does (an address another login has is refused, 422). Only a PUT naming email changes anything; every other call is as before. */
      if(method==='PUT'&&hit){var pb=JSON.parse(opts.body||'{}'); if(pb.email){ if(tbl('auth').some(function(u){return u.id!==hit.id&&String(u.email||'').toLowerCase()===String(pb.email).toLowerCase();})) return Promise.resolve(resp(422,{msg:'A user with this email address has already been registered',error_code:'email_exists'})); hit.email=pb.email; } }
      return Promise.resolve(hit?resp(200,hit):resp(404,{msg:'not found'})); }
    /* PAGED as Auth pages it (18 Dec 2026, HQ audit M15): ?per_page=&page= hands back that page, and a page past the end is EMPTY.
       Until then every page was the whole list, so a strict search (only an empty page ends it) could never finish here. */
    var pq=/[?&]page=(\d+)/.exec(url), pp=/[?&]per_page=(\d+)/.exec(url);
    if(pq&&pp){var pg=+pq[1],per=+pp[1];return Promise.resolve(resp(200,{users:tbl('auth').slice((pg-1)*per,pg*per)}));}
    return Promise.resolve(resp(200,{users:tbl('auth')}));}
  var m=/\/rest\/v1\/([a-zA-Z_\/]+)\??(.*)$/.exec(url); if(!m) return Promise.resolve(resp(404,{}));
  var t=m[1], q=parseQ(m[2]); var key=t+':'+method;
  if(FAIL[key]>0){FAIL[key]--;return Promise.resolve(resp(503,'upstream blip'));}
  if(t.indexOf('rpc/')===0) return Promise.resolve(resp(200,0));
  /* THE ONBOARDING SYNC HEARTBEAT (23 Nov 2026): fresh unless a suite sets HB_MODE = 'stale' | 'missing' | 'down'. */
  if(t==='vp_onboarding_sync'&&method==='GET'){var hbm=(typeof HB_MODE!=='undefined')?HB_MODE:'fresh'; if(hbm==='down') return Promise.resolve(resp(503,'down')); return Promise.resolve(resp(200,hbm==='missing'?[]:[{id:1,last_sync_at:new Date(Date.now()-(hbm==='stale'?27*3600000:60000)).toISOString()}]));}
  /* A COUNT BY THE DATABASE (28 Nov 2026, HQ > Insights, Jobs 457): HEAD with Prefer: count=exact answers no rows and the
     total in Content-Range, as PostgREST does. Until then a HEAD fell through to an empty 200 with no headers at all. */
  if(method==='HEAD'&&/count=exact/.test(((opts&&opts.headers)||{}).Prefer||'')){var hn=tbl(t).filter(function(r){return match(r,q)}).length;
    var hr=resp(200,''); hr.headers={get:function(h){return /^content-range$/i.test(h)?(hn?'0-0/':'*/')+hn:null;}}; return Promise.resolve(hr);}
  /* SELECT IS HONOURED for migration 235's four host plan tables (30 Nov 2026, review builds/review-host-bill-ahead-30nov.md
     M1): a read gets back ONLY the columns it named, and a column 235 does not make is a 400 (42703), as PostgREST answers.
     Until then the rig handed back the whole row, so a bill that never selected vp_host_venues.started_at still "saw" it
     and the part-month line passed every test while it could never fire on the real database. */
  if(method==='GET'&&RIG_235[t]&&q.select&&q.select!=='*'){var want=q.select.split(',').filter(Boolean);
    var nope=want.filter(function(c){return RIG_235[t].indexOf(c)===-1;});
    if(nope.length) return Promise.resolve(resp(400,{code:'42703',message:'column '+t+'.'+nope[0]+' does not exist'}));
    var prow=tbl(t).filter(function(r){return match(r,q)});
    if(q.order){ var pk=q.order.split(',').map(function(k){var p=k.split('.');return {c:p[0],d:p[1]==='desc'?-1:1};});
      prow=prow.map(function(r,i){return {r:r,i:i};}).sort(function(x,y){ for(var n=0;n<pk.length;n++){ var a=x.r[pk[n].c], b2=y.r[pk[n].c];
        if(a==null&&b2==null) continue; if(a==null) return 1; if(b2==null) return -1; if(a<b2) return -pk[n].d; if(a>b2) return pk[n].d; } return x.i-y.i; }).map(function(o){return o.r;}); }
    var poff=parseInt(q.offset||'0',10), plim=Math.min(parseInt(q.limit||'1000',10),1000);
    return Promise.resolve(resp(200,prow.slice(poff,poff+plim).map(function(r){var o={};want.forEach(function(c){o[c]=r[c]===undefined?null:r[c];});return o;})));}
  if(method==='GET'){var rows=tbl(t).filter(function(r){return match(r,q)});
    /* ORDER, the way PostgREST does it (added 19 Oct 2026 for the help desk, whose whole point is an order HQ
       sets): order=col.asc,col2.desc. Stable, nulls last. Without it an ordering test can neither pass nor fail. */
    if(q.order){ var keys=q.order.split(',').map(function(k){var p=k.split('.');return {c:p[0],d:p[1]==='desc'?-1:1};});
      rows=rows.map(function(r,i){return {r:r,i:i};}).sort(function(x,y){ for(var n=0;n<keys.length;n++){ var a=x.r[keys[n].c], b2=y.r[keys[n].c];
        if(a==null&&b2==null) continue; if(a==null) return 1; if(b2==null) return -1; if(a<b2) return -keys[n].d; if(a>b2) return keys[n].d; } return x.i-y.i; }).map(function(o){return o.r;}); }var off=parseInt(q.offset||'0',10);var lim=Math.min(parseInt(q.limit||'1000',10),1000);return Promise.resolve(resp(200,rows.slice(off,off+lim)));}
  /* vp_help_tickets.ticket_no is a database sequence live; the fake hands out the next one the same way
     (29 Oct 2026: a call logged in the rig showed "#undefined" in a venue's ticket list). */
  if(method==='POST'&&t==='vp_help_tickets'){var o0=JSON.parse(opts.body);if(o0&&!Array.isArray(o0)&&o0.ticket_no==null){o0.ticket_no=tbl(t).reduce(function(m,x){return Math.max(m,+x.ticket_no||1000)},1000)+1;opts=Object.assign({},opts,{body:JSON.stringify(o0)});}}
  /* vp_venue_screen is written as an upsert on venue_id (vpbWriteScreen, Prefer: resolution=merge-duplicates), so a
     second save changes the venue's ONE row, as PostgREST does; it used to add a second row, and a read with limit=1
     then answered from the first (6 Nov 2026, the What's on editor's Edit "lost" an event in the rig only). */
  if(method==='POST'&&t==='vp_venue_screen'){var hp=(opts.headers&&(opts.headers.Prefer||opts.headers.prefer))||'';var o3=JSON.parse(opts.body);
    if(/merge-duplicates/.test(hp)&&o3&&!Array.isArray(o3)&&o3.venue_id){var had=tbl(t).filter(function(r){return r.venue_id===o3.venue_id;})[0];
      if(had){for(var k3 in o3)had[k3]=o3[k3];return Promise.resolve(resp(201,[had]));}}}
  /* MIGRATION 175 (the prospect's one sign-in link, NOT RUN live yet): a new prospect row has signin_code_enc and signin_code_hash, null, as
     the columns' defaults give them. A suite that models the database before 175 sets MIG175 = false. */
  if(method==='POST'&&t==='vp_prospects'&&!(typeof MIG175!=='undefined'&&MIG175===false)){var p175=JSON.parse(opts.body);if(p175&&!Array.isArray(p175)&&!('signin_code_enc' in p175)){p175.signin_code_enc=null;p175.signin_code_hash=null;opts=Object.assign({},opts,{body:JSON.stringify(p175)});}}
  /* AN UPSERT ON A NAMED KEY (6 Nov 2026, Hosted by): ?on_conflict=col with Prefer resolution=merge-duplicates
     updates the row holding that key with only the columns sent, as PostgREST does. Only when on_conflict is
     named, so every older caller's POST is answered exactly as before. */
  if(method==='POST'&&q.on_conflict&&/merge-duplicates/.test(((opts&&opts.headers)||{}).Prefer||'')){var u0=JSON.parse(opts.body),kc=q.on_conflict;
    var hit0=tbl(t).filter(function(r){return String(r[kc])===String(u0[kc]);})[0];
    if(hit0){for(var k0 in u0)hit0[k0]=u0[k0];return Promise.resolve(resp(201,[hit0]));}}
  if(method==='POST'){var o=JSON.parse(opts.body);o.id=o.id||newId();o.created_at=o.created_at||new Date().toISOString();if(t==='vp_host_events'&&!o.at)o.at=new Date(Date.now()).toISOString();/* 235's at default now(), on the suite's own clock (13 Dec: the plan start is read from it) */tbl(t).push(o);return Promise.resolve(resp(201,[o]));}
  if(method==='PATCH'){var o2=JSON.parse(opts.body);tbl(t).filter(function(r){return match(r,q)}).forEach(function(r){for(var k in o2)r[k]=o2[k];});return Promise.resolve(resp(204,''));}
  if(method==='DELETE'){var gone=tbl(t).filter(function(r){return match(r,q)});DB[t]=tbl(t).filter(function(r){return gone.indexOf(r)===-1});return Promise.resolve(resp(200,gone));}
  return Promise.resolve(resp(200,[]));
};
var URLSearchParams=function(){this.p=[];}; URLSearchParams.prototype.set=function(k,v){this.p.push([k,v]);}; URLSearchParams.prototype.get=function(k){var r=this.p.filter(function(x){return x[0]===k})[0];return r?r[1]:null;}; URLSearchParams.prototype.toString=function(){return this.p.map(function(x){return encodeURIComponent(x[0])+'='+encodeURIComponent(x[1])}).join('&');};
var ENV={VP_UNSUB_SECRET:'rig-unsub-secret',RESEND_API_KEY:'k',SITE_URL:'https://www.venueplay.com.au',SUPABASE_URL:'https://db',SUPABASE_SERVICE_KEY:'s',STRIPE_SECRET_KEY:'x',STRIPE_PRICE_MONTHLY:'price_F_M',STRIPE_PRICE_ANNUAL:'price_F_A',STRIPE_PRICE_STANDARD_MONTHLY:'price_S_M',STRIPE_PRICE_STANDARD_ANNUAL:'price_S_A',FOUNDING_CODES:'QLD-OCT-2026,NSW-OCT-2026'};
function J(o,s){return {status:s||200,body:o};}
function REQ(body){return {text:function(){return Promise.resolve(JSON.stringify(body))},headers:{get:function(){return ''}}};}

/* RIG_CARD_FIRST_DAY (23 Dec 2026): a suite whose fixture bills a host card before Terms 12.4's first card bill day (the
   Worker's VPH_CARD_FIRST_DAY, 2027-02-01) sets it (a YYYY-MM-DD) before loading this rig, and the constant is that day for
   that suite only. Unset = the real constant. A constant that cannot be found throws, so this can never silently do nothing.
   The real day is held by tools/test-terms-124-card-23dec.js. */
var RIG_API_SRC = readFile('venueplay-backend/worker/venueplay-api-FULL.js');
if (typeof RIG_CARD_FIRST_DAY === 'string') {
  if (!/^\d{4}-\d\d-\d\d$/.test(RIG_CARD_FIRST_DAY)) throw new Error('rig: RIG_CARD_FIRST_DAY must be a YYYY-MM-DD day, not ' + JSON.stringify(RIG_CARD_FIRST_DAY));
  if (!/\nconst VPH_CARD_FIRST_DAY = '\d{4}-\d\d-\d\d';/.test(RIG_API_SRC)) throw new Error('rig: RIG_CARD_FIRST_DAY set but the Worker has no VPH_CARD_FIRST_DAY constant to move');
  RIG_API_SRC = RIG_API_SRC.replace(/\nconst VPH_CARD_FIRST_DAY = '\d{4}-\d\d-\d\d';/, "\nconst VPH_CARD_FIRST_DAY = '" + RIG_CARD_FIRST_DAY + "';");
}
(0, eval)(RIG_API_SRC
  .replace(/^export default/m, 'var _d =')
  .replace(/^export\s+(?=(async\s+)?(class|function|const|let|var)\b)/mg, '')
  .replace(/^export\s*\{[^}]*\}\s*;?/mg, ''));
