/* SMS PARTS, NOT CHARACTERS (review host-stack-tiny 30 Nov 2026, SHOULD S1). A HELPER, not a test: load() it.

   A text is GSM-7 only if EVERY character is in the GSM 03.38 basic set or its extension set. One character outside
   (an iPhone's curly apostrophe U+2019, an emoji) turns the WHOLE text into UCS-2, and the part sizes collapse:
     GSM-7: 160 septets in one part, 153 per part once split (extension characters ^ { } \ [ ~ ] | and the euro
            sign take two septets, and the pair is never split across parts)
     UCS-2: 70 code units in one part, 67 per part once split (an emoji is two code units, a surrogate pair is
            never split across parts)
   So "at most 306 characters" means two parts only when the text is GSM-7. Count with smsParts(text).

   smsIsGsm7(text) -> true when every character is GSM-7 (basic or extension)
   smsParts(text)  -> { encoding: 'GSM-7' | 'UCS-2', units: septets or code units, parts: n }

   GSM 0x09 (review 1 Dec 2026, NICE N3): the 03.38 table names it capital C cedilla, but most handsets and providers
   show and send it as the small one, c cedilla. The table below keeps the capital, as the standard has it, ON PURPOSE:
   swapping it would change which of the two is counted GSM-7, and nothing we send can hold either (vpsSmsFold takes
   both to a plain c), so the comment is the fix. Treat either one in a text as "check with the provider". */
var SMS_GSM7_BASIC = '@£$¥èéùìòÇ\nØø\rÅå' +
  'Δ_ΦΓΛΩΠΨΣΘΞÆæßÉ' +
  ' !"#¤%&\'()*+,-./0123456789:;<=>?' +
  '¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§' +
  '¿abcdefghijklmnopqrstuvwxyzäöñüà';
var SMS_GSM7_EXT = '\f^{}\\[~]|€';
function smsIsGsm7(text) {
  var s = String(text);
  for (var i = 0; i < s.length; i++) { var c = s.charAt(i); if (SMS_GSM7_BASIC.indexOf(c) === -1 && SMS_GSM7_EXT.indexOf(c) === -1) return false; }
  return true;
}
function smsParts(text) {
  var s = String(text), gsm = smsIsGsm7(s), units = [], i;
  if (gsm) { for (i = 0; i < s.length; i++) units.push(SMS_GSM7_EXT.indexOf(s.charAt(i)) !== -1 ? 2 : 1); }
  else {
    for (i = 0; i < s.length; i++) {
      var hi = s.charCodeAt(i);
      if (hi >= 0xd800 && hi <= 0xdbff && i + 1 < s.length) { var lo = s.charCodeAt(i + 1); if (lo >= 0xdc00 && lo <= 0xdfff) { units.push(2); i++; continue; } }
      units.push(1);
    }
  }
  var total = 0; for (i = 0; i < units.length; i++) total += units[i];
  var single = gsm ? 160 : 70, per = gsm ? 153 : 67;
  if (total <= single) return { encoding: gsm ? 'GSM-7' : 'UCS-2', units: total, parts: total === 0 ? 0 : 1 };
  var parts = 1, room = per;
  for (i = 0; i < units.length; i++) { if (units[i] > room) { parts++; room = per; } room -= units[i]; }
  return { encoding: gsm ? 'GSM-7' : 'UCS-2', units: total, parts: parts };
}
