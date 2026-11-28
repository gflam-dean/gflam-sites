/* Drawn test photos as PNG files, filled to the REAL PHOTO TEST key (tools/paper-photo-key.json), so the real-photo script can
   be checked end to end before anyone has a printer: tools/paper-photo-check.py --selftest uses it.
   jsc tools/paper-sheet-sim-png.js -- <style> <seed> [code] [W] [H]   prints base64 of one PNG (code: the QR text, e.g. a real one
   from /host/paper/sheets on the browser rig) */
load('venueplay/app/vendor/jsQR-1.4.0.min.js');
load('venueplay/app/vp-sheetread.js');
load('tools/paper-sheet-sim.js');
var style = arguments[0], seed = +(arguments[1] || 1);
var key = JSON.parse(readFile('tools/paper-photo-key.json'))[style];
SIM.setSeed(seed * 7919 + style.length);
var code = arguments[2] || ('HTTPS://VENUEPLAY.COM.AU/C/TS7SF0' + (10 + seed) + 'AXQPNMPGA');
var pg = SIM.page('A', code);
var L = 'ABCD';
var rows = key.map(function (c) {
  if (c === '') return { kind: 'blank', opt: 0, opt2: 1 };
  if (c.indexOf('x:') === 0) return { kind: 'cross', opt: L.indexOf(c.charAt(2)), opt2: 0 };
  if (c.indexOf('*') > 0) return { kind: 'xfill', opt: L.indexOf(c.charAt(0)), opt2: L.indexOf(c.charAt(2)) };
  if (c.length === 2) return { kind: 'two', opt: L.indexOf(c.charAt(0)), opt2: L.indexOf(c.charAt(1)) };
  return { kind: style === 'faint' ? 'faint' : 'fill', opt: L.indexOf(c), opt2: 0 };
});
SIM.mark(pg, 'A', 1, rows, style === 'faint' ? 'pencil' : 'ballpoint');
var o = { W: +(arguments[3] || 1500), H: +(arguments[4] || 2000), cover: 0.85, rot: 3, tilt: 0.05, bow: 0.5, table: 0.3, light: 225, noise: 2, blur: 0.6 };
if (style === 'skewed') { o.rot = 160; o.tilt = 0.35; o.bow = 2.5; o.cover = 0.75; }
if (style === 'lowlight') { o.light = 70; o.noise = 7; o.blur = 1.1; o.shadow = 0.3; }
var cam = SIM.camera(pg, o);
var png = pngGray(cam.w, cam.h, cam.gray), s = '';
for (var j = 0; j < png.length; j++) s += String.fromCharCode(png[j]);
print(btoa(s));
