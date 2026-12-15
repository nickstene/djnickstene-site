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
 * sends a loud push to its own ntfy channel (BOOK_TOPIC), once per new message (IDs kept in
 * Script Properties), and the conversation gets the label "DJ booking alerted".
 *
 * Setup: paste into script.google.com › New project, Save, run setup() once and allow access.
 * Stop: run stop(), or delete the project.
 */
var TOPIC = 'djns-lt2i2ry7nunlxf5p5ocm';
var LABEL = 'DJ tip alerted';
var BOOK_TOPIC = TOPIC;   // shares the song-request channel (proven to ping iPhone + Watch); booth and Serato strip skip the 'booking' tag
var BOOK_LABEL = 'DJ booking alerted';

function checkVenmo() {
  var label = GmailApp.getUserLabelByName(LABEL) || GmailApp.createLabel(LABEL);
  var threads = GmailApp.search('from:venmo@venmo.com subject:paid newer_than:1d -label:"' + LABEL + '"', 0, 20);
  threads.forEach(function (thread) {
    thread.getMessages().forEach(function (msg) {
      var subject = msg.getSubject();
      // "Kirsten Dudley paid you $200.00" or "The Hunters paid $15.00 to your Venmo account..."
      var m = subject.match(/^(.+?) paid (?:you )?\$([\d,]+(?:\.\d{2})?)/);
      if (!m) return;
      var from = m[1].trim();
      var amount = Number(m[2].replace(/,/g, ''));
      var amountText = amount % 1 === 0 ? String(amount) : amount.toFixed(2);
      // Note sits between the amount and "See transaction" in the email body.
      var body = msg.getPlainBody().replace(/\s+/g, ' ');
      var cut = body.search(/\[?See transaction/i);
      var head = cut > -1 ? body.slice(0, cut) : '';
      var n = head.match(/paid you \$ ?[\d,]+\.? ?\d{0,2}\s*([^|]*)$/i);
      var note = n ? n[1].trim().slice(0, 200) : '';
      UrlFetchApp.fetch('https://ntfy.sh/', {
        method: 'post',
        contentType: 'application/json',
        muteHttpExceptions: true,
        payload: JSON.stringify({
          topic: TOPIC,
          title: '💰 PAID $' + amountText + ' · Venmo',
          message: 'From: ' + from + '\nNote: ' + (note || '(no note)'),
          priority: 5,
          tags: ['paid', 'moneybag']
        })
      });
    });
    thread.addLabel(label);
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
      UrlFetchApp.fetch('https://ntfy.sh/', {
        method: 'post',
        contentType: 'application/json',
        muteHttpExceptions: true,
        payload: JSON.stringify({
          topic: BOOK_TOPIC,
          title: '\ud83c\udfa7 NEW BOOKING \u00b7 ' + sender,
          message: msg.getSubject() + '\nTap to open Gmail. Reply from bookings@djnickstene.com.',
          priority: 5,
          tags: ['booking', 'rotating_light', 'calendar'],
          click: 'https://mail.google.com/mail/u/0/#inbox/' + thread.getId()
        })
      });
      seen.push(id);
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
  UrlFetchApp.fetch('https://ntfy.sh/', { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ topic: BOOK_TOPIC, title: '🎧 NEW BOOKING · Test', message: 'This is how a new booking alert looks.', priority: 5, tags: ['booking', 'rotating_light', 'calendar'] }) });
}

function stop() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'checkVenmo') ScriptApp.deleteTrigger(t);
  });
}
