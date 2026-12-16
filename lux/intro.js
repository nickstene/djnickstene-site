/* NS Monogram intro for the home page (NS Platinum).
   Plays once per visit: the outline traces in, the platinum fills (stems, then the
   diagonal and the S from both ends), light crosses the metal, then the name settles.
   Skipped for reduced motion. A tap, key or scroll finishes it at once. */
(function () {
  var H = document.documentElement;
  if (!H.classList.contains("ns-intro")) return;
  var hero = document.querySelector(".lux-hero"), mk = hero && hero.querySelector(".mk");
  if (!mk) { H.classList.remove("ns-intro"); return; }
  try { sessionStorage.setItem("ns-intro", "1"); } catch (e) {}
  var q = function (s) { return mk.querySelector(s); }, qa = function (s) { return mk.querySelectorAll(s); };
  var cl = function (x) { return Math.max(0, Math.min(1, x)); }, seg = function (t, a, b) { return cl((t - a) / (b - a)); };
  var io = function (x) { return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }, oc = function (x) { return 1 - Math.pow(1 - x, 3); };
  var h1 = hero.querySelector("h1"), hair = hero.querySelector(".hair"), est = hero.querySelector(".est");
  var rest = [].slice.call(hero.querySelectorAll(".years, .tag, .based, .lux-cta"));
  /* split the name into letters for the glide; put the plain text back when the intro ends */
  /* each word keeps its own line setup (side by side on a computer, stacked on a phone);
     its letters glide toward that line's centre */
  var name = h1.textContent, orig = h1.innerHTML, chars = [];
  h1.setAttribute("aria-label", name);
  var lines = [].slice.call(h1.querySelectorAll(".w")); if (!lines.length) lines = [h1];
  var lineOf = function (w) { return lines.length > 1 && getComputedStyle(w).display === "block"; };
  var stacked = lineOf(lines[0]), all = [];
  lines.forEach(function (w) {
    var txt = w.textContent; w.textContent = "";
    txt.split("").forEach(function (ch) { var c = document.createElement("span"); c.textContent = ch; c.setAttribute("aria-hidden", "true"); c.style.cssText = "display:inline-block;white-space:pre;will-change:transform"; w.appendChild(c); all.push({ c: c, w: w }); });
  });
  /* offset of each letter from its row's centre, in letter slots. Stacked: each word is its own row.
     Side by side: one row, where the space between the words takes a slot too. */
  if (stacked) lines.forEach(function (w) { var row = all.filter(function (a) { return a.w === w; }), m = (row.length - 1) / 2; row.forEach(function (a, i) { chars.push({ c: a.c, off: i - m }); }); });
  else { var slot = 0, prev = null, slots = all.map(function (a) { if (prev && a.w !== prev) slot++; prev = a.w; return slot++; }), m2 = (slot - 1) / 2; all.forEach(function (a, i) { chars.push({ c: a.c, off: slots[i] - m2 }); }); }
  var END = 7.0, t0 = null, done = false, memo = new Map();
  /* write an attribute or style only when its value changes, so finished and waiting parts cost nothing per frame */
  function sa(el, k, v) { var m = memo.get(el); if (!m) memo.set(el, m = {}); if (m[k] === v) return; m[k] = v; el.setAttribute(k, v); }
  function ss(el, k, v) { var m = memo.get(el); if (!m) memo.set(el, m = {}); v = String(v); if (m["s" + k] === v) return; m["s" + k] = v; el.style[k] = v; }
  function ends(el, p) { sa(el, "stroke-dashoffset", "0"); sa(el, "stroke-dasharray", (p / 2).toFixed(4) + " " + (1 - p).toFixed(4) + " " + (p / 2).toFixed(4) + " 0"); }
  function frame(t) {
    var draw = function (c, p) { [].forEach.call(qa(c), function (e) { sa(e, "stroke-dashoffset", (1 - p).toFixed(4)); }); };
    draw(".ol", io(seg(t, .25, 1.15))); draw(".od", io(seg(t, .85, 1.65))); draw(".os", io(seg(t, 1.25, 2.45)));
    sa(q(".ghost"), "opacity", (1 - seg(t, 4.3, 5.0)).toFixed(3));
    draw(".dl", io(seg(t, 2.5, 3.15))); draw(".dr", io(seg(t, 2.65, 3.3)));
    ends(q(".dd"), io(seg(t, 3.15, 3.85))); ends(q(".ds"), io(seg(t, 3.6, 4.7)));
    var s = seg(t, 4.9, 6.0), sw = q(".sweep");
    sa(sw, "transform", "translate(" + (-260 + 520 * io(s)).toFixed(1) + " 0)"); sa(sw, "opacity", s > 0 && s < 1 ? ".75" : "0");
    /* the name settles in: each letter glides toward the centre (looks like the spacing tightening,
       but moved with transforms, so it never snaps to whole pixels) */
    var n = oc(seg(t, 5.2, 6.4));
    ss(h1, "opacity", n.toFixed(3));
    chars.forEach(function (a) { ss(a.c, "transform", "translate3d(" + (a.off * 0.2 * (1 - n)).toFixed(4) + "em,0,0)"); });
    ss(hair, "width", (44 * oc(seg(t, 5.6, 6.5))).toFixed(1) + "px");
    ss(est, "opacity", oc(seg(t, 5.9, 6.7)).toFixed(3));
    var r = oc(seg(t, 6.1, 7.0));
    rest.forEach(function (el) { ss(el, "opacity", r.toFixed(3)); ss(el, "transform", "translateY(" + (8 * (1 - r)).toFixed(1) + "px)"); });
  }
  function finish() {
    if (done) return; done = true; frame(END);
    [h1, hair, est].concat(rest).forEach(function (el) { el.style.cssText = ""; });
    h1.innerHTML = orig; h1.removeAttribute("aria-label");
    ["keydown", "wheel", "touchstart", "pointerdown"].forEach(function (e) { removeEventListener(e, finish, true); });
  }
  function tick(now) { if (done) return; if (t0 === null) t0 = now; var t = (now - t0) / 1000; if (t >= END) return finish(); frame(t); requestAnimationFrame(tick); }
  frame(0); H.classList.remove("ns-intro");
  ["keydown", "wheel", "touchstart", "pointerdown"].forEach(function (e) { addEventListener(e, finish, { capture: true, passive: true }); });
  var go = function () { requestAnimationFrame(function () { requestAnimationFrame(tick); }); };
  (document.fonts && document.fonts.load ? Promise.race([Promise.all([document.fonts.load("400 1em Michroma"), document.fonts.ready]), new Promise(function (r) { setTimeout(r, 3000); })]).catch(function () {}) : Promise.resolve()).then(go);
})();
