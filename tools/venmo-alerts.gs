/**
 * DJ Nick Stene — Venmo payment alerts (Google Apps Script, runs in Nick's own Google account).
 *
 * Every minute: looks for new "paid you" emails from Venmo, sends a PAID alert to the
 * booth screen + iPhone + Apple Watch (ntfy.sh channel), then labels the email so it's
 * only sent once. The guest's Venmo note (pre-filled with the song name by the request
 * page) is included, so the booth screen can mark the matching request PAID.
 *
 * Setup: paste into script.google.com › New project, Save, run setup() once and allow access.
 * Stop: run stop(), or delete the project.
 */
var TOPIC = 'djns-lt2i2ry7nunlxf5p5ocm';
var LABEL = 'DJ tip alerted';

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
}

function setup() {
  stop();
  // Label everything already in the inbox so old payments don't fire.
  var label = GmailApp.getUserLabelByName(LABEL) || GmailApp.createLabel(LABEL);
  GmailApp.search('from:venmo@venmo.com subject:paid newer_than:1d', 0, 50).forEach(function (t) { t.addLabel(label); });
  ScriptApp.newTrigger('checkVenmo').timeBased().everyMinutes(1).create();
}

function stop() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'checkVenmo') ScriptApp.deleteTrigger(t);
  });
}
