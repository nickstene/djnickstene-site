/* Site theme (NS Platinum): night by default, sun/moon switch for the day look, Back goes home. */
/* Dark mode for djnickstene.com.
   Follows the visitor's phone/computer setting until they tap the sun/moon button;
   then their choice is remembered on this device. Loaded in <head> so there's no white flash. */
(function () {
  var KEY = "djns-theme";
  var root = document.documentElement;
  var mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  function saved() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function current() { return saved() || "dark"; } /* NS Platinum: night look by default; the switch gives the day look */
  function apply(t) {
    root.setAttribute("data-theme", t);
    var b = document.getElementById("themeToggle");
    if (b) b.setAttribute("aria-checked", t === "dark" ? "true" : "false");
  }
  var SUN = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></svg>';
  var MOON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11z"/></svg>';

  apply(current());
  if (mq && mq.addEventListener) mq.addEventListener("change", function () { if (!saved()) apply(current()); });

  function addButton() {
    if (document.getElementById("themeToggle")) return;
    var b = document.createElement("button");
    b.id = "themeToggle"; b.type = "button"; b.className = "theme-switch";
    b.setAttribute("role", "switch"); b.setAttribute("aria-label", "Dark mode");
    b.innerHTML = '<span class="ts-icon ts-sun">' + SUN + '</span><span class="ts-icon ts-moon">' + MOON + '</span><span class="ts-knob"></span>';
    b.addEventListener("click", function () {
      var next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
      try { localStorage.setItem(KEY, next); } catch (e) {}
      apply(next);
    });
    // In the top bar where a page has one (home, book); otherwise top-right corner of the page.
    var nav = document.querySelector("header.top nav");
    if (nav) { b.classList.add("in-nav"); nav.appendChild(b); }
    else { b.classList.add("corner"); document.body.appendChild(b); }
    apply(current());
  }
  function watchTop() {
    var h = document.querySelector("header.top"); if (!h) return;
    var on = function () { h.classList.toggle("stuck", window.scrollY > 4); };
    window.addEventListener("scroll", on, { passive: true }); on();
  }
  // "← Back" on pages without the top bar (tip, request, plan, and any page added later).
  // Goes back if the visitor came from this site; otherwise to the home page.
  function addBack() {
    if (document.querySelector("header.top") || document.getElementById("backLink") || location.pathname === "/") return;
    var a = document.createElement("a");
    a.id = "backLink"; a.className = "back-link"; a.href = "/";
    a.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg><span>Back</span>';
    a.setAttribute("aria-label", "Back");
    a.addEventListener("click", function (e) {
      var fromHere = false;
      try { fromHere = document.referrer && new URL(document.referrer).origin === location.origin; } catch (x) {}
      if (fromHere && history.length > 1) { e.preventDefault(); history.back(); }
    });
    document.body.appendChild(a);
  }
  function start() { addButton(); addBack(); watchTop(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
