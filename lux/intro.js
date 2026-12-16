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
  var END = 7.0, t0 = null, done = false;
  function ends(el, p) { el.setAttribute("stroke-dashoffset", "0"); el.setAttribute("stroke-dasharray", (p / 2).toFixed(4) + " " + (1 - p).toFixed(4) + " " + (p / 2).toFixed(4) + " 0"); }
  function frame(t) {
    var draw = function (c, p) { [].forEach.call(qa(c), function (e) { e.setAttribute("stroke-dashoffset", (1 - p).toFixed(4)); }); };
    draw(".ol", io(seg(t, .25, 1.15))); draw(".od", io(seg(t, .85, 1.65))); draw(".os", io(seg(t, 1.25, 2.45)));
    q(".ghost").setAttribute("opacity", (1 - seg(t, 4.3, 5.0)).toFixed(3));
    draw(".dl", io(seg(t, 2.5, 3.15))); draw(".dr", io(seg(t, 2.65, 3.3)));
    ends(q(".dd"), io(seg(t, 3.15, 3.85))); ends(q(".ds"), io(seg(t, 3.6, 4.7)));
    var s = seg(t, 4.9, 6.0), sw = q(".sweep");
    sw.setAttribute("transform", "translate(" + (-260 + 520 * io(s)).toFixed(1) + " 0)"); sw.setAttribute("opacity", s > 0 && s < 1 ? .75 : 0);
    var n = oc(seg(t, 5.2, 6.4)), ls = (0.52 - 0.2 * n).toFixed(3) + "em";
    h1.style.opacity = n; h1.style.letterSpacing = ls; h1.style.paddingLeft = ls;
    hair.style.width = (44 * oc(seg(t, 5.6, 6.5))).toFixed(1) + "px";
    est.style.opacity = oc(seg(t, 5.9, 6.7));
    var r = oc(seg(t, 6.1, 7.0));
    rest.forEach(function (el) { el.style.opacity = r; el.style.transform = "translateY(" + (8 * (1 - r)).toFixed(1) + "px)"; });
  }
  function finish() {
    if (done) return; done = true; frame(END);
    [h1, hair, est].concat(rest).forEach(function (el) { el.style.cssText = ""; });
    ["keydown", "wheel", "touchstart", "pointerdown"].forEach(function (e) { removeEventListener(e, finish, true); });
  }
  function tick(now) { if (done) return; if (t0 === null) t0 = now; var t = (now - t0) / 1000; if (t >= END) return finish(); frame(t); requestAnimationFrame(tick); }
  frame(0); H.classList.remove("ns-intro");
  ["keydown", "wheel", "touchstart", "pointerdown"].forEach(function (e) { addEventListener(e, finish, { capture: true, passive: true }); });
  var go = function () { requestAnimationFrame(tick); };
  (document.fonts && document.fonts.ready ? Promise.race([document.fonts.ready, new Promise(function (r) { setTimeout(r, 800); })]) : Promise.resolve()).then(go);
})();
