(function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;

  function $(s, e) { return (e || doc).querySelector(s); }
  function $$(s, e) { return Array.prototype.slice.call((e || doc).querySelectorAll(s)); }
  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function sm(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }

  /* ---------- things that work with or without the stage ---------- */

  $$('a[data-placeholder]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      e.preventDefault();
      if (a.getAttribute('data-placeholder') === 'ready') {
        $('#ready-note').textContent = 'This link is a placeholder in the mockup.';
      }
    });
  });

  var form = $('#wl');
  var email = $('#email');
  var msg = $('#email-msg');
  if (form) {
    email.addEventListener('input', function () { email.removeAttribute('aria-invalid'); });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var v = email.value.trim();
      var ok = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
      if (!ok) {
        email.setAttribute('aria-invalid', 'true');
        msg.className = 'msg bad';
        msg.textContent = v
          ? 'That does not look like an email address. Check it and try again. It should look like you@example.com.'
          : 'Enter your email address. It should look like you@example.com.';
        email.focus();
        return;
      }
      email.removeAttribute('aria-invalid');
      msg.className = 'msg ok';
      msg.textContent = "Preview only. Nothing was sent or saved. You haven't joined the waitlist.";
    });
  }

  var stageEl = $('#stage');
  var pinEl = $('#pin');
  var canvas = $('#gl');
  var vslot = $('#vslot');
  var benchEl = $('.bench');
  var marks = $('.marks');
  var stage = null;
  var PS = null;
  var lay = null;
  var started = false;
  var userView = null;

  function pinProgress() {
    var r = pinEl.getBoundingClientRect();
    var top = parseFloat(getComputedStyle(stageEl).top) || 0;
    var travel = r.height - stageEl.offsetHeight;
    return travel > 0 ? clamp((top - r.top) / travel, 0, 1) : 0;
  }

  function live() { return root.classList.contains('stage-on'); }

  function fallback() {
    if (stage) { try { stage.dispose(); } catch (e) {} stage = null; }
    root.classList.remove('stage-on', 'gl-ready');
    root.removeAttribute('data-hero');
    root.style.removeProperty('--t');
    window.__ready = true;
  }

  /* ---------- the colour change, the header and the hero, which need no engine ---------- */

  var flags = {};
  function flag(name, on) {
    if (flags[name] === on) return;
    flags[name] = on;
    stageEl.setAttribute('data-' + name, on ? '1' : '0');
  }

  function wideNow() { return window.innerWidth >= 960; }

  function hero() {
    var W = stageEl.clientWidth;
    var H = stageEl.clientHeight;
    var wide = wideNow();
    var X = wide ? W * 0.745 : W * 0.56;
    var Y = wide ? H * 0.5 : H * 0.8;
    var k = wide ? Math.min(W / 12.4, H / 5.3) : W / 5.6;
    return { X: X, Y: Y, ppcm: k, phi: wide ? 34 : 30, yaw: wide ? 0.42 : 0.3 };
  }

  var heroPos = null;
  function paint(p) {
    if (!live()) return;
    root.setAttribute('data-hero', p < 0.1 ? '1' : '0');
    root.style.setProperty('--t', sm((p - 0.12) / 0.07).toFixed(3));
    if (!heroPos) heroPos = hero();
    var W = stageEl.clientWidth;
    var H = stageEl.clientHeight;
    var cx = heroPos.X;
    var cy = heroPos.Y;
    var far = Math.max(Math.hypot(cx, cy), Math.hypot(W - cx, cy), Math.hypot(cx, H - cy), Math.hypot(W - cx, H - cy)) + 40;
    var q = sm((p - 0.095) / 0.105);
    benchEl.style.setProperty('--cx', cx.toFixed(1) + 'px');
    benchEl.style.setProperty('--cy', cy.toFixed(1) + 'px');
    benchEl.style.setProperty('--r', (far * q).toFixed(1) + 'px');
    var mo = clamp((p - 0.12) / 0.06, 0, 1) * clamp(1 - (p - 0.23) / 0.05, 0, 1);
    marks.style.opacity = mo.toFixed(3);
    flag('marks', mo > 0);
  }

  var rafId = 0;
  function onScrollBasic() {
    if (rafId || stage) return;
    rafId = requestAnimationFrame(function () { rafId = 0; paint(pinProgress()); });
  }
  window.addEventListener('scroll', onScrollBasic, { passive: true });
  if (live()) paint(pinProgress());

  /* header: solid concrete once the pin has passed, in the static page too */

  /* ---------- the engine, loaded after first paint ---------- */

  var calmMq = window.matchMedia('(prefers-reduced-motion: reduce)');

  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = doc.createElement('script');
      s.src = src;
      s.onload = res;
      s.onerror = function () { rej(new Error('load ' + src)); };
      doc.head.appendChild(s);
    });
  }

  function begin() {
    if (started || !live() || calmMq.matches) { if (!live() || calmMq.matches) fallback(); return; }
    started = true;
    $$('.shots img').forEach(function (im) { if (im.decode) im.decode().catch(function () {}); });
    var guard = setTimeout(fallback, 8000);
    loadScript('../_shared/engine/prepd-assembly-glb.js')
      .then(function () { return loadScript('../_shared/engine/prepd-stage.js'); })
      .then(function () {
        PS = window.PrepdStage;
        if (!PS || !PS.createStage || (PS.supportsWebGL && !PS.supportsWebGL()) || !window.PREPD_GLB_B64) throw new Error('unsupported');
        run(guard);
      })
      .catch(function () { clearTimeout(guard); fallback(); });
  }

  function schedule() {
    var go = function () { begin(); };
    if (window.requestIdleCallback) window.requestIdleCallback(go, { timeout: 1200 });
    else setTimeout(go, 300);
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', schedule);
  else schedule();

  /* ---------- scene description ---------- */

  var NAMES = ['Base', 'Board', 'Card', 'Plate', 'Lid'];
  var C0 = {
    Base: [0, -0.25, 0],
    Board: [0.265, -0.17, 0.05],
    Card: [-2.43, -0.185, -0.185],
    Plate: [-0.03, 0.3, 0],
    Lid: [0, 0.09, 0]
  };
  var RIG = [0.27, -0.465, 0];
  var M = {};
  NAMES.forEach(function (n) { M[n] = [C0[n][0] - RIG[0], C0[n][1] - RIG[1], C0[n][2] - RIG[2]]; });
  var HALF = { Base: [3.73, 1.71], Board: [3.35, 1.55], Card: [0.75, 0.55], Plate: [2.17, 1.12], Lid: [3.73, 1.71] };
  var REST_Y = { Base: 0, Board: -0.08, Card: -0.23, Plate: -0.72, Lid: -0.18 };
  var HOV = { Base: [0, 0, 0], Board: [0, 2.8, 0], Card: [-4.6, 1.2, 0], Plate: [0, 5.3, 0], Lid: [0, 7.8, 0] };
  // A point on each part, in the case's own frame, for the leader line of the active part.
  var LEAD = {
    Base: [0.4, 0.2, 1.71],
    Board: [-1.4, 0.6, 1.0],
    Card: [-2.7, 0.34, 0],
    Plate: [1.0, 0.76, 0],
    Lid: [2.4, 0.93, 0.2]
  };
  var NOTE = {
    Base: 'Base, ASA plastic',
    Board: 'Board, Pi Zero 2 W',
    Card: 'Card, 128 GB microSD',
    Plate: 'Plate, aluminium',
    Lid: 'Lid, ASA plastic'
  };

  var T = {
    dep0: 0.09, depStep: 0.008, depLen: 0.06,
    t0: 0.205, s0: 0.235, tl: 0.25, tr: 0.29, ts: 0.315,
    tb: 0.39, tcd: 0.41, tc: 0.4565, tp: 0.522, tlid: 0.585, tlb: 0.6, tle: 0.612,
    slide0: 0.625, slide1: 0.68
  };
  var DEP = { Lid: 0, Plate: 1, Card: 2, Board: 3, Base: 4 };
  var TICKS = [T.ts, T.tb, T.tc, T.tp, T.tlid + 0.005];
  var BEATS = [0, 0.11, T.t0, T.ts, T.tb, T.tc, T.tp, 0.655, 0.72, 0.79];

  var EASE = {
    linear: function (t) { return t; },
    smooth: sm,
    inOut: function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; },
    out: function (t) { return 1 - Math.pow(1 - t, 3); },
    'in': function (t) { return t * t * t; }
  };

  function ch(list, p) {
    var n = list.length;
    if (p <= list[0][0]) return list[0][1];
    if (p >= list[n - 1][0]) return list[n - 1][1];
    var k = 1;
    while (k < n - 1 && list[k][0] < p) k++;
    var a = list[k - 1];
    var b = list[k];
    return a[1] + (b[1] - a[1]) * EASE[b[2] || 'smooth']((p - a[0]) / (b[0] - a[0]));
  }
  // The zoom reads as even only when it moves in log space.
  function chL(list, p) {
    return Math.exp(ch(list.map(function (e) { return [e[0], Math.log(e[1]), e[2]]; }), p));
  }

  function rot(v, e) {
    var x = v[0], y = v[1], z = v[2];
    var a = e[0], b = e[1], c = e[2];
    var x1 = x * Math.cos(c) - y * Math.sin(c);
    var y1 = x * Math.sin(c) + y * Math.cos(c);
    var x2 = x1 * Math.cos(b) + z * Math.sin(b);
    var z2 = -x1 * Math.sin(b) + z * Math.cos(b);
    return [x2, y1 * Math.cos(a) - z2 * Math.sin(a), y1 * Math.sin(a) + z2 * Math.cos(a)];
  }

  function partKey(name, dx, dy, dz, rx, ry, rz) {
    var m = M[name];
    var r = rot(m, [rx, ry, rz]);
    return [dx + m[0] - r[0], dy + m[1] - r[1], dz + m[2] - r[2], rx, ry, rz, 1, 'linear'];
  }

  function partChannels(name, lay) {
    var c0 = C0[name];
    var plan = lay.plan[name];
    var px = plan[0] - c0[0];
    var pz = plan[1] - c0[2];
    var py = REST_Y[name];
    var h = HOV[name];
    // On a narrow canvas the card hovers closer in, so it stays on screen.
    if (name === 'Card' && !lay.wide) h = [-3.4, h[1], h[2]];
    var d0 = T.dep0 + DEP[name] * T.depStep;
    var d1 = d0 + T.depLen;
    var c = {
      x: [[0, 0], [d0, 0], [d1, px, 'inOut'], [T.s0, px], [T.ts, h[0], 'inOut']],
      z: [[0, 0], [d0, 0], [d1, pz, 'inOut'], [T.s0, pz], [T.ts, h[2], 'inOut']],
      y: [[0, 0], [d0, 0], [d1, py, 'inOut'], [T.t0, py], [T.tl, h[1], 'out']],
      rx: [[0, 0]],
      ry: [[0, 0], [d0, 0], [d1, lay.yaw, 'inOut'], [T.t0, lay.yaw], [T.tr, 0, 'inOut']]
    };
    if (name === 'Board') {
      c.y.push([T.ts, h[1]], [T.tb, 0, 'inOut']);
    } else if (name === 'Card') {
      c.y.push([T.ts, h[1]], [T.tb, h[1]], [T.tcd, 0, 'inOut']);
      c.x.push([T.tcd, h[0]], [T.tc, 0, 'inOut']);
    } else if (name === 'Plate') {
      c.y.push([T.ts, h[1]], [T.tc, h[1]], [T.tp, 0, 'inOut']);
    } else if (name === 'Lid') {
      // A seat that cannot pass through the plate: down, a small rebound, then settle.
      c.y.push([T.ts, h[1]], [T.tp, h[1]], [T.tlid, 0, 'inOut'], [T.tlb, 0.14, 'out'], [T.tle, 0, 'in']);
      c.rx = [[0, 0], [T.tlid, 0], [T.tlb, -0.035, 'out'], [T.tle, 0, 'in']];
    }
    return c;
  }

  function camKey(o, W, H) {
    var phi = (o.phi * Math.PI) / 180;
    var D = H / (2 * 0.2679492 * o.ppcm);
    var a = (o.Y - H / 2) / o.ppcm;
    var b = -(o.X - W / 2) / o.ppcm;
    var tx = b;
    var ty = o.fy + a * Math.cos(phi);
    var tz = -a * Math.sin(phi);
    return [tx, ty + D * Math.sin(phi), tz + D * Math.cos(phi), tx, ty, tz, 30];
  }

  function layout() {
    var W = stageEl.clientWidth;
    var H = stageEl.clientHeight;
    var sr = stageEl.getBoundingClientRect();
    var vr = vslot.getBoundingClientRect();
    var S = { x: vr.left - sr.left, y: vr.top - sr.top, w: vr.width, h: vr.height };
    S.cx = S.x + S.w / 2;
    S.cy = S.y + S.h / 2;
    var wide = wideNow();
    var ext = wide ? Math.max(0, H - (vr.bottom - sr.top) - 30) : 0;
    S.cy2 = S.cy + ext / 2;
    S.h2 = S.h + ext;
    var lay = { W: W, H: H, S: S, wide: wide, hero: hero() };
    var pi = Math.PI;
    if (wide) {
      lay.yaw = pi / 2;
      lay.plan = { Base: [-9.2, 0], Board: [-4.6, 0], Card: [0, 0], Plate: [4.6, 0], Lid: [9.2, 0] };
      lay.pp = {
        plan: Math.min(S.w / 22.6, S.h / 8.4),
        hover: Math.min(S.w / 12.6, S.h2 / 10.4),
        asm: Math.min(S.w / 10.5, S.h2 / 4.8, 80),
        fin: Math.min(S.w / 12, S.h2 / 5.2, 70)
      };
    } else {
      lay.yaw = 0;
      lay.plan = { Base: [-4.15, -4.5], Board: [4.15, -4.5], Card: [-4.15, 0], Plate: [4.15, 0], Lid: [0, 4.5] };
      lay.pp = {
        plan: Math.min(S.w / 16.6, S.h / 13),
        hover: Math.min(S.w / 12.6, S.h / 9.8),
        asm: Math.min(S.w / 9.2, S.h / 4.8, 46),
        fin: Math.min(S.w / 9.2, S.h / 4.8, 46)
      };
    }
    return lay;
  }

  function buildScript(lay) {
    var N = 360;
    var pp = lay.pp;
    var S = lay.S;
    var he = lay.hero;
    var chans = {};
    NAMES.forEach(function (n) { chans[n] = partChannels(n, lay); });

    var finX = lay.wide ? S.x + S.w - 3.9 * pp.fin : S.cx;
    var finY = lay.wide ? S.cy2 : S.cy;
    var pb0 = T.dep0 + 0.01;
    var pb1 = 0.19;
    var gry = [[0, he.yaw], [T.dep0, he.yaw], [pb1, 0, 'inOut'], [T.t0, 0], [T.ts, 0.45, 'inOut'], [T.tle, 0.45], [T.slide1, 0.3, 'inOut'], [1, 0.3]];
    var phi = [[0, he.phi], [pb0, he.phi], [pb1, 86, 'inOut'], [T.t0, 86], [T.ts, 40, 'inOut'], [T.tp, 38], [0.575, 30, 'inOut'], [T.slide0, 30], [T.slide1, 34, 'inOut'], [1, 34]];
    var ppcm = [[0, he.ppcm], [pb0, he.ppcm], [pb1, pp.plan, 'inOut'], [T.t0, pp.plan], [T.ts, pp.hover, 'inOut'], [T.tp, pp.hover], [0.575, pp.asm, 'inOut'], [T.slide0, pp.asm], [T.slide1, pp.fin, 'inOut'], [1, pp.fin]];
    var fy = [[0, 0.45], [pb0, 0.45], [pb1, -0.3, 'inOut'], [T.t0, -0.3], [T.ts, 3.7, 'inOut'], [T.tp, 3.7], [0.575, 0.1, 'inOut'], [1, 0.1]];
    var X = lay.wide
      ? [[0, he.X], [pb0, he.X], [pb1, S.cx, 'inOut'], [T.slide0, S.cx], [T.slide1, finX, 'inOut'], [1, finX]]
      : [[0, he.X], [pb0, he.X], [pb1, S.cx, 'inOut'], [1, S.cx]];
    var Y = lay.wide
      ? [[0, he.Y], [pb0, he.Y], [pb1, S.cy, 'inOut'], [T.t0, S.cy], [T.ts, S.cy2, 'inOut'], [T.slide0, S.cy2], [T.slide1, finY, 'inOut'], [1, finY]]
      : [[0, he.Y], [pb0, he.Y], [pb1, S.cy, 'inOut'], [T.slide0, S.cy], [0.66, -lay.H * 0.6, 'inOut'], [1, -lay.H * 0.6]];
    var shadowO = [[0, 0.3], [pb0, 0.3], [pb1, 0, 'smooth'], [T.ts - 0.02, 0], [T.ts, 0.3, 'smooth'], [1, 0.3]];
    var floatA = [[0, 0.05], [T.dep0, 0.05], [pb1, 0, 'smooth'], [T.tl, 0.08, 'smooth'], [T.ts, 0.08], [T.tb, 0, 'smooth'], [T.slide1, 0], [0.72, 0.06, 'smooth'], [1, 0.06]];

    var script = { parts: {}, group: [], cam: [], shadow: [], float: [] };
    NAMES.forEach(function (n) { script.parts[n] = []; });
    for (var i = 0; i <= N; i++) {
      var p = i / N;
      NAMES.forEach(function (n) {
        var c = chans[n];
        var key = partKey(n, ch(c.x, p), ch(c.y, p), ch(c.z, p), ch(c.rx, p), ch(c.ry, p), 0);
        script.parts[n].push([p].concat(key));
      });
      script.group.push([p, 0, 0, 0, 0, ch(gry, p), 0, 1]);
      script.cam.push([p].concat(camKey({ phi: ch(phi, p), ppcm: chL(ppcm, p), fy: ch(fy, p), X: ch(X, p), Y: ch(Y, p) }, lay.W, lay.H)));
      script.shadow.push([p, -0.5, 0.75, ch(shadowO, p)]);
      script.float.push([p, ch(floatA, p)]);
    }
    return script;
  }

  /* ---------- run ---------- */

  function run(guard) {
    lay = layout();
    var opts = {
      glb: PS.decodeGlb(window.PREPD_GLB_B64),
      script: buildScript(lay),
      refAspect: 0.2,
      maxDpr: 2,
      maxDprPhone: 1.5,
      onContextLost: fallback,
      theme: {
        exposure: 1.0,
        envIntensity: 1.0,
        keyIntensity: 1.5,
        rimIntensity: 2.4,
        fillIntensity: 0.3,
        studio: { bg: '#6a6a6a', top: '#ffffff', topI: 6, left: '#ffffff', leftI: 8, right: '#ffffff', rightI: 6, back: '#ffffff', backI: 4, floor: '#b4b4b4', floorI: 2.2 },
        materials: { ASA_Black: { color: '#121214', roughness: 0.3 }, Aluminium_Brushed: { color: '#e6e9ee', roughness: 0.32 } }
      }
    };
    try {
      stage = PS.createStage(canvas, opts);
    } catch (err) {
      clearTimeout(guard);
      fallback();
      return;
    }

    var capEls = $$('.cap');
    var rows = $$('.bom li');
    var tags = $$('.tags li');
    var phone = $('#phone');
    var cnt = $('#cnt');
    var tabs = $$('#tabs button');
    var lead = $('#lead');
    var ll = $('#ll');
    var ld = $('#ld');
    var lbl = $('#lbl');
    var lbn = $('#lbn');
    var lbt = $('#lbt');
    var beat = -1;
    var done = -1;
    var cur = '';

    function setView(v) {
      cur = v;
      phone.setAttribute('data-view', v);
      tabs.forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-s') === v)); });
    }
    tabs.forEach(function (b) {
      b.addEventListener('click', function () {
        userView = b.getAttribute('data-s');
        setView(userView);
      });
    });

    function placeStatic() {
      var S = lay.S;
      marks.style.left = S.x + 'px';
      marks.style.top = S.y + 'px';
      marks.style.width = S.w + 'px';
      marks.style.height = S.h + 'px';
      marks.style.setProperty('--k', lay.pp.plan.toFixed(2) + 'px');
    }
    placeStatic();

    function beatOf(p) {
      var b = 0;
      for (var i = 1; i < BEATS.length; i++) if (p >= BEATS[i]) b = i;
      return b;
    }

    function placeTags(p) {
      var fade = clamp((p - 0.165) / 0.025, 0, 1) * clamp(1 - (p - 0.215) / 0.04, 0, 1);
      flag('tags', fade > 0);
      if (fade <= 0) return;
      tags.forEach(function (li, i) {
        var n = NAMES[i];
        var m = M[n];
        var a = lay.wide ? [m[0] - HALF[n][0], m[1], m[2]] : [m[0], m[1], m[2] + HALF[n][1]];
        var pt = stage.project(n, a);
        if (!pt) return;
        li.style.opacity = String(fade);
        li.style.transform = 'translate(' + pt.x.toFixed(1) + 'px,' + (pt.y + 6).toFixed(1) + 'px) translateX(-50%)';
      });
    }

    function placeLead(b, p) {
      var on = false;
      // Wait until the plan-view part tags have faded so two labels never sit on the same part.
      if (b >= 2 && b <= 6 && (b > 2 || p >= 0.255)) {
        var i = b - 2;
        var n = NAMES[i];
        var pr = stage.project(n, LEAD[n]);
        if (pr && pr.visible) {
          var S = lay.S;
          var w = lbl.offsetWidth;
          var h = lbl.offsetHeight;
          var lx = clamp(pr.x + (lay.wide ? 54 : 28), S.x, S.x + S.w - w);
          var ly = clamp(pr.y - (lay.wide ? 78 : 64) - h, S.y - 8, S.y + S.h - h);
          var ex = clamp(pr.x, lx, lx + w);
          var ey = clamp(pr.y, ly, ly + h);
          lbl.style.transform = 'translate(' + lx.toFixed(1) + 'px,' + ly.toFixed(1) + 'px)';
          ll.setAttribute('x1', pr.x.toFixed(1)); ll.setAttribute('y1', pr.y.toFixed(1));
          ll.setAttribute('x2', ex.toFixed(1)); ll.setAttribute('y2', ey.toFixed(1));
          ld.setAttribute('cx', pr.x.toFixed(1)); ld.setAttribute('cy', pr.y.toFixed(1));
          lbn.textContent = '0' + (i + 1);
          lbt.textContent = NOTE[n];
          on = true;
        }
      }
      flag('lead', on);
    }

    function render(p) {
      paint(p);
      var b = beatOf(p);
      if (b !== beat) {
        beat = b;
        capEls.forEach(function (el) { el.classList.toggle('on', +el.getAttribute('data-b') === b); });
        flag('bom', b >= 2 && b < 7);
        flag('phone', b >= 7);
        flag('tabs', b >= 9);
        flag('hl', b === 8);
        rows.forEach(function (r, i) { r.classList.toggle('cur', b >= 2 && b <= 6 && i === b - 2); });
        tags.forEach(function (t, i) { t.classList.toggle('hot', b >= 2 && b <= 6 && i === b - 2); });
        if (b >= 9) setView(userView || 'home');
        else setView('wifi');
      }
      var d = 0;
      for (var i = 0; i < TICKS.length; i++) if (p >= TICKS[i]) d = i + 1;
      if (d !== done) {
        done = d;
        rows.forEach(function (r, i) { r.classList.toggle('done', i < d); });
        cnt.textContent = String(d);
      }
      flag('chip', (lay.wide || b <= 1) && p < 0.985);
      placeTags(p);
      placeLead(b, p);
    }

    var lastTarget = 0;
    var ticking = false;
    function onScroll() {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () {
        ticking = false;
        if (!stage) return;
        var t = pinProgress();
        if (Math.abs(t - lastTarget) > 0.4) {
          stage.snapTo(t);
          // The stage stops drawing while the pin is offscreen, so after a jump (skip link, End) set the page state here. Otherwise render() owns it, with the eased progress.
          paint(t);
        } else stage.setProgress(t);
        lastTarget = t;
      });
    }

    stage.onFrame(render);
    window.addEventListener('scroll', onScroll, { passive: true });

    var rz;
    window.addEventListener('resize', function () {
      clearTimeout(rz);
      rz = setTimeout(function () {
        if (!stage) return;
        var big = parseFloat(getComputedStyle(root).fontSize) > 20;
        if (calmMq.matches || big || window.innerHeight < 520) { fallback(); return; }
        heroPos = null;
        lay = layout();
        opts.script = buildScript(lay);
        placeStatic();
        lastTarget = pinProgress();
        stage.setProgress(lastTarget);
        beat = -1;
        done = -1;
        flags.chip = undefined;
      }, 120);
    });

    stage.ready.then(function () {
      clearTimeout(guard);
      lastTarget = pinProgress();
      stage.snapTo(lastTarget);
      render(lastTarget);
      root.classList.add('gl-ready');
      setTimeout(function () { window.__ready = true; }, 400);
    }, function () { clearTimeout(guard); fallback(); });
  }

  if (!live()) window.__ready = true;
})();
