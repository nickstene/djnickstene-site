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
    var r = UrlFetchApp.fetch("https://ntfy.sh/", opts);
    out.ok = r.getResponseCode() === 200;
    out.status = r.getResponseCode();
  } catch (err) {
    out.error = String(err && err.message || err);
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return ContentService.createTextOutput(JSON.stringify({ ok: true, service: "djns request relay" }))
    .setMimeType(ContentService.MimeType.JSON);
}
