#!/usr/bin/env python3
"""SIGN-IN TEXTS GO TO AUSTRALIAN MOBILES ONLY: THE REAL SIGN-IN SCREEN AT 390 AND 320 (28 Nov 2026, row 118).

The SMS hook (venueplay-sms-hook.js, SMS GUARD) refuses a number that is not an Australian mobile, nothing is sent,
and Supabase hands the page a generic hook error. The page then says why, plainly, and offers no email link (the
Worker's email backup sends nothing for such a number). This opens the REAL /app/ sign-in in headless Chrome
(tools/browser-rig: the shipped venueplay/ files, supabase-js swapped for fake-supabase.js with hookAuOnly on), at
390x844 and 320x640, and checks:
  - an NZ mobile and an Australian landline: the plain line, word for word, inside the card, no code box, no email
    link, no sideways scroll, the support number shown once with its hours;
  - an Australian mobile: on to the code box with the email link, no message (unchanged);
  - an Australian mobile typed after a refused number in the same tab: the line goes, the code box comes.
No network beyond 127.0.0.1, no real service, every Chrome closed at the end.

    python3 tools/signin-au-only-in-chrome.test.py
"""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, 'browser-rig'))
sys.path.insert(0, HERE)
import gatelib

SHOTS = os.environ.get('VP_SHOTS', '')
AU_ONLY = ('Sign-in texts only go to Australian mobile numbers (starting 04). This number cannot get a sign-in link. '
           'Need a hand? Call us on 07 5228 3667, Monday to Friday, 9am to 5pm (Brisbane time).')
ran = bad = 0


def ok(name, cond, saw=''):
    global ran, bad
    ran += 1
    print(('  ok   ' if cond else '  FAIL ') + name + ('' if cond else '   saw: ' + str(saw)[:400]))
    if not cond:
        bad += 1


STATE = r'''(function(){
  function vis(id){ var e=document.getElementById(id); if(!e) return false; var r=e.getBoundingClientRect(), s=getComputedStyle(e);
    return r.width>0 && r.height>0 && s.display!=="none" && s.visibility!=="hidden" && !e.closest(".hidden,[hidden]"); }
  var m=document.getElementById("mobileErr"), c=m && m.closest(".authcard"), mr=m && m.getBoundingClientRect(), cr=c && c.getBoundingClientRect();
  var calls=(window.__FAKE_AUTH_CALLS||[]).filter(function(x){ return x.fn==="signInWithOtp"; }).map(function(x){ return x.args && x.args.phone; });
  return JSON.stringify({ err: m ? m.innerText.trim() : null, errShown: vis("mobileErr"),
    inside: !!(mr && cr && mr.left>=cr.left-0.5 && mr.right<=cr.right+0.5), noClip: !!(m && m.scrollWidth<=m.clientWidth+1),
    code: vis("stepCode"), alt: vis("emailAlt"), altMsg: vis("emailAltMsg"), junk: vis("emailAltJunk"),
    sideways: document.documentElement.scrollWidth>innerWidth+1, calls: calls, errs: (window.__errs||[]).filter(function(e){ return String(e).indexOf("Failed to load resource")<0; }) });
})()'''


def tab(r, width, height):
    tid, sid = r.open('/__blank')
    r.B.call('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': 2, 'mobile': True}, session=sid)
    r.B.call('Page.addScriptToEvaluateOnNewDocument', {'source': 'window.__FAKE_TEST={signedIn:false, hookAuOnly:true};'}, session=sid)
    r.B.call('Page.navigate', {'url': r.base + '/app/'}, session=sid)
    up = r.until(sid, 'document.readyState==="complete" && !!document.getElementById("vSignIn") && !document.getElementById("vSignIn").classList.contains("hidden")'
                      ' && !document.getElementById("stepMobile").classList.contains("hidden")', 25)
    return tid, sid, up is True


def send(r, sid, typed):
    r.ask(sid, '(function(){var e=document.getElementById("mobileIn"); e.focus(); e.value=%s; e.dispatchEvent(new Event("input",{bubbles:true}));'
               ' document.getElementById("sendCodeBtn").click(); return true;})()' % json.dumps(typed))
    r.until(sid, '(function(){var b=document.getElementById("sendCodeBtn"); return !b.disabled && (document.getElementById("mobileErr").innerText.trim()!==""'
                 ' || !document.getElementById("stepCode").classList.contains("hidden"));})()', 10)
    return json.loads(r.ask(sid, STATE) or '{}')


def main():
    if not gatelib.hold_lock_or_refuse('signin-au-only-in-chrome', wait_s=int(os.environ.get('VP_WAIT_LOCK', '0') or 0)):
        return 2
    import rig
    r = rig.Rig()
    try:
        for (w, h) in ((390, 844), (320, 640)):
            tag = '%dx%d' % (w, h)
            for (typed, sent, what) in (('+64 21 123 4567', '+64211234567', 'an NZ mobile'), ('07 5228 3667', '+61752283667', 'an Australian landline')):
                tid, sid, up = tab(r, w, h)
                ok(tag + ' ' + what + ': the sign-in screen opens on the mobile step', up, up)
                if not up:
                    r.close_tab(tid)
                    continue
                s = send(r, sid, typed)
                ok(tag + ' ' + what + ': the page asked once, for ' + sent + ' (the page stops nobody; the hook refused it)', s.get('calls') == [sent], s.get('calls'))
                ok(tag + ' ' + what + ': the plain line, word for word', s.get('err') == AU_ONLY and s.get('errShown'), s.get('err'))
                ok(tag + ' ' + what + ': the support number shows once, with its hours', (s.get('err') or '').count('07 5228 3667') == 1 and 'Monday to Friday, 9am to 5pm' in (s.get('err') or ''), s.get('err'))
                ok(tag + ' ' + what + ': no code box, no email link, no "sent" note, no junk line', not s.get('code') and not s.get('alt') and not s.get('altMsg') and not s.get('junk'), s)
                ok(tag + ' ' + what + ': the line sits inside the card and wraps (nothing cut off)', s.get('inside') and s.get('noClip'), s)
                ok(tag + ' ' + what + ': no sideways scroll, no script errors', not s.get('sideways') and not s.get('errs'), s)
                if SHOTS:
                    r.shot(sid, os.path.join(SHOTS, 'signin-au-only-%s-%d.jpg' % ('nz' if '+64' in typed else 'landline', w)))
                if '+64' in typed:
                    s2 = send(r, sid, '0412 345 678')
                    ok(tag + ' then an Australian mobile in the same tab: the line goes, the code box and the email link come', s2.get('err') == '' and s2.get('code') and s2.get('alt'), s2)
                r.close_tab(tid)
            tid, sid, up = tab(r, w, h)
            ok(tag + ' an Australian mobile: the sign-in screen opens', up, up)
            if up:
                s = send(r, sid, '0412 345 678')
                ok(tag + ' an Australian mobile: sent as +61412345678, on to the code box with the email link, no message (unchanged)',
                   s.get('calls') == ['+61412345678'] and s.get('code') and s.get('alt') and s.get('err') == '', s)
                ok(tag + ' an Australian mobile: no sideways scroll, no script errors', not s.get('sideways') and not s.get('errs'), s)
            r.close_tab(tid)
    finally:
        r.close()
    print('\n' + ('ALL %d CHECKS PASSED' % ran if not bad else '%d OF %d CHECKS FAILED' % (bad, ran)))
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
