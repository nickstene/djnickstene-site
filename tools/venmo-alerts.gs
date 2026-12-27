/**
 * DJ Nick Stene — Venmo payment alerts (Google Apps Script, runs in Nick's own Google account).
 *
 * Every minute: looks for new "paid you" emails from Venmo, sends a PAID alert to the
 * booth screen + iPhone + Apple Watch (ntfy.sh channel), then labels the email so it's
 * only sent once. The guest's Venmo note (pre-filled with the song name by the request
 * page) is included, so the booth screen can mark the matching request PAID.
 *
 * Also: NEW BOOKING push. Any new email under the Gmail label "Bookings" (website booking
 * and planning forms, and anything sent to bookings@djnickstene.com), except song requests,
 * sends a loud push (tagged booking), once per new message (IDs kept in
 * Script Properties), and the conversation gets the label "DJ booking alerted".
 *
 * Since 20 Dec 2026 every alert goes through Nick's "DJNS song request relay" (tools/request-relay.gs),
 * which sends it to the booth channel as Nick's paid ntfy.sh account. Anonymous sends from Google's shared
 * servers were being refused ("too many messages"). Bookings share the song-request channel (proven to ping
 * iPhone + Watch); the booth screen and Serato strip skip the 'booking' tag.
 * An email is only marked as alerted once the alert actually went out, so a failed send is retried next minute.
 *
 * Setup: paste into script.google.com › New project, Save, run setup() once and allow access.
 * Stop: run stop(), or delete the project.
 */
var RELAY = 'https://script.google.com/macros/s/AKfycbw0SPD2eDsRlq-wVykts3CgHP1zs7aL6fCaTZSrJ9weSIhlChfM-QUtpOSZYrHdy01bog/exec';
var PAYWALL = 'https://script.google.com/macros/s/AKfycbzihD-TZjxSoHqTOo6UfJ5APbTM2MlN_4HjCjFf1QIvb5Mrfsz28SIjE3ZCUlsYxBCz/exec';
var LABEL = 'DJ tip alerted';
var BOOK_LABEL = 'DJ booking alerted';

/** Sends one alert through the relay. Returns true only if ntfy.sh accepted it. */
function push(alert) {
  try {
    var r = UrlFetchApp.fetch(RELAY, { method: 'post', contentType: 'text/plain', payload: JSON.stringify(alert), muteHttpExceptions: true });
    var ok = r.getResponseCode() === 200 && JSON.parse(r.getContentText()).ok === true;
    if (!ok) console.warn('Alert not sent: ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 200));
    return ok;
  } catch (e) {
    console.warn('Alert not sent: ' + e);
    return false;
  }
}

/** Did the tip paywall already send this payment to the booth with its song? If it can't answer, no: a repeat beats a lost tip. */
function handledByPaywall(id) {
  try {
    var r = UrlFetchApp.fetch(PAYWALL, { method: 'post', contentType: 'text/plain', payload: JSON.stringify({ a: 'venmo', msg: id }), muteHttpExceptions: true, timeoutSeconds: 40 });
    return r.getResponseCode() === 200 && JSON.parse(r.getContentText()).matched === true;
  } catch (e) { console.warn('Paywall did not answer: ' + e); return false; }
}

function checkVenmo() {
  // One run at a time: if ntfy.sh is slow, the next minute's run skips instead of sending the same alert twice.
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try { checkVenmoNow(); } finally { lock.releaseLock(); }
}

function checkVenmoNow() {
  var label = GmailApp.getUserLabelByName(LABEL) || GmailApp.createLabel(LABEL);
  var threads = GmailApp.search('from:venmo@venmo.com subject:paid newer_than:1d -label:"' + LABEL + '"', 0, 20);
  threads.forEach(function (thread) {
    var allSent = true;
    thread.getMessages().forEach(function (msg) {
      var subject = msg.getSubject();
      // "Kirsten Dudley paid you $200.00" or "The Hunters paid $15.00 to your Venmo account..."
      var m = subject.match(/^(.+?) paid (?:you )?\$([\d,]+(?:\.\d{2})?)/);
      if (!m) return;
      if (handledByPaywall(msg.getId())) return;
      var from = m[1].trim();
      var amount = Number(m[2].replace(/,/g, ''));
      var amountText = amount % 1 === 0 ? String(amount) : amount.toFixed(2);
      // Note sits between the amount and "See transaction" in the email body.
      var body = msg.getPlainBody().replace(/\s+/g, ' ');
      var cut = body.search(/\[?See transaction/i);
      var head = cut > -1 ? body.slice(0, cut) : '';
      var n = head.match(/paid you \$ ?[\d,]+\.? ?\d{0,2}\s*([^|]*)$/i);
      var note = n ? n[1].trim().slice(0, 200) : '';
      // Venmo turns the spaces of the pre-filled note into plus signs ("Song+request:+Make+Believe"): put them back,
      // or the strip and booth page can't match a title of more than one word.
      if (/^song\+request[:+]/i.test(note)) note = note.replace(/\+/g, ' ');
      note = note.replace(/^(song request) [A-Z0-9]{4}:/i, '$1:');   // drop the request page's short code
      if (!push({
        title: '💰 PAID $' + amountText + ' · Venmo',
        message: 'From: ' + from + '\nNote: ' + (note || '(no note)'),
        priority: 5,
        tags: ['paid', 'moneybag']
      })) allSent = false;
    });
    if (allSent) thread.addLabel(label);   // otherwise retried next minute
  });
  try { checkBookings(); } catch (e) { console.error(e); }
}

function checkBookings() {
  // Alerts once per new message (not per conversation), so a client's reply in an old thread alerts too.
  var props = PropertiesService.getScriptProperties();
  var seen = JSON.parse(props.getProperty('BOOK_SEEN') || '[]');
  var done = GmailApp.getUserLabelByName(BOOK_LABEL) || GmailApp.createLabel(BOOK_LABEL);
  var since = Date.now() - 24 * 3600 * 1000;
  var q = 'label:Bookings newer_than:1d -subject:REQUEST -subject:"Gmail Confirmation"';
  GmailApp.search(q, 0, 20).forEach(function (thread) {
    thread.getMessages().forEach(function (msg) {
      var id = msg.getId();
      if (seen.indexOf(id) > -1 || msg.getDate().getTime() < since) return;
      var from = msg.getFrom();
      if (/nickstene@gmail\.com|bookings@djnickstene\.com/i.test(from)) { seen.push(id); return; }
      var sender = from.replace(/<.*>/, '').replace(/"/g, '').trim() || from;
      var sent = push({
        title: '\ud83c\udfa7 NEW BOOKING \u00b7 ' + sender,
        message: msg.getSubject() + '\nTap to open Gmail. Reply from bookings@djnickstene.com.',
        priority: 5,
        tags: ['booking', 'rotating_light', 'calendar'],
        click: 'https://mail.google.com/mail/u/0/#inbox/' + thread.getId()
      });
      if (sent) seen.push(id);   // otherwise retried next minute
    });
    thread.addLabel(done);
  });
  props.setProperty('BOOK_SEEN', JSON.stringify(seen.slice(-300)));
}

function setup() {
  stop();
  // Label everything already in the inbox so old payments don't fire.
  var label = GmailApp.getUserLabelByName(LABEL) || GmailApp.createLabel(LABEL);
  GmailApp.search('from:venmo@venmo.com subject:paid newer_than:1d', 0, 50).forEach(function (t) { t.addLabel(label); });
  ScriptApp.newTrigger('checkVenmo').timeBased().everyMinutes(1).create();
}

function testBookingPush() {
  var ok = push({ title: '🎧 NEW BOOKING · Test', message: 'This is how a new booking alert looks.', priority: 5, tags: ['booking', 'rotating_light', 'calendar'] });
  console.log(ok ? 'Test booking alert sent.' : 'Test booking alert FAILED (see warning above).');
}

function stop() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'checkVenmo') ScriptApp.deleteTrigger(t);
  });
}
