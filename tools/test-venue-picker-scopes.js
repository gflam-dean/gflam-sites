/* The venue picker on the host console, RUN: staff of the Royal see the Royal and nothing else.

   check-venue-scoping.py proved this by the string ids[v.id] being present, and the audit of
   20 Sep 2026 changed the filter to `ids[v.id] || true` (every venue on the platform) with the
   gate green. This lifts the real showVenuePick out of venueplay/app/index.html and runs it
   with a fake venue list, for a staff member and for an HQ admin viewing as a venue.

   Run from the repo root:  jsc tools/test-venue-picker-scopes.js
*/
var SRC = readFile('venueplay/app/index.html');
var bad = 0, ran = 0;
function show(n, c, extra) { ran++; print((c ? '  ok   ' : '  FAIL ') + n + (extra ? '   -> ' + extra : '')); if (!c) bad++; }
function lift(name) {
  var i = SRC.indexOf('function ' + name + '('); if (i < 0) return null;
  var depth = 0, j = SRC.indexOf('{', i), k;
  for (k = j; k < SRC.length; k++) { if (SRC[k] === '{') depth++; else if (SRC[k] === '}') { depth--; if (!depth) break; } }
  return SRC.slice(i, k + 1);
}
var fn = lift('showVenuePick');
show('showVenuePick is still in the console', !!fn);

var VENUES = [
  { id: 'vA', name: 'The Royal Hotel', slug: 'royal', founding_id: 'f1', status: 'active' },
  { id: 'vB', name: 'The Anchor Hotel', slug: 'anchor', founding_id: 'f1', status: 'active' },
  { id: 'vZ', name: 'Somebody Else Hotel', slug: 'else', founding_id: 'f2', status: 'active' },
  { id: 'vG', name: 'Group Pub', slug: 'group', founding_id: 'f3', group_id: 'g9', status: 'active' },
];
function run(ctx) {
  var out = { buttons: [], paired: [], view: '', picked: [] };
  var box = { innerHTML: '', appendChild: function (b) { out.buttons.push(b.textContent); } };
  var env = {
    go: function (v) { out.view = v; },
    $: function (id) { return id === 'venuePickList' ? box : { value: '', textContent: '', focus: function () {} }; },
    VP: { listVenues: function () { return Promise.resolve(VENUES); }, setCurrentVenue: function () { return Promise.resolve(ctx); } },
    __ctx: ctx,
    isArchivedVenue: function (v) { return v.status === 'suspended'; },
    markVenuePick: function (id) { out.picked.push(id); },
    pairToVenue: function (slug) { out.paired.push(slug); return true; },
    pairedCode: function () { return ''; },
    updateAccountLink: function () {},
    document: { createElement: function () { return { className: '', textContent: '', addEventListener: function () {} }; } },
  };
  var names = Object.keys(env);
  var f = new Function(names.join(','), fn + '; return showVenuePick;').apply(null, names.map(function (n) { return env[n]; }));
  f();
  return out;
}
function settle(fn2) { var out = fn2(); drainMicrotasks(); return out; }

print('a staff member');
var one = settle(function () { return run({ isAdmin: false, staff: [{ venue_id: 'vA' }], currentVenueId: 'vA' }); });
show('staff of one venue go straight into it', one.paired.length === 1 && one.paired[0] === 'royal' && one.buttons.length === 0, JSON.stringify(one));
var two = settle(function () { return run({ isAdmin: false, staff: [{ venue_id: 'vA' }, { venue_id: 'vB' }], currentVenueId: 'vA' }); });
show('staff of two venues are offered exactly those two', two.buttons.sort().join('|') === 'The Anchor Hotel|The Royal Hotel', JSON.stringify(two.buttons));
show('and never a venue they have no row for', two.buttons.indexOf('Somebody Else Hotel') < 0 && two.buttons.indexOf('Group Pub') < 0);
var none = settle(function () { return run({ isAdmin: false, staff: [], currentVenueId: null, venue: null }); });
show('no staff rows: no venue is offered at all', none.buttons.length === 0 && none.paired.length === 0, JSON.stringify(none));

print('an HQ admin viewing as a venue');
var adm = settle(function () { return run({ isAdmin: true, staff: [], currentVenueId: 'vA' }); });
show('sees the venues on THAT account only', adm.buttons.sort().join('|') === 'The Anchor Hotel|The Royal Hotel', JSON.stringify(adm.buttons));
show('not the whole database', adm.buttons.indexOf('Somebody Else Hotel') < 0 && adm.buttons.indexOf('Group Pub') < 0);
var admG = settle(function () { return run({ isAdmin: true, staff: [], currentVenueId: 'vG' }); });
show('viewing a lone group venue goes straight into it', admG.paired.length === 1 && admG.paired[0] === 'group', JSON.stringify(admG));

print('a login on several accounts (Dean, 22 Nov 2026: "I can only see three")');
VENUES.push({ id: 'vM1', name: 'Mini Bar One', slug: 'm1', founding_id: 'f7', status: 'active' },
            { id: 'vM2', name: 'Mini Bar Two', slug: 'm2', founding_id: 'f7', status: 'active' },
            { id: 'vD', name: 'Daddys Hotel', slug: 'd', founding_id: 'f8', status: 'active' },
            { id: 'vN', name: 'Gen Hotel', slug: 'g', founding_id: 'f9', status: 'active' },
            { id: 'vI', name: 'Indy Hotel', slug: 'i', founding_id: 'f10', status: 'active' });
var many = settle(function () { return run({ isAdmin: false, staff: ['vM1', 'vM2', 'vD', 'vN', 'vI', 'vD'].map(function (v) { return { venue_id: v }; }), currentVenueId: 'vM1' }); });
show('five venues on four accounts: all five are offered, once each', many.buttons.slice().sort().join('|') === 'Daddys Hotel|Gen Hotel|Indy Hotel|Mini Bar One|Mini Bar Two', JSON.stringify(many.buttons));
show('and still not a venue they hold no row for', many.buttons.indexOf('Somebody Else Hotel') < 0 && many.buttons.indexOf('The Royal Hotel') < 0);
VENUES.length = 4;

print('an archived venue is not a place to run a game');
VENUES[1].status = 'suspended';
var arch = settle(function () { return run({ isAdmin: false, staff: [{ venue_id: 'vA' }, { venue_id: 'vB' }], currentVenueId: 'vA' }); });
show('the closed venue drops out and the other is entered directly', arch.paired.length === 1 && arch.paired[0] === 'royal', JSON.stringify(arch));
VENUES[1].status = 'active';

print('the Account page drop-down (billing.html): other accounts are in it too');
var BILL = readFile('venueplay/app/billing.html');
function liftB(name) {
  var i = BILL.indexOf('function ' + name + '('); if (i < 0) return null;
  var depth = 0, j = BILL.indexOf('{', i), k;
  for (k = j; k < BILL.length; k++) { if (BILL[k] === '{') depth++; else if (BILL[k] === '}') { depth--; if (!depth) break; } }
  return BILL.slice(i, k + 1);
}
var mapFn = liftB('mountAcctPick'), swFn = liftB('switchAccountVenue');
show('mountAcctPick and switchAccountVenue are still on the Account page', !!mapFn && !!swFn);
(function () {
  var mounted = null, sets = [], reloads = 0, dirty = false, asked = 0;
  var env = {
    window: { VPVenuePick: { mount: function (box, o) { mounted = o; return {}; }, set: function (id, n) { sets.push(id + ':' + n); } } },
    defaultVenue: function (v) { return v[0] || null; },
    $: function () { return { hidden: false }; },
    showOnlyPageVenue: function () {}, pageVenueId: '', acctPick: null, lastHosts: null, acctVenues: [],
    location: { reload: function () { reloads++; } }, logoDirty: function () { return dirty; }, screenDirty: false,
    vpAsk: function () { asked++; return { then: function (f) { return f(false); } }; }, screenCurrent: null, logoEd: null,
    logoEditShow: function () {}, renderUnsaved: function () {},
    renderHosts: function () {}, buildHostVenuePicker: function () {}, paintNightsLink: function () {},
  };
  var names = Object.keys(env);
  var body = 'var otherAcctIds = {}; var PANEL_PICKS = []; ' + mapFn + '; ' + swFn + '; return { mount: mountAcctPick, sw: switchAccountVenue };';
  var o = new Function(names.join(','), body).apply(null, names.map(function (n) { return env[n]; }));
  o.mount([{ id: 'a1', name: 'The Mini Bar' }, { id: 'a2', name: 'The Mini Bar 2' }, { id: 'a3', name: 'GFLAM GROUP PTY LTD' }],
    [{ venue_id: 'b1', venues: ['Daddys Hotel'], venue_list: [{ id: 'b1', name: 'Daddys Hotel' }] },
     { venue_id: 'c1', venues: ['Gen Hotel', 'Indy Hotel'], venue_list: [{ id: 'c1', name: 'Gen Hotel' }, { id: 'c2', name: 'Indy Hotel' }] }]);
  var labels = mounted.venues.map(function (v) { return v.label || v.name; });
  show('three on this account plus three on others: all six are in the drop-down', mounted.venues.length === 6, JSON.stringify(labels));
  show('each other-account venue is marked as such', labels.indexOf('Daddys Hotel (other account)') >= 0 && labels.indexOf('Indy Hotel (other account)') >= 0 && labels.indexOf('The Mini Bar') >= 0, JSON.stringify(labels));
  var r = mounted.onChange('c2', 'Indy Hotel');
  show('picking an other-account venue switches account (reload) and refuses the in-page change', r === false && reloads === 1 && sets[0] === 'c2:Indy Hotel', JSON.stringify([r, reloads, sets]));
  dirty = true; sets = []; reloads = 0;
  var r2 = mounted.onChange('b1', 'Daddys Hotel');
  show('unsaved TV changes: asked first, and on Stay the other account is neither picked nor opened (review 22 Nov)', asked === 1 && reloads === 0 && sets.length === 0 && r2 === false, JSON.stringify([asked, reloads, sets, r2]));
  dirty = false;
  o.mount([{ id: 'a1', name: 'The Mini Bar' }, { id: 'a2', name: 'Two' }], []);
  show('a login on one account sees no "other account" entries', mounted.venues.length === 2 && !mounted.venues[0].label);
})();

if (bad) throw new Error('venue picker: ' + bad + ' of ' + ran + ' failed');
print('ALL ' + ran + ' CHECKS PASSED');
