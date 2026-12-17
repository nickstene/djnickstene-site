/* NS Platinum home effects (17 Dec 2026): liquid-metal background behind the logo, scroll-in sections.
   The chrome-edge Book button is pure CSS in lux.css. Reduced-motion visitors get a still metal frame and no scroll-in. */
(function () {
  var H = document.documentElement, hero = document.querySelector(".lux-hero");
  if (!hero) return;
  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  H.classList.add("fx");

  /* ---------- 2. liquid-metal background (WebGL) ---------- */
  var cv = document.createElement("canvas"); cv.id = "ns-metal"; cv.setAttribute("aria-hidden", "true");
  hero.insertBefore(cv, hero.firstChild);
  var gl = cv.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
  var running = false, raf = 0, last = 0, prev = 0, gaps = [], frozen = 20, t0 = performance.now(), mouse = [0, 0], mTarget = [0, 0];
  if (gl) {
    var vs = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
    var fs = [
      "precision mediump float;uniform vec2 r;uniform float t;uniform vec2 m;",
      "float hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}",
      "float nz(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}",
      "float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*nz(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return s;}",
      "float F(vec2 p){return fb(p*1.4+vec2(t*.045,-t*.035)+.7*fb(p*1.1-vec2(t*.02,t*.03)));}",
      "void main(){vec2 uv=(gl_FragCoord.xy-.5*r)/r.y;vec2 d=m-uv;uv+=d*.10*exp(-dot(d,d)*6.);",
      "float e=.004;float dx=F(uv+vec2(e,0.))-F(uv-vec2(e,0.));float dy=F(uv+vec2(0.,e))-F(uv-vec2(0.,e));",
      "vec3 n=normalize(vec3(-dx*9.,-dy*9.,1.));vec3 rf=reflect(vec3(0.,0.,-1.),n);",
      "float b=pow(.5+.5*cos(3.2*rf.y+1.6*rf.x+t*.07),4.);float c=.04+.75*b+.18*smoothstep(.2,1.,rf.y);",
      "vec3 col=c*vec3(.86,.9,.95);gl_FragColor=vec4(col,1.);}"
    ].join("\n");
    var sh = function (type, src) { var o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); return o; };
    var pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) gl = null;
  }
  if (gl) {
    gl.useProgram(pr);
    var buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(pr, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    var uR = gl.getUniformLocation(pr, "r"), uT = gl.getUniformLocation(pr, "t"), uM = gl.getUniformLocation(pr, "m");
    var size = function () { var s = 0.55 * Math.min(devicePixelRatio || 1, 1.5); cv.width = Math.max(2, cv.clientWidth * s | 0); cv.height = Math.max(2, cv.clientHeight * s | 0); gl.viewport(0, 0, cv.width, cv.height); };
    addEventListener("resize", size); size();
    addEventListener("pointermove", function (e) { var b = cv.getBoundingClientRect(); mTarget = [(e.clientX - b.left - b.width / 2) / b.height, -(e.clientY - b.top - b.height / 2) / b.height]; }, { passive: true });
    var draw = function (now) {
      raf = 0; if (!running) return;
      if (now - last > 33) { /* about 30 frames a second is plenty for slow liquid */
        last = now; mouse[0] += (mTarget[0] - mouse[0]) * .08; mouse[1] += (mTarget[1] - mouse[1]) * .08;
        gl.uniform2f(uR, cv.width, cv.height); gl.uniform1f(uT, reduce ? frozen : (now - t0) / 1000); gl.uniform2f(uM, mouse[0], mouse[1]);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      /* safety net: if this device can't keep up, hold a still frame instead of stuttering */
      if (prev) { gaps.push(now - prev); if (gaps.length > 90) gaps.shift(); if (gaps.length === 90) { var g = gaps.slice().sort(function (a, b) { return a - b; })[45]; if (g > 45) { frozen = (now - t0) / 1000; reduce = true; } } }
      prev = now;
      if (!reduce) raf = requestAnimationFrame(draw);
    };
    var vis = true;
    new IntersectionObserver(function (es) { vis = es[0].isIntersecting; sync(); }).observe(cv);
    document.addEventListener("visibilitychange", function () { sync(); });
    var sync = function () { var want = cv.classList.contains("on") && vis && !document.hidden && H.getAttribute("data-theme") !== "light"; if (want && !running) { running = true; size(); raf = requestAnimationFrame(draw); } else if (!want) running = false; };
    /* the metal fades in once the intro has finished */
    setTimeout(function () { cv.classList.add("on"); sync(); }, H.classList.contains("ns-intro") || document.querySelector(".lux-hero h1[aria-label]") ? 6800 : 300);
    sync();
    /* the day look skips the metal; follow the switch */
    new MutationObserver(sync).observe(H, { attributes: true, attributeFilter: ["data-theme"] });
  }


  /* ---------- 4. scroll-in headings and sections ---------- */
  var rv = [].slice.call(document.querySelectorAll("main section:not(.lux-hero) > h2, main section:not(.lux-hero) > p, main section:not(.lux-hero) > ul, main section:not(.lux-hero) > blockquote, main section:not(.lux-hero) > div, main hr.rule"));
  rv.forEach(function (el) { el.classList.add("ns-rv"); });
  var io = new IntersectionObserver(function (es) { es.forEach(function (x) { if (x.isIntersecting) { x.target.classList.add("in"); io.unobserve(x.target); } }); }, { rootMargin: "0px 0px -8% 0px" });
  var resetReveal = function () { rv.forEach(function (el) { el.classList.remove("in"); io.observe(el); }); };
  resetReveal();

})();
