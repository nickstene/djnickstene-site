/**
 * DJ Nick Stene: song-request relay (Google Apps Script web app).
 *
 * Why: since 16 Dec 2026 ntfy.sh refuses messages sent straight from visitors' browsers.
 * The request page now posts here, and this script forwards the alert to ntfy.sh from Google's servers.
 *
 * Setup (in Nick's Google account): new Apps Script project, paste this file, set Script property
 * NTFY_TOPIC to the booth alert channel, then Deploy > Web app (Execute as: Me, Who has access: Anyone).
 * Script property NTFY_TOKEN: an access token from Nick's free ntfy.sh account (Google's shared servers hit the anonymous limit).
 * The channel name and token live only in Script properties, never in this repo.
 */
function doPost(e) {
  var out = { ok: false };
  try {
    var topic = PropertiesService.getScriptProperties().getProperty("NTFY_TOPIC");
    if (!topic) throw new Error("NTFY_TOPIC not set");
    var d = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    var clip = function (v, n) { return String(v == null ? "" : v).slice(0, n); };
    var title = clip(d.title, 120) || "Song request";
    var message = clip(d.message, 1500);
    if (!message) throw new Error("empty");
    var priority = Math.max(1, Math.min(5, parseInt(d.priority, 10) || 4));
    var tags = (Array.isArray(d.tags) ? d.tags : []).slice(0, 4).map(function (t) { return clip(t, 30); });
    var body = { topic: topic, title: title, message: message, priority: priority, tags: tags };
    var click = clip(d.click, 500);
    if (/^https:\/\//.test(click)) body.click = click;
    // Sends as Nick's ntfy.sh account when NTFY_TOKEN is set, so the limit is his own, not the one shared by all of Google's servers.
    var token = PropertiesService.getScriptProperties().getProperty("NTFY_TOKEN");
    var opts = { method: "post", contentType: "application/json", payload: JSON.stringify(body), muteHttpExceptions: true };
    if (token) opts.headers = { Authorization: "Bearer " + token };
    deliver(out, body, opts, d.rid);
  } catch (err) {
    out.error = String(err && err.message || err);
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/**
 * Sends one alert, once. About 1 call in 5 from Google to ntfy.sh hangs for 30 to 100 seconds, while the next one goes
 * straight through. So each try gets 5 seconds, up to 4 tries. Before any second try we ask ntfy whether the first one
 * landed. Only if ntfy can't tell us does the alert go again, marked "REPEAT?". Every alert carries one ID (sequence_id),
 * so the booth screen and the strip drop a repeat by themselves.
 */
function deliver(out, body, opts, rid) {
  var cache = CacheService.getScriptCache(), title = body.title;
  rid = /^[A-Za-z0-9_-]{6,64}$/.test(rid || "") ? rid : Utilities.getUuid().replace(/-/g, "").slice(0, 20);
  var past = cache.get("r_" + rid);
  if (past === "done") { out.ok = out.already = true; return; }
  cache.put("r_" + rid, "tried", 21600);
  body.sequence_id = rid; opts.timeoutSeconds = 5;
  var doubt = past === "tried";
  for (var i = 1; i <= 4 && !out.ok; i++) {
    out.tries = i;
    if (doubt) {
      var got = landed(body.topic, rid, opts.headers);
      if (got === false) { Utilities.sleep(1500); got = landed(body.topic, rid, opts.headers); }   // ntfy lists a new alert a moment after taking it
      if (got === true) { out.ok = out.already = true; break; }
      body.title = (got === null ? "\ud83d\udd01 REPEAT? " : "") + title;
    }
    opts.payload = JSON.stringify(body);
    try {
      out.status = UrlFetchApp.fetch("https://ntfy.sh/", opts).getResponseCode();
      out.ok = out.status === 200; delete out.error;
      if (out.status >= 400 && out.status < 500) break;   // refused, not stuck: trying again won't help
    } catch (x) { out.error = "no answer from ntfy"; }
    doubt = true;
  }
  if (out.ok) { delete out.error; cache.put("r_" + rid, "done", 21600); }
  if (out.tries > 1) console.warn("ntfy: " + out.tries + " tries, ok: " + out.ok + ", first one had landed: " + !!out.already);
}
/** Did ntfy already get this alert? true, false, or null when ntfy doesn't answer. */
function landed(topic, rid, headers) {
  try {
    var r = UrlFetchApp.fetch("https://ntfy.sh/" + encodeURIComponent(topic) + "/json?poll=1&since=15m", { headers: headers || {}, muteHttpExceptions: true, timeoutSeconds: 4 });
    return r.getResponseCode() === 200 ? r.getContentText().indexOf('"sequence_id":"' + rid + '"') > -1 : null;
  } catch (x) { return null; }
}

function doGet() {
  return ContentService.createTextOutput(JSON.stringify({ ok: true, service: "djns request relay" }))
    .setMimeType(ContentService.MimeType.JSON);
}
