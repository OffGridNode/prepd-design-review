(function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;
  var PS = window.PrepdStage;

  function $(s, e) { return (e || doc).querySelector(s); }
  function $$(s, e) { return Array.prototype.slice.call((e || doc).querySelectorAll(s)); }
  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }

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
    email.addEventListener('input', function () {
      email.removeAttribute('aria-invalid');
    });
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

  /* ---------- the stage ---------- */

  var stageEl = $('#stage');
  var pinEl = $('#pin');
  var canvas = $('#gl');
  var vslot = $('#vslot');

  function fallback() {
    root.classList.remove('stage-on');
    window.__ready = true;
  }

  function supported() {
    return PS && typeof PS.createStage === 'function' && (typeof PS.supportsWebGL !== 'function' || PS.supportsWebGL());
  }

  if (!root.classList.contains('stage-on') || !supported() || !window.PREPD_GLB_B64) {
    fallback();
    return;
  }

  // Length, depth and half thickness (cm) of the closed case, from the Base and Lid position accessors in the GLB.
  function caseBox(buf) {
    var box = { l: 7.4627, s: 3.42, top: 0.465 };
    try {
      var dv = new DataView(buf);
      if (dv.getUint32(0, true) !== 0x46546c67) return box;
      var json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, dv.getUint32(12, true))));
      var acc = function (name) {
        var n = json.nodes.filter(function (x) { return x.name === name; })[0];
        return json.accessors[json.meshes[n.mesh].primitives[0].attributes.POSITION];
      };
      var b = acc('Base');
      var l = acc('Lid');
      var len = b.max[0] - b.min[0];
      var dep = b.max[2] - b.min[2];
      var th = Math.max(b.max[1], l.max[1]) - Math.min(b.min[1], l.min[1]);
      if (len > 6 && len < 9 && dep > 2.5 && dep < 4.5 && th > 0.5 && th < 1.5) {
        box.l = len; box.s = dep; box.top = th / 2;
      }
    } catch (e) {}
    return box;
  }

  var NAMES = ['Base', 'Board', 'Card', 'Plate', 'Lid'];
  // Centre of each part in the assembled case (cm), and the rig offset the engine applies.
  var C0 = {
    Base: [0, -0.25, 0],
    Board: [0.265, -0.17, 0.05],
    Card: [-2.43, -0.185, -0.185],
    Plate: [-0.03, 0.3, 0],
    Lid: [0, 0.09, 0]
  };
  var RIG = [0.27, -0.465, 0];
  // A credit card is 85.6 x 54 mm. The case envelope is read from the model; its verified size (74.63 x 34.2 mm, 9.3 mm thick) is the fallback.
  var CARD_L = 8.56;
  var CARD_S = 5.4;
  var GAP = 1.0;
  var glb = PS.decodeGlb(window.PREPD_GLB_B64);
  var BOX = caseBox(glb);
  var M = {};
  NAMES.forEach(function (n) { M[n] = [C0[n][0] - RIG[0], C0[n][1] - RIG[1], C0[n][2] - RIG[2]]; });
  // Half length along the part's long axis, and half depth, for label anchors.
  var HALF = { Base: [3.73, 1.71], Board: [3.35, 1.55], Card: [0.75, 0.55], Plate: [2.17, 1.12], Lid: [3.73, 1.71] };
  // Offset that lays each part flat on the bench.
  var REST_Y = { Base: 0, Board: -0.08, Card: -0.23, Plate: -0.72, Lid: -0.18 };
  // Offsets from the assembled position while the parts hover over the case.
  var HOV = { Base: [0, 0, 0], Board: [0, 2.8, 0], Card: [-4.6, 1.2, 0], Plate: [0, 5.3, 0], Lid: [0, 7.8, 0] };

  // Scroll progress at which things happen.
  var T = {
    t0: 0.04, s0: 0.08, tl: 0.085, tr: 0.125, ts: 0.155,
    tb: 0.245, tcd: 0.27, tc: 0.325, tp: 0.405, tlid: 0.485, tlb: 0.5, tle: 0.515,
    turn0: 0.52, turn1: 0.6, hold1: 0.68, fin0: 0.76
  };
  var TICKS = [T.ts, T.tb, T.tc, T.tp, T.tlid + 0.005];
  var TALL_EXIT0 = 0.67;
  var TALL_EXIT1 = 0.7;
  var BEATS = [0, T.t0, T.ts, T.tb, T.tc, T.tp, T.turn1 - 0.01, T.hold1, 0.78, 0.86];

  var EASE = {
    linear: function (t) { return t; },
    smooth: function (t) { return t * t * (3 - 2 * t); },
    inOut: function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; },
    out: function (t) { return 1 - Math.pow(1 - t, 3); },
    'in': function (t) { return t * t * t; }
  };

  // A channel is [[p, value, easeToReachIt], ...].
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

  function rot(v, e) {
    var x = v[0], y = v[1], z = v[2];
    var a = e[0], b = e[1], c = e[2];
    var x1 = x * Math.cos(c) - y * Math.sin(c);
    var y1 = x * Math.sin(c) + y * Math.cos(c);
    var x2 = x1 * Math.cos(b) + z * Math.sin(b);
    var z2 = -x1 * Math.sin(b) + z * Math.cos(b);
    return [x2, y1 * Math.cos(a) - z2 * Math.sin(a), y1 * Math.sin(a) + z2 * Math.cos(a)];
  }

  // The engine turns a part about the rig origin, so a turn about the part's own centre needs a shift.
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
    // On a phone the waiting card stays on screen rather than sliding in from beyond the left edge.
    if (!lay.wide && name === 'Card') h = [-3.2, h[1], h[2]];
    var c = {
      x: [[0, px], [T.s0, px], [T.ts, h[0], 'inOut']],
      z: [[0, pz], [T.s0, pz], [T.ts, h[2], 'inOut']],
      y: [[0, py], [T.t0, py], [T.tl, h[1], 'out']],
      rx: [[0, 0]],
      ry: [[0, lay.yaw], [T.t0, lay.yaw], [T.tr, 0, 'inOut']]
    };
    if (name === 'Board') {
      c.y.push([T.ts, h[1]], [T.tb, 0, 'inOut']);
    } else if (name === 'Card') {
      c.y.push([T.ts, h[1]], [T.tb, h[1]], [T.tcd, 0, 'inOut']);
      c.x.push([T.tcd, h[0]], [T.tc, 0, 'inOut']);
    } else if (name === 'Plate') {
      c.y.push([T.ts, h[1]], [T.tc, h[1]], [T.tp, 0, 'inOut']);
    } else if (name === 'Lid') {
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
    var wide = window.innerWidth >= 960;
    // Once the price strip fades, the wide layout may use the space below the slot.
    var ext = wide ? Math.max(0, H - (vr.bottom - sr.top) - 40) : 0;
    S.cy2 = S.cy + ext / 2;
    S.h2 = S.h + ext;
    var lay = { W: W, H: H, S: S, wide: wide };
    var pi = Math.PI;
    if (wide) {
      lay.yaw = pi / 2;
      lay.plan = { Base: [-9.2, 0], Board: [-4.6, 0], Card: [0, 0], Plate: [4.6, 0], Lid: [9.2, 0] };
      lay.pp = {
        plan: Math.min(S.w / 22.6, S.h / 8.4),
        hover: Math.min(S.w / 12.6, S.h2 / 10.4),
        asm: Math.min(S.w / 10.5, S.h2 / 4.8, 80),
        scale: Math.min(S.w / (BOX.l + GAP + CARD_L + 1.4), S.h2 / (CARD_S + 1.6)),
        fin: Math.min(S.w / 10, S.h2 / 4.6, 84)
      };
    } else {
      lay.yaw = 0;
      lay.plan = { Base: [-4.15, -4.5], Board: [4.15, -4.5], Card: [-4.15, 0], Plate: [4.15, 0], Lid: [0, 4.5] };
      lay.pp = {
        plan: Math.min(S.w / 16.6, S.h / 13),
        hover: Math.min(S.w / 12.6, S.h / 9.8),
        asm: Math.min(S.w / 9.2, S.h / 4.8, 46),
        scale: Math.min(S.w / (BOX.l + GAP + CARD_L + 1.2), S.h / (CARD_S + 1.6)),
        fin: Math.min(S.w / 9.2, S.h / 4.8, 46)
      };
    }
    return lay;
  }

  function buildScript(lay) {
    var N = 320;
    var pp = lay.pp;
    var S = lay.S;
    var chans = {};
    NAMES.forEach(function (n) { chans[n] = partChannels(n, lay); });

    // Case and card side by side, drawn flat from directly above on one baseline (their bottom edges), centred as a pair in the slot.
    var k = pp.scale;
    var tw = BOX.l + GAP + CARD_L;
    var uy = lay.wide ? S.cy2 : S.cy;
    var scaleX = S.cx - (tw / 2) * k + (BOX.l / 2) * k;
    var scaleY = uy + ((CARD_S - BOX.s) / 2) * k;
    lay.scale = { k: k, x: scaleX, y: scaleY, cardLeft: S.cx + (tw / 2) * k - CARD_L * k, cardTop: uy - (CARD_S / 2) * k };

    var tau = Math.PI * 2;
    var gry = [[0, 0], [T.t0, 0], [T.ts, 0.45, 'inOut'], [T.turn0, 0.45], [T.turn1, tau, 'inOut'], [T.hold1, tau], [T.fin0, tau + 0.45, 'inOut'], [1, tau + 0.62, 'linear']];
    var phi = [[0, 86], [T.t0, 86], [T.ts, 40, 'inOut'], [T.tp, 38, 'smooth'], [T.turn0, 30, 'inOut'], [0.555, 30], [T.turn1, 89, 'inOut'], [T.hold1, 89], [T.fin0, 28, 'inOut'], [1, 26, 'linear']];
    var ppcm = [[0, pp.plan], [T.t0, pp.plan], [T.ts, pp.hover, 'inOut'], [T.tp, pp.hover], [T.turn0, pp.asm, 'inOut'], [0.555, pp.asm], [T.turn1, pp.scale, 'inOut'], [T.hold1, pp.scale], [T.fin0, pp.fin, 'inOut'], [1, pp.fin]];
    // During the hold the focus plane is the lid's top face, so the case is at true scale against the card.
    var fy = [[0, -0.3], [T.t0, -0.3], [T.ts, 3.7, 'inOut'], [T.tp, 3.7], [T.turn0, 0.1, 'inOut'], [0.555, 0.1], [T.turn1, BOX.top, 'inOut'], [T.hold1, BOX.top], [T.fin0, 0.1, 'inOut'], [1, 0.1]];
    var X = [[0, S.cx], [0.5, S.cx], [T.turn1, scaleX, 'inOut'], [T.hold1, scaleX], [T.fin0, S.cx, 'inOut'], [1, S.cx]];
    var Y = lay.wide
      ? [[0, S.cy], [T.t0, S.cy], [T.ts, S.cy2, 'inOut'], [0.5, S.cy2], [T.turn1, scaleY, 'inOut'], [T.hold1, scaleY], [T.fin0, S.cy2, 'inOut'], [1, S.cy2]]
      : [[0, S.cy], [0.5, S.cy], [T.turn1, scaleY, 'inOut'], [TALL_EXIT0, scaleY], [TALL_EXIT1, -lay.H * 0.5, 'inOut'], [1, -lay.H * 0.5]];
    var shadowO = [[0, 0], [0.1, 0], [T.ts, 0.32, 'smooth'], [T.turn0, 0.32], [T.turn1, 0.12, 'inOut'], [T.hold1, 0.12], [T.fin0, 0.32, 'inOut'], [1, 0.32]];
    var floatA = [[0, 0], [T.t0, 0], [T.tl, 0.08, 'smooth'], [T.ts, 0.08], [T.tb, 0, 'smooth'], [1, 0]];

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
      script.cam.push([p].concat(camKey({ phi: ch(phi, p), ppcm: ch(ppcm, p), fy: ch(fy, p), X: ch(X, p), Y: ch(Y, p) }, lay.W, lay.H)));
      script.shadow.push([p, -0.5, 0.75, ch(shadowO, p)]);
      script.float.push([p, ch(floatA, p)]);
    }
    return script;
  }

  /* ---------- DOM that follows the stage ---------- */

  var copyEl = $('.copy');
  var capEls = $$('.cap');
  var bomEl = $('.bom');
  var rows = $$('.bom li');
  var tags = $$('.tags li');
  var marks = $('.marks');
  var scaleEl = $('#scale');
  var phone = $('#phone');
  var cnt = $('#cnt');
  var tabs = $$('#tabs button');
  var flags = {};
  var beat = -1;
  var done = -1;
  var chosen = '';
  var dead = false;

  // On phones the headline, the tallest caption and the bill of materials with its tallest row open each reserve their own height from the first frame, so nothing is covered when a row opens.
  function measure() {
    var st = stageEl.style;
    if (window.innerWidth >= 960 || !root.classList.contains('stage-on')) {
      ['--band', '--capb', '--bomH'].forEach(function (v) { st.removeProperty(v); });
      return 'wide';
    }
    var top = stageEl.getBoundingClientRect().top;
    var capb = 14 + Math.max.apply(null, capEls.map(function (c) { return c.offsetHeight; })) + 14;
    var band = Math.max(Math.ceil(copyEl.getBoundingClientRect().bottom - top + 10), capb);
    var keep = rows.map(function (r) { return r.className; });
    var bomH = 0;
    rows.forEach(function (r) {
      rows.forEach(function (o) { o.classList.remove('cur'); });
      r.classList.add('cur');
      bomH = Math.max(bomH, bomEl.offsetHeight);
    });
    rows.forEach(function (r, i) { r.className = keep[i]; });
    st.setProperty('--band', band + 'px');
    st.setProperty('--capb', capb + 'px');
    st.setProperty('--bomH', bomH + 'px');
    return [band, capb, bomH].join(',');
  }

  var sig = measure();
  var lay = layout();
  var opts = {
    glb: glb,
    script: buildScript(lay),
    refAspect: 0.2,
    maxDpr: 2,
    maxDprPhone: 1.5,
    onContextLost: function () { toStatic(); },
    theme: {
      exposure: 1.0,
      envIntensity: 1.0,
      keyIntensity: 1.1,
      rimIntensity: 0.7,
      fillIntensity: 0.25,
      studio: { bg: '#4d525c', top: '#ffffff', topI: 6, left: '#e4ecff', leftI: 9, right: '#ffffff', rightI: 6, back: '#cdd6ff', backI: 4, floor: '#9aa0aa', floorI: 2.2 },
      materials: { ASA_Black: { color: '#141416', roughness: 0.5 } }
    }
  };

  var stage;
  try {
    stage = PS.createStage(canvas, opts);
  } catch (err) {
    fallback();
    return;
  }

  function flag(name, on) {
    if (flags[name] === on) return;
    flags[name] = on;
    stageEl.setAttribute('data-' + name, on ? '1' : '0');
  }

  function setView(v) {
    phone.setAttribute('data-view', v);
    tabs.forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-s') === v)); });
  }

  tabs.forEach(function (b) {
    b.addEventListener('click', function () {
      chosen = b.getAttribute('data-s');
      setView(chosen);
    });
  });

  function placeStatic() {
    var S = lay.S;
    marks.style.left = S.x + 'px';
    marks.style.top = S.y + 'px';
    marks.style.width = S.w + 'px';
    marks.style.height = S.h + 'px';
    marks.style.setProperty('--k', lay.pp.plan.toFixed(2) + 'px');
    scaleEl.style.setProperty('--k', lay.scale.k.toFixed(2) + 'px');
    scaleEl.style.left = lay.scale.cardLeft.toFixed(1) + 'px';
    scaleEl.style.top = lay.scale.cardTop.toFixed(1) + 'px';
  }
  placeStatic();

  function beatOf(p) {
    var b = 0;
    for (var i = 1; i < BEATS.length; i++) if (p >= BEATS[i]) b = i;
    return b;
  }

  function placeTags(p) {
    var fade = clamp(1 - (p - T.t0) / 0.045, 0, 1);
    flag('tags', fade > 0);
    if (fade <= 0) return;
    marks.style.opacity = String(clamp(1 - (p - 0.06) / 0.05, 0, 1));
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

  function render(p) {
    var b = beatOf(p);
    // On phones the case leaves upward before the Wi-Fi caption and phone arrive.
    if (!lay.wide && (b === 6 || b === 7) && p >= TALL_EXIT0 && p < TALL_EXIT1) b = -1;
    if (b !== beat) {
      beat = b;
      capEls.forEach(function (el) {
        el.classList.toggle('on', +el.getAttribute('data-b') === b);
      });
      flag('hero', b === 0);
      flag('bom', b < 7);
      flag('phone', b >= 7);
      flag('tabs', b >= 9);
      flag('hl', b === 8);
      rows.forEach(function (r, i) { r.classList.toggle('cur', b >= 1 && b <= 5 && i === b - 1); });
      tags.forEach(function (t, i) { t.classList.toggle('hot', b >= 1 && b <= 5 && i === b - 1); });
      if (b < 9) setView('wifi');
      else setView(chosen || 'home');
    }
    var d = 0;
    for (var i = 0; i < TICKS.length; i++) if (p >= TICKS[i]) d = i + 1;
    if (d !== done) {
      done = d;
      rows.forEach(function (r, i) { r.classList.toggle('done', i < d); });
      cnt.textContent = String(d);
    }
    // The card is drawn only once the case has settled directly overhead, not while it is still turning.
    flag('scale', p >= T.turn1 - 0.004 && p < (lay.wide ? T.hold1 : TALL_EXIT0));
    placeTags(p);
  }

  function pinProgress() {
    var r = pinEl.getBoundingClientRect();
    var top = parseFloat(getComputedStyle(stageEl).top) || 0;
    var travel = r.height - stageEl.offsetHeight;
    return travel > 0 ? clamp((top - r.top) / travel, 0, 1) : 0;
  }

  var ticking = false;
  var lastTarget = 0;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () {
      ticking = false;
      var t = pinProgress();
      // A reload or anchor jump lands mid-sequence; show that state at once instead of easing through everything.
      if (Math.abs(t - lastTarget) > 0.4) stage.snapTo(t);
      else stage.setProgress(t);
      lastTarget = t;
    });
  }

  stage.onFrame(render);

  function toStatic() {
    if (dead) return;
    dead = true;
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', onResize);
    clearTimeout(rz);
    var madeEl = $('#made');
    var pr = pinEl.getBoundingClientRect();
    var inPin = pr.top <= 0 && pr.bottom > window.innerHeight;
    var before = madeEl ? madeEl.getBoundingClientRect().top : 0;
    root.classList.remove('stage-on');
    ['--band', '--capb', '--bomH'].forEach(function (v) { stageEl.style.removeProperty(v); });
    ['--k', 'left', 'top'].forEach(function (v) { scaleEl.style.removeProperty(v); });
    window.__ready = true;
    // The pin collapses, so keep the visitor at the same place: at the stage while inside it, at the same section below it.
    if (inPin) pinEl.scrollIntoView();
    else if (pr.bottom <= 0 && madeEl) window.scrollBy(0, madeEl.getBoundingClientRect().top - before);
    setTimeout(function () { try { stage.dispose(); } catch (e) {} }, 0);
  }

  window.addEventListener('scroll', onScroll, { passive: true });

  var rz;
  function relayout() {
    var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var big = parseFloat(getComputedStyle(root).fontSize) > 20;
    var ok = !calm && !big && window.innerHeight >= 520;
    root.classList.toggle('stage-on', ok);
    if (!ok) return;
    sig = measure();
    lay = layout();
    opts.script = buildScript(lay);
    placeStatic();
    lastTarget = pinProgress();
    stage.setProgress(lastTarget);
    beat = -1;
    done = -1;
  }
  function onResize() {
    clearTimeout(rz);
    rz = setTimeout(function () { if (!dead) relayout(); }, 120);
  }
  window.addEventListener('resize', onResize);

  if (doc.fonts && doc.fonts.ready) {
    doc.fonts.ready.then(function () {
      if (!dead && root.classList.contains('stage-on') && measure() !== sig) relayout();
    });
  }

  stage.ready.then(function () {
    if (dead) return;
    lastTarget = pinProgress();
    stage.snapTo(lastTarget);
    render(stage.progress);
    setTimeout(function () { window.__ready = true; }, 250);
  }, fallback);
})();
