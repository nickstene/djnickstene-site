/**
 * DJ Nick Stene: tip paywall (Google Apps Script web app).
 *
 * A tipped request waits here. It goes to the booth only when its payment arrives:
 *   PayPal : PayPal calls this address itself (IPN). We ask PayPal "is this real?" before believing it.
 *   Zelle  : Nick's iPhone forwards the bank's "sent you $" text, with a private key.
 *   Venmo  : this script reads Venmo's "paid you" emails (read-only Gmail access), every minute and while a guest is waiting.
 * Setup: run setup() once and approve. It makes the private key itself (Project settings > Script properties > KEY).
 * The key goes only into Nick's iPhone automation, never in the repo. TEST = "1" marks every alert as a test: run testMode() or liveMode().
 */
function setup() {
  var p = P();
  if (!p.getProperty("KEY")) p.setProperty("KEY", rnd(32));
  p.setProperty("RELAY", "https://script.google.com/macros/s/AKfycbw0SPD2eDsRlq-wVykts3CgHP1zs7aL6fCaTZSrJ9weSIhlChfM-QUtpOSZYrHdy01bog/exec");
  p.setProperty("PAYPAL_ID", "SSXNMWAQCPNAS");
  if (p.getProperty("TEST") === null) p.setProperty("TEST", "1");
  venmo(true);   // payments that came in before today's setup never fire
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger("sweep").timeBased().everyMinutes(1).create();
}
function liveMode() { P().setProperty("TEST", "0"); console.log("LIVE: alerts are real"); }
function testMode() { P().setProperty("TEST", "1"); console.log("TEST: alerts are marked TEST"); }
var LATE_MIN = 10;      // no payment seen by then: the song still goes to Nick, as an ordinary request
var WAIT_MIN = 180;     // a request waits this long for its payment, then is forgotten
var MATCH_MIN = 45;     // without a code in the note, only requests this recent can match by amount
function P() { return PropertiesService.getScriptProperties(); }
function clip(v, n) { return String(v == null ? "" : v).replace(/[\r\n]+/g, " ").trim().slice(0, n); }
function norm(s) { return String(s || "").toLowerCase().replace(/\+/g, " ").replace(/[^a-z0-9\u00c0-\uffff]+/g, " ").trim(); }
function rnd(n) { var a = "ABCDEFGHJKMNPQRSTUVWXYZ23456789", s = ""; while (s.length < n) { var u = Utilities.getUuid().replace(/-/g, ""); for (var i = 0; i + 1 < u.length && s.length < n; i += 2) s += a.charAt(parseInt(u.substr(i, 2), 16) % a.length); } return s; }
function json(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function all() {
  var p = P().getProperties(), now = Date.now(), out = [];
  for (var k in p) if (k.indexOf("H_") === 0) {
    var h = JSON.parse(p[k]);
    if (now - h.t > WAIT_MIN * 60000) P().deleteProperty(k); else out.push(h);
  } else if (k.indexOf("X_") === 0 && now - Number(p[k]) > 3 * 86400000) P().deleteProperty(k);
  return out;
}
function put(h) { P().setProperty("H_" + h.id, JSON.stringify(h)); }
function get(id) { var s = /^[A-Z0-9]{16}$/.test(id || "") && P().getProperty("H_" + id); return s ? JSON.parse(s) : null; }
function songOf(h) { return h.song ? h.song + (h.artist ? " by " + h.artist : "") : "Song link"; }

function send(a, rid) {
  a = Object.assign({}, a, { rid: rid });   // one ID per request: the relay never sends it twice
  if (P().getProperty("TEST") === "1") a = Object.assign({}, a, { title: "TEST " + a.title, tags: a.tags.concat("test") });
  try {
    var r = UrlFetchApp.fetch(P().getProperty("RELAY"), { method: "post", contentType: "text/plain", payload: JSON.stringify(a), muteHttpExceptions: true, timeoutSeconds: 55 });
    return r.getResponseCode() === 200 && JSON.parse(r.getContentText()).ok === true;
  } catch (e) { return false; }
}
function extras(h) { return (h.shout ? "\n\ud83d\udce3 " + h.shout : "") + (h.link ? "\n\ud83d\udd17 " + h.link : "") + (h.event ? "\n\ud83d\udccd " + h.event : ""); }
/** Lines up a paid or free request for the booth. Alerts go out after the lock is let go, so one slow alert never holds up other guests. */
var OUT = [];
function release(h) { h.trying = Date.now(); put(h); OUT.push(h); }
/** Not delivered, and nobody has been trying for the last 70 seconds: try again. */
function stuck(h) { return h.state !== "waiting" && !h.sent && Date.now() - (h.trying || 0) > 70000; }
function flush() { OUT.splice(0).forEach(function (h) { h.sent = deliver(h); if (!h.sent) h.trying = 0; put(h); }); }
function deliver(h) {
  if (h.alert) return send(h.alert, h.id);
  return h.state === "paid"
    ? send({ title: "\ud83d\udcb0 PAID $" + money(h.paid) + " \u00b7 " + h.via, message: "From: " + (h.name || h.payer || "Guest") + "\nNote: Song request: " + songOf(h) + (h.name ? " (from " + h.name + ")" : "") + extras(h), priority: 5, tags: ["paid", "moneybag"], click: h.link || undefined }, h.id)
    : send({ title: h.shout ? "Request + shoutout" : "Song request", message: "\ud83c\udfb5 " + songOf(h) + (h.name ? "\n\ud83d\ude4b " + h.name : "") + extras(h), priority: 4, tags: ["musical_note"], click: h.link || undefined }, h.id);
}
function money(n) { return n % 1 === 0 ? String(n) : n.toFixed(2); }

/** Which waiting request does this payment belong to? Never guesses between two. */
function match(via, amount, note) {
  var w = all().filter(function (h) { return h.state === "waiting" && h.via === via; }), n = norm(note), words = n.split(" ");
  var byCode = w.filter(function (h) { return words.indexOf(h.code.toLowerCase()) > -1; });
  if (byCode.length === 1) return { h: byCode[0] };
  var recent = w.filter(function (h) { return Date.now() - h.t < MATCH_MIN * 60000; });
  var bySong = recent.filter(function (h) { var s = norm(h.song); return s && (" " + n + " ").indexOf(" " + s + " ") > -1; });
  if (bySong.length === 1) return { h: bySong[0] };
  var pool = bySong.length ? bySong : recent, byAmt = pool.filter(function (h) { return Math.abs(h.due - amount) < 0.005; });
  if (byAmt.length === 1) return { h: byAmt[0] };
  if (byAmt.length > 1) return { many: byAmt };
  return {};
}
function pay(h, via, amount, payer) { h.state = "paid"; h.paid = amount; h.via = via; h.payer = payer; put(h); release(h); }
/** Zelle and Venmo. Returns true if it belonged to a request. */
function incoming(via, amount, payer, note) {
  var m = match(via, amount, note);
  if (m.h) { pay(m.h, via, amount, payer); return true; }
  if (m.many) {   // real money, two possible songs: tell Nick instead of guessing
    release({ id: rnd(16), code: "", via: via, t: Date.now(), state: "paid", alert: { title: "\ud83d\udcb0 PAID $" + money(amount) + " \u00b7 " + via, message: "From: " + payer + "\nNote: Check which song: " + m.many.map(songOf).join(" OR "), priority: 5, tags: ["paid", "moneybag"] } });
    return true;
  }
  return false;   // not a tip (family, rent...): nothing is sent or kept
}
/** Bank text: BofA: Jane Doe sent you $10.00 for "Roses". STOP to end account texts */
function parseZelle(t) {
  var m = String(t || "").match(/BofA: (.+?) sent you \$([\d,]+(?:\.\d{2})?)(?: for ["\u201c]([\s\S]*)["\u201d])?\.\s*STOP/);
  return m ? { payer: clip(m[1], 60), amount: Number(m[2].replace(/,/g, "")), note: clip(m[3], 200) } : null;
}
/** "Megan paid you $3.50 Megan paid you $ 3 . 50 Song+request+K7Q2:+Roses See transaction Money credited..." */
function parseVenmo(subject, snippet) {
  var m = String(subject).match(/^(.+?) paid (?:you )?\$([\d,]+(?:\.\d{2})?)/); if (!m) return null;
  var t = String(snippet).replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ");
  var n = t.split(/See transaction/i)[0].match(/paid you \$ [\d,]+ ?\. ?\d{2} ?(.*)$/);
  return { payer: clip(m[1], 60), amount: Number(m[2].replace(/,/g, "")), note: clip(n ? n[1] : "", 200) };
}
function venmo(quiet) {
  var p = P(); p.setProperty("VT", String(Date.now()));
  var list = (Gmail.Users.Messages.list("me", { q: "from:venmo@venmo.com subject:paid newer_than:1d", maxResults: 25 }).messages) || [];
  var seen = p.getProperties();   // one read, not one per email: Google allows 50,000 a day
  list.reverse().forEach(function (x) {
    if (seen["X_v" + x.id]) return;
    var g = Gmail.Users.Messages.get("me", x.id, { format: "metadata", metadataHeaders: ["Subject", "From"] }), hd = {};
    g.payload.headers.forEach(function (h) { hd[h.name.toLowerCase()] = h.value; });
    var v = /@venmo\.com>?$/i.test(hd.from || "") && parseVenmo(hd.subject, g.snippet);
    if (v && !quiet && incoming("Venmo", v.amount, v.payer, v.note)) once("vm" + x.id);   // no match = plain tip: the Venmo alerts script sends it
    once("v" + x.id);
  });
}
function once(id) { var k = "X_" + id; if (P().getProperty(k)) return false; P().setProperty(k, String(Date.now())); return true; }

/** Song still waiting after LATE_MIN: never lose it. It goes over as an ordinary request; a tip that shows up later still turns it PAID. */
function late(h) {
  h.late = true; put(h);
  release({ id: rnd(16), code: "", via: h.via, t: Date.now(), state: "free", alert: { title: h.shout ? "Request + shoutout" : "Song request",
    message: "\ud83c\udfb5 " + songOf(h) + (h.name ? "\n\ud83d\ude4b " + h.name : "") + extras(h) + "\n\u23f3 $" + h.tip + " " + h.via + " tip not seen yet", priority: 4, tags: ["musical_note"], click: h.link || undefined } });
}

function hold(d) {
  var tip = Number(d.tip), via = { venmo: "Venmo", zelle: "Zelle", paypal: "PayPal" }[d.via];
  var h = { song: clip(d.song, 120), artist: clip(d.artist, 120), link: clip(d.link, 300), shout: clip(d.shout, 280), name: clip(d.name, 60), event: clip(d.event, 60) };
  if (h.link && !/^https:\/\//.test(h.link)) h.link = "";
  if (!via || !(tip >= 1 && tip <= 5000) || tip % 1 || (!h.song && !h.link)) return { ok: false, error: "bad" };
  var w = all().filter(function (x) { return x.state === "waiting"; });
  if (w.length >= 150) return { ok: false, error: "busy" };
  h.id = rnd(16); do { h.code = rnd(4); } while (!/\d/.test(h.code) || w.some(function (x) { return x.code === h.code; })); h.via = via; h.tip = tip; h.due = tip; h.t = Date.now(); h.state = "waiting";
  // Two guests tipping the same amount at once: the second pays a cent or two more, so each payment is unmistakable.
  if (via !== "PayPal") while (w.some(function (x) { return x.via === via && Math.abs(x.due - h.due) < 0.005; })) h.due = Math.round((h.due + 0.01) * 100) / 100;
  put(h); return { ok: true, id: h.id, code: h.code, due: h.due.toFixed(2), state: h.state, paypal: P().getProperty("PAYPAL_ID") || "" };
}

function paypal(raw, f) {
  if (P().getProperty("PAYPAL_ID") !== f.receiver_id && P().getProperty("PAYPAL_ID") !== f.business) return;
  if (f.payment_status !== "Completed" || f.mc_currency !== "USD") return;
  var r = UrlFetchApp.fetch("https://ipnpb.paypal.com/cgi-bin/webscr", { method: "post", payload: "cmd=_notify-validate&" + raw, contentType: "application/x-www-form-urlencoded", muteHttpExceptions: true });
  if (r.getContentText() !== "VERIFIED") return;
  var h = get(f.custom); if (!h || h.state !== "waiting" || !once("pp" + f.txn_id)) return;
  pay(h, "PayPal", Number(f.mc_gross), clip((f.first_name || "") + " " + (f.last_name || ""), 60));
}

function doPost(e) {
  try { return handle(e); } finally { flush(); }
}
function handle(e) {
  var raw = (e && e.postData && e.postData.contents) || "", f = (e && e.parameter) || {};
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    if (f.txn_id) { paypal(raw, f); return HtmlService.createHtmlOutput(""); }   // PayPal wants a plain 200, not a redirect
    var d; try { d = JSON.parse(raw); } catch (x) { return json({ ok: false }); }
    if (d.a === "hold") return json(hold(d));
    if (d.a === "status" || d.a === "free") {
      var h = get(d.id); if (!h) return json({ ok: false, state: "gone" });
      if (h.state === "waiting" && h.via === "Venmo" && Date.now() - Number(P().getProperty("VT") || 0) > 8000) { try { venmo(); } catch (x) { console.warn("Venmo check: " + x); } h = get(d.id); }
      if (d.a === "free" && h.state === "waiting") { h.state = "free"; if (h.late) { h.sent = true; put(h); } else release(h); }
      else if (stuck(h)) release(h);   // the alert failed earlier: try again
      return json({ ok: true, state: h.state, sent: !!h.sent, paid: h.paid || 0 });
    }
    if (d.a === "venmo") {   // the Venmo alerts script asks: did this email's payment already release a song? (yes = it stays quiet)
      if (!/^[0-9a-f]{8,24}$/i.test(d.msg || "")) return json({ ok: false });
      if (!P().getProperty("X_v" + d.msg)) venmo();
      return json({ ok: true, matched: !!P().getProperty("X_vm" + d.msg) });
    }
    var key = P().getProperty("KEY"); if (!key || d.key !== key) return json({ ok: false });
    if (d.a === "zelle") { var z = parseZelle(d.text); return json({ ok: true, matched: !!z && incoming("Zelle", z.amount, z.payer, z.note) }); }
    return json({ ok: false });
  } finally { lock.releaseLock(); }
}
function doGet() { return json({ ok: true, service: "djns paywall" }); }
/** Every minute: resend anything paid whose alert didn't go out, and clear old requests. */
function sweep() { var lock = LockService.getScriptLock(); if (!lock.tryLock(1000)) return; try { all().forEach(function (h) { if (stuck(h)) release(h); }); venmo(); all().forEach(function (h) { if (h.state === "waiting" && !h.late && Date.now() - h.t > LATE_MIN * 60000) late(h); }); } finally { lock.releaseLock(); flush(); } }
