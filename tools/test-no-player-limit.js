/* NO PLAYER LIMIT WHILE IT IS FREE (Dean, 11 Dec 2026: "give Hotel Cecil free until February, no player limit. Also any
   of these ones that I'm discounting by the month should be on no player limit too").
   A venue nothing can be charged for (comp, no card yet, inside its Stripe trial, or 100% off right now) is never asked
   "you are over your plan, $2 each" and is never billed for extras; the consoles are told so (no_player_limit, plan_cap
   null) and paint no "charged to your card" banner. A part discount, an ended discount, a group and a failed Stripe read
   are all exactly as before. The charge itself is run in venueplay-backend/worker/overage-charge.test.js.
   Runs the REAL handleCreateSession, venueCanBeCharged and venueNoPlayerLimit out of the shipped Worker on the shared
   fake PostgREST (tools/rig-game-worker.js). Run: jsc tools/test-no-player-limit.js */
load('tools/rig-game-worker.js');
var FID = '55555555-5555-4555-8555-555555555555';
ENV.STRIPE_SECRET_KEY = 'sk_test_fake';
var SUB = null, STRIPE_PATHS = [];
/* Stripe as read live on 11 Dec 2026: without expand a discount is only its id. */
stripeGet = async function (env, path) {
  STRIPE_PATHS.push(path);
  if (SUB === 'throw') throw new Error('stripe down');
  if (SUB === 'hang') return new Promise(function () {});
  var s = SUB && JSON.parse(JSON.stringify(SUB));
  if (s && Array.isArray(s.discounts) && path.indexOf('expand%5B%5D=discounts.source.coupon') === -1) s.discounts = s.discounts.map(function () { return 'di_1'; });
  return s;
};
var NOWS = Math.floor(Date.now() / 1000);
function off(pct, endS) {
  return { id: 'sub_1', status: 'active', discounts: [{ object: 'discount', start: NOWS - 86400, end: endS, source: { type: 'coupon', coupon: { id: 'UabepS5H', percent_off: pct } } }] };
}
function reset(acct, sub, venueExtra) {
  SUB = sub === undefined ? { id: 'sub_1', status: 'active', discounts: [] } : sub;
  STRIPE_PATHS = [];
  DB = { vp_sessions: [], vp_venue_settings: [], vp_games: [], vp_players: [],
         vp_venues: [Object.assign({ id: VENUE, name: 'Hotel Cecil', slug: 'hotel-cecil', au_state: 'NSW', status: 'active', join_code: 'ACDEFG',
                                     founding_id: FID, max_players: 10 }, venueExtra || {})],
         venueplay_founding: acct ? [Object.assign({ id: FID, status: 'card_on_file', stripe_customer_id: 'cus_1', stripe_subscription_id: 'sub_1', max_seats: 10 }, acct)] : [] };
}
async function open(body) { BODY = Object.assign({ venue_id: VENUE, format: 'trivia', road: 'supabase' }, body || {}); return (await handleCreateSession({}, ENV, json)).body; }
(async function () {
  /* ---- the reason, from a subscription as Stripe returns it ---- */
  show('100% off with no end is no limit', subNoPlayerLimitReason(off(100, null), Date.now()) === 'discount_100');
  show('100% off for a month still running is no limit (Deepwater, 7 Dec to 7 Jan)', subNoPlayerLimitReason(off(100, NOWS + 86400 * 20), Date.now()) === 'discount_100');
  show('100% off that ended a minute ago: the plan is back', subNoPlayerLimitReason(off(100, NOWS - 60), Date.now()) === '');
  show('50% off is still a paying venue', subNoPlayerLimitReason(off(50, null), Date.now()) === '');
  show('a trialing subscription is the free month', subNoPlayerLimitReason({ status: 'trialing', discounts: [] }, Date.now()) === 'free_month');
  show('an unexpanded discount id is not taken as 100% off', subNoPlayerLimitReason({ status: 'active', discounts: ['di_1'] }, Date.now()) === '');
  show('an older API version\'s single discount slot is read too', subNoPlayerLimitReason({ status: 'active', discount: { coupon: { percent_off: 100 } } }, Date.now()) === 'discount_100');
  show('a Stripe error or nothing at all is not no limit', subNoPlayerLimitReason({ error: { message: 'x' } }, Date.now()) === '' && subNoPlayerLimitReason(null, Date.now()) === '');

  /* ---- the ask: venueCanBeCharged decides whether the host sees "$2 each" ---- */
  reset({}, off(100, NOWS + 86400 * 20));
  show('a 100% off month is never asked about extras', await venueCanBeCharged(ENV, VENUE) === false);
  show('and the read asks Stripe for the coupon itself', STRIPE_PATHS.some(function (p) { return p.indexOf('expand%5B%5D=discounts.source.coupon') > 0; }), STRIPE_PATHS.join(' '));
  reset({}, { id: 'sub_1', status: 'trialing', discounts: [] });
  show('a card added inside the free month (Stripe trial) is never asked', await venueCanBeCharged(ENV, VENUE) === false);
  reset({});
  show('control: a paying venue is asked exactly as before', await venueCanBeCharged(ENV, VENUE) === true);
  reset({}, off(50, null));
  show('control: a 50% off venue is asked as before', await venueCanBeCharged(ENV, VENUE) === true);
  reset({}, 'throw');
  show('a Stripe read that fails asks as before (never a silent free night)', await venueCanBeCharged(ENV, VENUE) === true);
  reset({}, 'hang');
  /* The rig's clock never fires a timer; here the 1.5 s limit is let run out at once, as it would in the Worker. */
  var _st = setTimeout, timers = [];
  setTimeout = function (f, ms) { timers.push(ms); f(); return 1; };
  var hung = await venueCanBeCharged(ENV, VENUE);
  setTimeout = _st;
  show('a Stripe read that hangs asks as before, it does not hold the game', hung === true && timers[0] === 1500, JSON.stringify(timers));
  reset({ status: 'active', stripe_customer_id: null, stripe_subscription_id: null });
  show('control: no card yet is not asked (unchanged)', await venueCanBeCharged(ENV, VENUE) === false && STRIPE_PATHS.length === 0);

  /* ---- the console: /session tells it there is no number ---- */
  reset({ status: 'active', stripe_customer_id: null, stripe_subscription_id: null });
  var r = await open();
  show('Hotel Cecil (no card yet): the console is told no player limit', r.no_player_limit === true && r.plan_cap === null, JSON.stringify(r).slice(0, 160));
  show('and the session still freezes the plan\'s 10, as before (paper sheets, usage report)', DB.vp_sessions[0] && DB.vp_sessions[0].plan_cap_at_start === 10);
  show('and no Stripe call was needed', STRIPE_PATHS.length === 0);
  reset({ status: 'comp', stripe_customer_id: null, stripe_subscription_id: null });
  r = await open();
  show('a comp account: no player limit', r.no_player_limit === true && r.plan_cap === null);
  reset({}, off(100, NOWS + 86400 * 20));
  r = await open();
  show('a 100% off month: no player limit', r.no_player_limit === true && r.plan_cap === null);
  reset({}, { id: 'sub_1', status: 'trialing', discounts: [] });
  r = await open();
  show('a Stripe trial: no player limit', r.no_player_limit === true && r.plan_cap === null);
  reset({});
  r = await open();
  show('control: a paying venue gets its plan\'s 10 and no flag', r.plan_cap === 10 && !('no_player_limit' in r), JSON.stringify(r).slice(0, 160));
  reset({}, off(100, NOWS - 60));
  r = await open();
  show('control: a 100% off month that has ended gets its 10 back', r.plan_cap === 10 && !r.no_player_limit);
  reset({}, 'throw');
  r = await open();
  show('control: a failed Stripe read opens the night exactly as before', !!r.session_id && r.plan_cap === 10 && !r.no_player_limit, JSON.stringify(r).slice(0, 160));
  reset(null, undefined, { founding_id: null, group_id: '66666666-6666-4666-8666-666666666666' });
  r = await open();
  show('control: a grouped venue (invoiced by hand) is unchanged', r.plan_cap === 10 && !r.no_player_limit);

  /* ---- a console reopened mid-night gets the same answer ---- */
  reset({}, off(100, NOWS + 86400 * 20));
  await open();
  r = await open();
  show('the reused session says no player limit too', r.reused === true && r.no_player_limit === true && r.plan_cap === null, JSON.stringify(r).slice(0, 160));
  reset({});
  await open();
  r = await open();
  show('control: a paying venue\'s reused session keeps its 10', r.reused === true && r.plan_cap === 10 && !r.no_player_limit);

  /* ---- the demo is untouched ---- */
  reset({ status: 'active', stripe_customer_id: null, stripe_subscription_id: null });
  r = await open({ demo: true });
  show('control: a demo answers as before (its own limit of ten phones)', r.demo === true && !('no_player_limit' in r));

  /* ---- the two consoles read the flag ---- */
  var IDX = readFile('venueplay/app/index.html'), TRV = readFile('venueplay/app/trivia/host.html');
  show('bingo console: no_player_limit means no plan number, so no "$2 each" box', /function playerCap\(\)\{\s*if\(G\.noPlayerLimit\) return 0;/.test(IDX) && /G\.noPlayerLimit = \(r\.no_player_limit === true\);/.test(IDX));
  show('trivia console: no_player_limit means no "charged to your card" banner', /if\(r\.no_player_limit===true\) G\.planCap=0;/.test(TRV));

  /* Review 12 Dec 2026: MUST 2 (musical bingo) and SHOULD 3 (bingo after a reload). */
  var MUS = readFile('venueplay/app/musical/host.html');
  show('musical console: no_player_limit means no plan number, so no "charged to your card" banner', /function playerCap\(\)\{\s*if\(G\.noPlayerLimit\) return 0;/.test(MUS));
  show('musical console: the first /session of the night sets the flag', /G\.sessionId=r\.session_id;\s*G\.noPlayerLimit = \(r\.no_player_limit === true\);/.test(MUS));
  show('musical console: the "still ours" /session after a reload sets it too', /\.then\(function\(r\)\{\s*if\(r && r\.session_id\)\{ G\.noPlayerLimit = \(r\.no_player_limit === true\); try\{ renderJoinCounts\(\); \}catch\(e\)\{\} \}/.test(MUS));
  show('bingo console: the "already ours" /session after a reload sets the flag and repaints the banner', /noteOverageRate\(r\);   \/\/ the Worker's \$ per extra player, for the confirm screen\s*G\.noPlayerLimit = \(r\.no_player_limit === true\); try\{ renderOverBanner\(\); \}catch\(e\)\{\}/.test(IDX));

  print('\n' + (ran - bad) + ' of ' + ran + ' checks passed');
  if (bad) throw new Error(bad + ' no player limit checks failed');
})().catch(function (e) { print('CRASH ' + (e && e.stack || e)); throw e; });
