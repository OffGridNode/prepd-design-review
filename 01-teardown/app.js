/* PREPD, direction 01 Teardown.
   Classic script, no network. The pinned sequence is driven by the shared stage
   (window.PrepdStage). Everything else on the page works without it. */
(function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;
  var NS = 'http:' + '//www.w3.org/2000/svg';

  function $(s, c) { return (c || doc).querySelector(s); }
  function $$(s, c) { return Array.prototype.slice.call((c || doc).querySelectorAll(s)); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function ramp(a, b, x) { return clamp((x - a) / (b - a), 0, 1); }
  function smooth(a, b, x) { var t = ramp(a, b, x); return t * t * (3 - 2 * t); }
  function lerp(a, b, t) { return a + (b - a) * t; }

  /* ---------- always on: the waitlist form and mock links ---------- */

  function initForm() {
    var form = $('#wait');
    var email = $('#email');
    var msg = $('#email-msg');
    if (!form || !email || !msg) return;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var v = email.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) {
        email.setAttribute('aria-invalid', 'true');
        msg.textContent = v
          ? 'That email address looks incomplete. It needs an @ and a domain, like name@example.com.'
          : 'Enter your email address to join the waitlist.';
        email.focus();
        return;
      }
      email.removeAttribute('aria-invalid');
      msg.textContent = "Preview only. Nothing was sent or saved. You haven't joined the waitlist.";
    });
    email.addEventListener('input', function () {
      if (email.getAttribute('aria-invalid')) {
        email.removeAttribute('aria-invalid');
        msg.textContent = '';
      }
    });
  }

  function initMockLinks() {
    $$('a[data-mock]').forEach(function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        var near = a.closest('.ready-copy');
        var out = near ? $('.fine', near) : $('#foot-live');
        if (out) out.textContent = 'Preview only. This link does not open anything yet.';
      });
    });
  }

  initForm();
  initMockLinks();

  /* ---------- the pinned sequence ---------- */

  function fallBack() {
    root.classList.remove('motion');
    root.classList.add('static');
    window.__ready = true;
  }

  if (root.classList.contains('motion')) {
    try {
      initMotion();
    } catch (err) {
      fallBack();
    }
  } else {
    window.__ready = true;
  }

  function initMotion() {
    var P = window.PrepdStage;
    if (!P || !window.PREPD_GLB_B64) throw new Error('stage missing');

    // Decode the four screenshots now, so no frame waits on an image later.
    $$('.phone > img').forEach(function (img) {
      if (img.decode) img.decode().catch(function () {});
    });

    var pin = $('#pin');
    var stick = $('.stick', pin);
    var canvas = $('#stage');
    var svg = $('#leaders');
    var hero = $('#hero');
    var cue = $('#cue');
    var build = $('#build');
    var buildN = $('#build-n');
    var buildName = $('#build-name');
    var buildLine = $('#build-line');
    var meters = $$('.meter i', build);
    var turn = $('#turn');
    var phones = $('#phones');
    var labelEls = {};
    $$('#parts li').forEach(function (li) { labelEls[li.getAttribute('data-part')] = li; });
    var callEls = {};
    $$('#calls li').forEach(function (li) { callEls[li.getAttribute('data-call')] = li; });
    var frames = ['ph-find', 'ph-on', 'ph-home', 'ph-emergency', 'ph-explore', 'ph-calm'].map(function (id) { return $('#' + id); });
    var firstCap = $('figcaption', frames[0]);
    var frameCaps = frames.map(function (f) { return $('figcaption', f); });
    var frameO0 = 1;

    var FOV = 30;
    var BEATS = [
      { part: 'Base', n: '01', s: 0.12, e: 0.21, line: 'The printed ASA base holds everything else.' },
      { part: 'Board', n: '02', s: 0.22, e: 0.31, line: 'The Raspberry Pi Zero 2 W makes the Wi-Fi and serves the library.' },
      { part: 'Card', n: '03', s: 0.32, e: 0.43, line: 'The 128 GB microSD card slides in. It holds the whole library.' },
      { part: 'Plate', n: '04', s: 0.43, e: 0.52, line: 'An aluminium plate, slotted like a dog tag, sits under the lid window.' },
      { part: 'Lid', n: '05', s: 0.52, e: 0.62, line: 'The lid closes it. Assembled in British Columbia.' }
    ];
    // Where each leader line starts: a point on the part, in assembled GLB cm.
    var ANCHORS = {
      Lid: [3.3, 0.55, 0.5],
      Plate: [1.8, 0.77, 0.6],
      Card: [-1.95, 0.28, 0.36],
      Board: [3.3, 0.3, 1.1],
      Base: [3.4, 0.2, 1.0]
    };
    var CALLS = {
      window: { part: 'Lid', at: [-0.3, 0.93, 0], a: 0.64 },
      usb: { part: 'Lid', at: [1.5, 0.54, 1.71], a: 0.685 },
      key: { part: 'Lid', at: [-3.58, 0.93, -1.18], a: 0.73 }
    };
    var FRAMES = [
      { id: 'ph-find', a: 0.79, b: 0.855 },
      { id: 'ph-on', a: 0.855, b: 0.895 },
      { id: 'ph-home', a: 0.895, b: 0.93 },
      { id: 'ph-emergency', a: 0.93, b: 0.957 },
      { id: 'ph-explore', a: 0.957, b: 0.98 },
      { id: 'ph-calm', a: 0.98, b: 9 }
    ];

    // A neutral studio: no green anywhere in the light, so black plastic stays
    // black, aluminium stays silver and the board is the only green on the object.
    var THEME = {
      exposure: 1.2,
      envIntensity: 1.7,
      key: '#ffffff',
      keyIntensity: 1.7,
      rim: '#e9e4d6',
      rimIntensity: 3.2,
      fill: '#ffffff',
      fillIntensity: 0.14,
      studio: { bg: '#232528', top: '#ffffff', topI: 12, left: '#f3f0e8', leftI: 18, right: '#ffffff', rightI: 12, back: '#f3f0e8', backI: 7, floor: '#2a2c2f', floorI: 1.3 },
      materials: {
        ASA_Black: { color: '#1a1b20', roughness: 0.42 },
        Aluminium_Brushed: { color: '#c3c6cc', roughness: 0.34 },
        FR4_Green: { color: '#0f6e30', roughness: 0.4 }
      }
    };

    var W = 0;
    var H = 0;
    var tall = false;
    var refAspect = 1.6;

    var labelH = {};
    var lw = 250;

    function measure() {
      W = stick.clientWidth || innerWidth;
      H = stick.clientHeight || innerHeight;
      tall = root.getAttribute('data-layout') === 'tall';
      var lx = tall ? 0.6 * W : 0.685 * W;
      lw = Math.max(120, Math.min(260, W - lx - (tall ? 14 : 40)));
      Object.keys(labelEls).forEach(function (k) {
        labelEls[k].style.setProperty('--lw', lw + 'px');
        labelH[k] = labelEls[k].offsetHeight || 48;
      });
    }

    function effTan() {
      var base = Math.tan((FOV * Math.PI) / 360);
      var aspect = W / H;
      if (aspect < refAspect) return Math.min(base * (refAspect / aspect), 2.2);
      return base;
    }

    // A scene state in screen terms: ppc is pixels per cm at the case, yc the
    // height (cm) that sits dx, dy pixels from the screen centre.
    function view(p, st) {
      var el = (st.el * Math.PI) / 180;
      var D = H / (2 * st.ppc) / effTan();
      var ly = st.yc + st.dy / (st.ppc * Math.cos(el));
      return {
        cam: [p, 0, ly + D * Math.sin(el), D * Math.cos(el), 0, ly, 0, FOV],
        group: [p, st.dx / st.ppc, 0, 0, 0, st.ry, 0, 1]
      };
    }

    function partKeys(k) {
      function key(p, x, y, z, ry, ease) {
        var a = [p, x, y, z, 0, ry || 0, 0, 1];
        if (ease) a.push(ease);
        return a;
      }
      return {
        Base: [key(0, 0, k.base, 0, 0.22), key(0.12, 0, k.base, 0, 0.22, 'linear'), key(0.21, 0, 0, 0, 0, 'smooth')],
        Board: [key(0, 0, k.board, 0, -0.16), key(0.22, 0, k.board, 0, -0.16, 'linear'), key(0.31, 0, 0, 0, 0, 'smooth')],
        Card: [
          key(0, k.cardX, k.cardY, 0, 0),
          key(0.32, k.cardX, k.cardY, 0, 0, 'linear'),
          key(0.365, k.cardX, 0, 0, 0, 'inOut'),
          key(0.43, 0, 0, 0, 0, 'out')
        ],
        Plate: [key(0, 0, k.plate, 0, 0.2), key(0.43, 0, k.plate, 0, 0.2, 'linear'), key(0.52, 0, 0, 0, 0, 'smooth')],
        Lid: [
          key(0, 0, k.lid, 0, -0.14),
          key(0.52, 0, k.lid, 0, -0.14, 'linear'),
          key(0.6, 0, -0.22, 0, 0, 'smooth'),
          key(0.625, 0, 0, 0, 0, 'smooth')
        ]
      };
    }

    function buildScript() {
      var s;
      if (tall) {
        var u = W;
        s = [
          { p: 0, ppc: 0.062 * u, el: 15, yc: 3.4, dx: -0.19 * u, dy: 0.05 * H, ry: -0.55 },
          { p: 0.12, ppc: 0.062 * u, el: 15, yc: 3.4, dx: -0.19 * u, dy: 0.05 * H, ry: -0.45 },
          { p: 0.32, ppc: 0.064 * u, el: 16, yc: 3.0, dx: -0.17 * u, dy: 0.04 * H, ry: -0.3 },
          { p: 0.52, ppc: 0.068 * u, el: 18, yc: 2.2, dx: -0.1 * u, dy: 0.03 * H, ry: -0.15 },
          { p: 0.62, ppc: 0.082 * u, el: 22, yc: 0, dx: 0, dy: 0.03 * H, ry: -0.4 },
          { p: 0.7, ppc: 0.086 * u, el: 26, yc: 0, dx: 0, dy: 0.03 * H, ry: 0.05 },
          { p: 0.78, ppc: 0.086 * u, el: 26, yc: 0, dx: 0, dy: 0.03 * H, ry: 0.5 },
          { p: 0.84, ppc: 0.054 * u, el: 24, yc: 0, dx: -0.23 * u, dy: -0.34 * H, ry: 0.35 },
          { p: 1, ppc: 0.054 * u, el: 24, yc: 0, dx: -0.23 * u, dy: -0.34 * H, ry: 0.2 }
        ];
      } else {
        var h = H / 900;
        s = [
          { p: 0, ppc: 56 * h, el: 15, yc: 3.4, dx: 0.02 * W, dy: 0.016 * H, ry: -0.55 },
          { p: 0.12, ppc: 56 * h, el: 15, yc: 3.4, dx: 0.02 * W, dy: 0.016 * H, ry: -0.45 },
          { p: 0.32, ppc: 58 * h, el: 16, yc: 3.2, dx: 0.02 * W, dy: 0.016 * H, ry: -0.3 },
          { p: 0.52, ppc: 62 * h, el: 18, yc: 3.0, dx: 0.015 * W, dy: 0.016 * H, ry: -0.15 },
          { p: 0.625, ppc: 92 * h, el: 22, yc: 0.2, dx: 0, dy: 0.03 * H, ry: -0.4 },
          { p: 0.7, ppc: 98 * h, el: 26, yc: 0.2, dx: 0, dy: 0.03 * H, ry: 0.05 },
          { p: 0.78, ppc: 98 * h, el: 26, yc: 0.2, dx: 0, dy: 0.03 * H, ry: 0.5 },
          { p: 0.84, ppc: 56 * h, el: 24, yc: 0.2, dx: -0.3 * W, dy: 0.02 * H, ry: 0.35 },
          { p: 1, ppc: 56 * h, el: 24, yc: 0.2, dx: -0.3 * W, dy: 0.02 * H, ry: 0.2 }
        ];
      }
      var cam = [];
      var group = [];
      s.forEach(function (st) {
        var v = view(st.p, st);
        cam.push(v.cam);
        group.push(v.group);
      });
      var k = tall
        ? { base: -1.1, board: 1.5, cardX: -1.5, cardY: 3.0, plate: 4.2, lid: 6.9 }
        : { base: -1.2, board: 1.55, cardX: -2.6, cardY: 3.0, plate: 4.3, lid: 7.05 };
      return {
        parts: partKeys(k),
        group: group,
        cam: cam,
        shadow: [[0, -0.5, 8, 0], [1, -0.5, 8, 0]],
        float: [[0, 0.16], [0.12, 0.16], [0.2, 0]]
      };
    }

    measure();
    refAspect = Math.min(1.6, W / H);
    var opts = {
      glb: P.decodeGlb(window.PREPD_GLB_B64),
      script: buildScript(),
      theme: THEME,
      refAspect: refAspect,
      maxDpr: 2,
      maxDprPhone: 1.5,
      onContextLost: fallBack
    };
    var stage = P.createStage(canvas, opts);

    /* leader lines */
    var leads = {};
    function makeLead(key) {
      var g = doc.createElementNS(NS, 'g');
      var path = doc.createElementNS(NS, 'path');
      path.setAttribute('class', 'lead-line');
      var ring = doc.createElementNS(NS, 'circle');
      ring.setAttribute('class', 'lead-ring');
      ring.setAttribute('r', '7');
      var dot = doc.createElementNS(NS, 'circle');
      dot.setAttribute('class', 'lead-dot');
      dot.setAttribute('r', '3');
      g.appendChild(path);
      g.appendChild(ring);
      g.appendChild(dot);
      g.style.opacity = '0';
      svg.appendChild(g);
      leads[key] = { g: g, path: path, ring: ring, dot: dot };
    }
    Object.keys(ANCHORS).forEach(makeLead);
    Object.keys(CALLS).forEach(makeLead);

    function setLead(key, ax, ay, ex, ey, lx, ly, draw, dotO) {
      var L = leads[key];
      var len = Math.hypot(ex - ax, ey - ay) + Math.hypot(lx - ex, ly - ey);
      L.path.setAttribute('d', 'M' + ax.toFixed(1) + ' ' + ay.toFixed(1) + 'L' + ex.toFixed(1) + ' ' + ey.toFixed(1) + 'L' + lx.toFixed(1) + ' ' + ly.toFixed(1));
      L.path.style.strokeDasharray = len.toFixed(1);
      L.path.style.strokeDashoffset = ((1 - draw) * len).toFixed(1);
      L.ring.setAttribute('cx', ax.toFixed(1));
      L.ring.setAttribute('cy', ay.toFixed(1));
      L.dot.setAttribute('cx', ax.toFixed(1));
      L.dot.setAttribute('cy', ay.toFixed(1));
      L.ring.style.opacity = (0.5 * dotO).toFixed(3);
      L.dot.style.opacity = dotO.toFixed(3);
      L.g.style.opacity = '1';
    }

    function showOnly(el, o) {
      el.style.opacity = o.toFixed(3);
      el.style.visibility = o < 0.01 ? 'hidden' : 'visible';
    }

    var lastIdx = -1;
    var glowX = -99;
    var glowY = -99;
    var stageWrap = $('.stage-wrap', pin);

    function drawLabels(p, ctxW, ctxH) {
      var lx = tall ? 0.6 * ctxW : 0.685 * ctxW;
      var items = [];
      BEATS.forEach(function (b) {
        var peel = ramp(b.s - 0.004, b.s + 0.024, p);
        var el = labelEls[b.part];
        var L = leads[b.part];
        if (peel >= 1) {
          el.style.visibility = 'hidden';
          L.g.style.opacity = '0';
          return;
        }
        var a = stage.project(b.part, ANCHORS[b.part]);
        if (!a || !a.visible) {
          el.style.visibility = 'hidden';
          L.g.style.opacity = '0';
          return;
        }
        items.push({ b: b, el: el, a: a, y: a.y, h: labelH[b.part], peel: peel });
      });
      items.sort(function (m, n) { return m.y - n.y; });
      for (var pass = 0; pass < 8; pass++) {
        for (var i = 1; i < items.length; i++) {
          var d = items[i - 1].h + 14 - (items[i].y - items[i - 1].y);
          if (d > 0) {
            items[i - 1].y -= d / 2;
            items[i].y += d / 2;
          }
        }
      }
      items.forEach(function (it) {
        var pe = it.peel;
        var ly = it.y;
        var el = it.el;
        el.style.visibility = 'visible';
        el.style.opacity = (1 - smooth(0, 0.7, pe)).toFixed(3);
        el.style.transform = 'translate3d(' + (lx + pe * 14).toFixed(1) + 'px,' + (ly - 15).toFixed(1) + 'px,0)';
        var ex = lx - 20;
        setLead(it.b.part, it.a.x, it.a.y, ex, ly, lx - 6, ly, 1 - ramp(0, 0.8, pe), 1 - smooth(0.6, 1, pe));
      });
    }

    function drawCalls(p, o) {
      var len = tall ? 70 : 118;
      var dirs = tall
        ? { window: [0.35, -1], usb: [0.2, 1], key: [-0.5, -1] }
        : { window: [0.45, -1], usb: [1, 0.55], key: [-1, -0.75] };
      Object.keys(CALLS).forEach(function (k) {
        var c = CALLS[k];
        var el = callEls[k];
        var L = leads[k];
        var vis = ramp(c.a, c.a + 0.02, p) * o;
        if (vis < 0.01) {
          el.style.visibility = 'hidden';
          L.g.style.opacity = '0';
          return;
        }
        var a = stage.project(c.part, c.at);
        if (!a) return;
        var d = dirs[k];
        var m = Math.hypot(d[0], d[1]);
        var ex = a.x + (d[0] / m) * len;
        var ey = a.y + (d[1] / m) * len;
        var w = el.offsetWidth || 160;
        var bx;
        var tx;
        if (d[0] > 0.2) {
          bx = ex + 8;
          el.style.textAlign = 'left';
        } else if (d[0] < -0.2) {
          bx = ex - 8 - w;
          el.style.textAlign = 'right';
        } else {
          bx = ex - w / 2;
          el.style.textAlign = 'center';
        }
        bx = clamp(bx, 12, W - w - 12);
        var h = el.offsetHeight || 20;
        var by = d[1] < 0 ? ey - h - 4 : Math.abs(d[0]) / m <= 0.2 ? ey + 8 : ey - 6;
        tx = d[0] > 0.2 ? ex + 6 : d[0] < -0.2 ? ex - 6 : ex;
        el.style.visibility = 'visible';
        el.style.opacity = vis.toFixed(3);
        el.style.transform = 'translate3d(' + bx.toFixed(1) + 'px,' + by.toFixed(1) + 'px,0)';
        setLead(k, a.x, a.y, ex, ey, tx, ey, ramp(c.a, c.a + 0.03, p), 1);
        L.g.style.opacity = vis.toFixed(3);
      });
    }

    function update(p) {
      // Light behind the case follows the case
      var c = stage.project('Base', [-0.27, 0.3, 0]);
      if (c) {
        var gx = clamp((c.x / W) * 100, 0, 100);
        var gy = clamp((c.y / H) * 100, 0, 100);
        if (Math.abs(gx - glowX) > 0.4 || Math.abs(gy - glowY) > 0.4) {
          glowX = gx;
          glowY = gy;
          stageWrap.style.setProperty('--gx', gx.toFixed(1) + '%');
          stageWrap.style.setProperty('--gy', gy.toFixed(1) + '%');
        }
      }

      // First screen
      var heroO = 1 - ramp(0.055, 0.105, p);
      showOnly(hero, heroO);
      if (heroO < 0.01) hero.setAttribute('inert', '');
      else hero.removeAttribute('inert');
      showOnly(cue, 1 - ramp(0, 0.03, p));

      // Labels, building caption
      drawLabels(p, W, H);
      var buildO = ramp(0.11, 0.128, p) * (1 - ramp(0.615, 0.642, p));
      showOnly(build, buildO);
      var idx = -1;
      BEATS.forEach(function (b, i) { if (p >= b.s - 0.0005) idx = i; });
      if (idx !== lastIdx && idx >= 0) {
        lastIdx = idx;
        buildN.textContent = BEATS[idx].n;
        buildName.textContent = BEATS[idx].part;
        buildLine.textContent = BEATS[idx].line;
        [buildN, buildName, buildLine].forEach(function (n) {
          n.classList.remove('tick');
          void n.offsetWidth;
          n.classList.add('tick');
        });
      } else if (idx < 0) {
        lastIdx = -1;
      }
      meters.forEach(function (m, i) {
        m.style.setProperty('--f', ramp(BEATS[i].s, BEATS[i].e, p).toFixed(3));
      });

      // The turn
      var turnO = ramp(0.625, 0.65, p) * (1 - ramp(0.76, 0.79, p));
      showOnly(turn, turnO > 0 ? 1 : 0);
      var line = $('.turn-line', turn);
      line.style.opacity = turnO.toFixed(3);
      drawCalls(p, 1 - ramp(0.76, 0.79, p));

      // The phone
      // The phone arrives fully formed: a short fade, then it settles upward.
      // The PREPD row lands after that, so there is never a dim, half-empty phone.
      var phO = ramp(0.79, 0.803, p);
      showOnly(phones, phO);
      phones.style.transform = 'translate3d(0,' + ((1 - smooth(0.79, 0.83, p)) * 28).toFixed(1) + 'px,0)';
      FRAMES.forEach(function (f, i) {
        var o = ramp(f.a - 0.006, f.a + 0.006, p) * (1 - ramp(f.b - 0.006, f.b + 0.006, p));
        if (i === 0) o = 1 - ramp(f.b - 0.006, f.b + 0.006, p);
        showOnly(frames[i], o);
        // Captions share one spot, so they dip out before the next one comes in.
        if (i > 0 && frameCaps[i]) frameCaps[i].style.opacity = Math.max(0, 2 * o - 1).toFixed(3);
        else if (i === 0) frameO0 = Math.max(0, 2 * o - 1);
      });
      frames[0].style.setProperty('--a', smooth(0.808, 0.832, p).toFixed(3));
      firstCap.style.opacity = (ramp(0.822, 0.842, p) * frameO0).toFixed(3);
    }

    stage.onFrame(update);
    P.bindScroll(stage, pin, null);

    var resizeT = 0;
    window.addEventListener('resize', function () {
      clearTimeout(resizeT);
      resizeT = setTimeout(function () {
        root.setAttribute('data-layout', innerWidth < 820 || innerWidth / innerHeight < 0.85 ? 'tall' : 'wide');
        measure();
        opts.script = buildScript();
        update(stage.progress);
      }, 120);
    });

    stage.ready.then(function () {
      if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(function () { measure(); });
      stage.snapTo(P.pinProgress(pin));
      update(stage.progress);
      window.__stage = stage;
      requestAnimationFrame(function () {
        requestAnimationFrame(function () { window.__ready = true; });
      });
    }, fallBack);
  }
})();
