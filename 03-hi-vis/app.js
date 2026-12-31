/* PREPD, direction 03: hi-vis. Scroll choreography, phone moment, form. */
(() => {
  'use strict';

  const doc = document.documentElement;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const win = (p, a, b) => clamp((p - a) / (b - a), 0, 1);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // The credit card (ISO/IEC 7810 ID-1), in cm. The case's own size is read from the 3D model below.
  const CARD_CM = [8.56, 5.4];
  // The engine pivots the case about this point.
  const CASE_CENTER = [-0.27, 0.465, 0];
  const BOX_FALLBACK = { x0: -4.0027, x1: 3.46, z0: -1.71, z1: 1.71 };

  // Union of every part's position bounds in the GLB, so the drawn card stays in true ratio to the model.
  function caseBounds(buf) {
    try {
      const jl = new DataView(buf).getUint32(12, true);
      const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl)));
      const b = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
      json.nodes.forEach((n) => {
        const t = n.translation || [0, 0, 0];
        json.meshes[n.mesh].primitives.forEach((pr) => {
          const acc = json.accessors[pr.attributes.POSITION];
          b.x0 = Math.min(b.x0, acc.min[0] + t[0]);
          b.x1 = Math.max(b.x1, acc.max[0] + t[0]);
          b.z0 = Math.min(b.z0, acc.min[2] + t[2]);
          b.z1 = Math.max(b.z1, acc.max[2] + t[2]);
        });
      });
      if (Object.values(b).every(Number.isFinite) && b.x1 > b.x0 && b.z1 > b.z0) return b;
    } catch (err) {
      /* fall through to the verified numbers */
    }
    return BOX_FALLBACK;
  }

  /* ---------- Links that are placeholders in this preview ---------- */
  $$('a[href="#"]').forEach((a) => a.addEventListener('click', (e) => e.preventDefault()));

  /* ---------- Waitlist form (preview only) ---------- */
  (() => {
    const form = $('#waitlist');
    if (!form) return;
    const input = $('#email');
    const msg = $('#email-msg');
    const re = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    const say = (text, kind) => {
      msg.textContent = text;
      msg.className = 'wl__msg' + (kind ? ' is-' + kind : '');
    };
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = input.value.trim();
      if (!v) {
        input.setAttribute('aria-invalid', 'true');
        say('Enter your email address to join the waitlist.', 'err');
        input.focus();
      } else if (!re.test(v)) {
        input.setAttribute('aria-invalid', 'true');
        say('That does not look like an email address. It should read like name@example.com.', 'err');
        input.focus();
      } else {
        input.removeAttribute('aria-invalid');
        say("Preview only. Nothing was sent or saved. You haven't joined the waitlist.", 'ok');
      }
    });
    input.addEventListener('input', () => {
      if (input.getAttribute('aria-invalid')) {
        input.removeAttribute('aria-invalid');
        say('', '');
      }
    });
  })();

  /* ---------- The phone moment: the step that crosses mid-screen picks the screen ---------- */
  (() => {
    const handset = $('#handset');
    const steps = $$('.pstep');
    if (!handset || !steps.length || !('IntersectionObserver' in window)) return;
    const screens = $$('.scr', handset);

    // Decode the screenshots before they are needed, and never reveal a screen whose image is not ready.
    const decoded = new Map();
    const decodeShot = (img) => {
      if (!decoded.has(img)) {
        img.loading = 'eager';
        decoded.set(img, img.decode ? img.decode().catch(() => {}) : Promise.resolve());
      }
      return decoded.get(img);
    };
    const shots = $$('.scr--shot img', handset);
    const section = $('#phone');
    if (section) {
      const warm = new IntersectionObserver((entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        shots.forEach(decodeShot);
        warm.disconnect();
      }, { rootMargin: '150% 0px' });
      warm.observe(section);
    }

    let wanted = handset.dataset.state;
    let shown = wanted;
    let z = 1;
    let clearTimer = 0;
    const reveal = (state) => {
      if (state !== wanted || state === shown) return;
      const target = screens.find((s) => s.dataset.for === state);
      if (!target) return;
      screens.forEach((s) => {
        if (s.classList.contains('is-on')) {
          s.classList.remove('is-on');
          s.classList.add('is-prev');
        }
      });
      target.classList.remove('is-prev');
      target.style.zIndex = String(++z);
      target.classList.add('is-on');
      shown = state;
      handset.dataset.state = state;
      // The leaving screen stays whole underneath until the new one has covered it.
      clearTimeout(clearTimer);
      clearTimer = setTimeout(() => screens.forEach((s) => s.classList.remove('is-prev')), 700);
    };
    const show = (state) => {
      if (wanted === state) return;
      wanted = state;
      const target = screens.find((s) => s.dataset.for === state);
      const img = target && $('img', target);
      if (img) decodeShot(img).then(() => reveal(state));
      else reveal(state);
    };
    const stick = $('.phone__stick');
    const narrow = window.matchMedia('(max-width: 719px)');
    let io;
    const watch = () => {
      if (io) io.disconnect();
      // On phones the handset band covers the top of the viewport, so the trigger line sits just below it.
      let margin = '-42% 0px -42% 0px';
      if (narrow.matches && stick) {
        const top = Math.round(stick.getBoundingClientRect().height) + 24;
        margin = `-${top}px 0px -${Math.max(0, window.innerHeight - top - 64)}px 0px`;
      }
      io = new IntersectionObserver(
        (entries) => entries.forEach((e) => e.isIntersecting && show(e.target.dataset.state)),
        { rootMargin: margin, threshold: 0 },
      );
      steps.forEach((s) => io.observe(s));
    };
    watch();
    window.addEventListener('resize', watch);
  })();

  /* ---------- The pinned 3D sequence ---------- */
  const pin = $('#pin');
  const canvas = $('#c');
  const backLayer = $('#typeBack');
  const S = window.PrepdStage;
  if (reduced || !pin || !canvas || !backLayer || !S || !window.PREPD_GLB_B64 || !S.supportsWebGL()) {
    window.__ready = true;
    return;
  }

  doc.classList.add('is-live');

  // The second copy of the headline sits in front of the canvas and shows only the words marked .f.
  const front = backLayer.cloneNode(true);
  front.classList.add('type--front');
  front.removeAttribute('id');
  front.setAttribute('aria-hidden', 'true');
  front.setAttribute('inert', '');
  $$('[id]', front).forEach((n) => n.removeAttribute('id'));
  $$('a, button, input', front).forEach((n) => n.setAttribute('tabindex', '-1'));
  backLayer.after(front);

  const reg = {};
  const frontEls = $$('[data-a]', front);
  $$('[data-a]', backLayer).forEach((el, i) => {
    const key = el.dataset.a + (el.dataset.row !== undefined ? el.dataset.row : '');
    reg[key] = { els: [el, frontEls[i]], last: {} };
  });
  const setVar = (key, name, v) => {
    const r = reg[key];
    v = Math.round(v * 1000) / 1000;
    if (r.last[name] === v) return;
    r.last[name] = v;
    r.els.forEach((e) => e.style.setProperty(name, v));
  };
  const setCls = (key, cls, on) => {
    const r = reg[key];
    if (r.last[cls] === on) return;
    r.last[cls] = on;
    r.els.forEach((e) => e.classList.toggle(cls, on));
  };

  /* Timeline. Every number is a share of the pin's scroll. */
  const T = {
    macro: 0.05, // hold the macro
    pull: [0.05, 0.115], // fast pull-back, 'back' ease
    heroOut: [0.088, 0.126],
    partsIn: [0.114, 0.15],
    base: [0.1, 0.17],
    board: [0.17, 0.235],
    cardDrop: [0.2, 0.245],
    cardSlide: [0.245, 0.31],
    plate: [0.31, 0.375],
    lid: [0.385, 0.45],
    lidClick: [0.45, 0.47],
    push: [0.385, 0.48], // camera pushes in on the whole case
    whole: [0.455, 0.495],
    shrink: [0.53, 0.72],
    partsOut: [0.52, 0.565],
    scaleIn: [0.61, 0.68],
    cardDraw: [0.73, 0.79],
  };
  const ROW_START = [0.125, 0.185, 0.25, 0.325, 0.395];
  const ROW_LEN = 0.034;
  const SWAP = 0.024; // phone rows: the outgoing and incoming names swap over the same scroll, so one is always on screen
  const PHONE_WHOLE = 0.458;

  // Exploded offsets in cm.
  const OFF = { base: -2.6, board: 1.9, plate: 3.6, lid: 5.4, cardX: -5.4 };
  const SEAT_LID = 0.22; // the 'back' ease overshoots by 5%, so it ends just above the seat and a short 'in' clicks it home
  const SEAT_PLATE = 0.12;

  const phoneMQ = window.matchMedia('(max-width: 719px)');
  const script = { parts: {}, group: [], cam: [], shadow: [], float: [] };
  let box = BOX_FALLBACK;
  const lay = { gap: 1 };
  // Phone macro: the case is pushed down until it clears the sentence under the headline, however tall the screen is.
  const macro = { dy: 0, dirty: true, tries: 0 };

  function camKey(p, look, az, el, dist, fov, sx, sy, aspect, ease) {
    const ce = Math.cos(el);
    const vx = ce * Math.sin(az);
    const vy = Math.sin(el);
    const vz = ce * Math.cos(az);
    let rx = vz;
    let rz = -vx;
    const rl = Math.hypot(rx, rz) || 1;
    rx /= rl;
    rz /= rl;
    const fx = -vx;
    const fy = -vy;
    const fz = -vz;
    const ux = -rz * fy;
    const uy = rz * fx - rx * fz;
    const uz = rx * fy;
    const H = 2 * dist * Math.tan((fov * Math.PI) / 360);
    const W = H * aspect;
    const lx = look[0] - rx * sx * W - ux * sy * H;
    const ly = look[1] - uy * sy * H;
    const lz = look[2] - rz * sx * W - uz * sy * H;
    const key = [0, lx + dist * vx, ly + dist * vy, lz + dist * vz, lx, ly, lz, fov];
    if (ease) key.push(ease);
    return key;
  }

  function build() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    const a = w / h;
    const ph = clamp((1.25 - a) / 0.6, 0, 1); // 0 on a landscape screen, 1 on a phone
    const fov = 30;
    const tn = 2 * Math.tan((fov * Math.PI) / 360);
    const fit = (wCm, dMin) => Math.max(dMin, wCm / (tn * a)); // distance that keeps wCm across the screen

    const mSx = lerp(0.33, 0, ph);
    const mSy = lerp(-0.02, -0.3, ph) - macro.dy;
    const rSx = lerp(0.16, 0.05, ph);
    const rSy = lerp(-0.02, 0.1, ph);
    // On a phone the card must land clear of the base's ear wall (world x -4.0), so it drops in view.
    const cardX = lerp(OFF.cardX, -2.1, ph);

    const mk = (p, look, az, el, d, f, sx, sy, e) => {
      const k = camKey(p, look, az, el, d, f, sx, sy, a, e);
      k[0] = p;
      return k;
    };

    // The scale beat: flat from directly above, with the case and a credit card side by side on one baseline.
    // The card is placed from the GLB's own bounds, so the ratio is the model's (74.63 : 85.6 long edge).
    const ohFov = 8;
    const ohD = 68;
    const K = h / 2 / Math.tan((ohFov * Math.PI) / 360); // px per cm at 1 cm distance
    const gap = lerp(1, 0.75, ph);
    lay.gap = gap;
    const pairW = box.x1 + gap + CARD_CM[0] - box.x0;
    const cr = canvas.getBoundingClientRect();
    const capEl = $('.scale__cap', backLayer);
    const offerEl = $('#offer');
    const scaleEl = $('.scale', backLayer);
    const capBottom = capEl ? capEl.getBoundingClientRect().bottom - cr.top : h * 0.4;
    const offerTop = offerEl ? offerEl.getBoundingClientRect().top - cr.top : h * 0.88;
    const gutPx = scaleEl ? scaleEl.getBoundingClientRect().left - cr.left : 24;
    const bandTop = capBottom + h * 0.035;
    const bandBot = Math.max(bandTop + 60, offerTop - h * 0.035);
    const u = Math.max(4, Math.min((bandBot - bandTop) / CARD_CM[1], (w - 2 * gutPx) / pairW)); // px per cm on screen
    const sEnd = clamp((u * ohD) / (K - 0.465 * u), 0.12, 1.4); // the ground plane sits 0.465 s below the pivot
    const kG = u / sEnd; // px per world cm at the ground plane
    const Cx = w / 2;
    const Cy = (bandTop + bandBot) / 2;
    const xc = (box.x0 + box.x1 + gap + CARD_CM[0]) / 2;
    const zc = box.z1 - CARD_CM[1] / 2;
    const gTx = (Cx - w / 2) / kG - sEnd * (xc - CASE_CENTER[0]);
    const gTz = (Cy - h / 2) / kG - sEnd * zc;

    const dMacro = fit(lerp(3.9, 3.2, ph), 6.2);
    const dWide = fit(lerp(11.5, 12, ph), 21);
    const dWhole = fit(11, 14.8);

    script.cam = [
      mk(0, [0.8, 5.6, 0], 0.58, 0.5, dMacro, fov, mSx, mSy),
      mk(T.macro, [0.8, 5.6, 0], 0.6, 0.5, dMacro, fov, mSx, mSy, 'linear'),
      mk(T.pull[1], [-0.2, 1.4, 0], 0.3, 0.42, dWide, fov, rSx, rSy, 'back'),
      mk(T.push[0], [0, 1.9, 0], -0.12, 0.4, dWide * 0.97, fov, rSx, rSy, 'linear'),
      mk(T.push[1], [0, 0.1, 0], -0.34, 0.52, dWhole, fov, lerp(0.15, 0, ph), lerp(-0.02, -0.04, ph), 'inOut'),
      mk(0.52, [0, 0.1, 0], -0.34, 0.52, dWhole, fov, lerp(0.15, 0, ph), lerp(-0.02, -0.04, ph), 'linear'),
      mk(T.shrink[1], [0, 0, 0], 0, 1.552, ohD, ohFov, 0, 0, 'inOut'),
    ];

    script.group = [
      [0, 0, 0, 0, 0, 0, 0, 1],
      [0.52, 0, 0, 0, 0, 0, 0, 1],
      [T.shrink[1], gTx, 0, gTz, 0, 0, 0, sEnd, 'inOut'],
    ];

    const P = script.parts;
    const key = (p, x, y, z, rx, ry, rz, e) => {
      const k = [p, x, y, z, rx, ry, rz, 1];
      if (e) k.push(e);
      return k;
    };
    P.Base = [
      key(0, 0, OFF.base, 0, -0.3, 0.55, 0),
      key(T.base[0], 0, OFF.base, 0, -0.3, 0.55, 0, 'linear'),
      key(T.base[1], 0, 0, 0, 0, 0, 0, 'back'),
    ];
    P.Board = [
      key(0, 0, OFF.board, 0, 0, 0.9, 0),
      key(T.board[0], 0, OFF.board, 0, 0, 0.9, 0, 'linear'),
      key(T.board[1], 0, 0, 0, 0, 0, 0, 'back'),
    ];
    // The card waits off to the left of the frame until the headline has left, then comes in as the board settles.
    const cardWait = cardX - lerp(11, 4, ph);
    P.Card = [
      key(0, cardWait, OFF.board, 0, 0, 0, 0),
      key(0.125, cardWait, OFF.board, 0, 0, 0, 0, 'linear'),
      key(T.cardDrop[0], cardX, OFF.board, 0, 0, 0, 0, 'out'),
      key(T.cardDrop[1], cardX, 0, 0, 0, 0, 0, 'inOut'),
      key(T.cardSlide[1], 0, 0, 0, 0, 0, 0, 'out'),
    ];
    P.Plate = [
      key(0, 0, OFF.plate, 0, 0, -0.8, 0),
      key(T.plate[0], 0, OFF.plate, 0, 0, -0.8, 0, 'linear'),
      key(T.plate[1], 0, SEAT_PLATE, 0, 0, 0, 0, 'back'),
      key(T.plate[1] + 0.014, 0, 0, 0, 0, 0, 0, 'in'),
    ];
    P.Lid = [
      key(0, 0, OFF.lid, 0, 0, -0.7, 0),
      key(T.lid[0], 0, OFF.lid, 0, 0, -0.7, 0, 'linear'),
      key(T.lid[1], 0, SEAT_LID, 0, 0, 0, 0, 'back'),
      key(T.lidClick[1], 0, 0, 0, 0, 0, 0, 'in'),
    ];

    const sh = (s) => -0.5 * s;
    script.shadow = [
      [0, sh(1), 0.62, 0],
      [0.15, sh(1), 0.62, 0],
      [0.2, sh(1), 0.62, 0.24],
      [0.52, sh(1), 0.62, 0.26],
      [T.shrink[1], sh(sEnd), 0.62 * sEnd, 0.26],
    ];
    script.float = [
      [0, 0.1],
      [0.38, 0.1],
      [0.47, 0],
    ];
  }

  const theme = {
    rim: '#fff4e6',
    exposure: 1.05,
    keyIntensity: 2.5,
    rimIntensity: 5,
    materials: {
      ASA_Black: { color: '#202020', roughness: 0.22 },
      Aluminium_Brushed: { roughness: 0.32 },
    },
    studio: {
      bg: '#909090',
      left: '#ffffff',
      right: '#ffffff',
      back: '#fff4e6',
      floor: '#dddddd',
      topI: 7,
      leftI: 12,
      rightI: 9,
      backI: 8,
      floorI: 1.6,
    },
  };

  let stage;
  let dead = false;
  const teardown = () => {
    if (dead) return;
    dead = true;
    doc.classList.remove('is-live');
    front.remove();
    if (stage && stage.dispose) stage.dispose();
    window.__ready = true;
  };
  try {
    const glb = S.decodeGlb(window.PREPD_GLB_B64);
    box = caseBounds(glb);
    build();
    stage = S.createStage(canvas, { glb, script, theme, refAspect: 0.1, onContextLost: teardown });
  } catch (err) {
    teardown();
    return;
  }
  window.__stage = stage;

  // From the scale beat on, the pointer parallax would tilt the "flat from above" view, so the engine stops hearing the pointer.
  let flat = false;
  window.addEventListener(
    'pointermove',
    (e) => {
      if (flat && e.isTrusted) e.stopImmediatePropagation();
    },
    { capture: true },
  );
  const setFlat = (on) => {
    if (on === flat) return;
    flat = on;
    if (on) window.dispatchEvent(new MouseEvent('pointermove', { clientX: window.innerWidth / 2, clientY: window.innerHeight / 2 }));
  };

  /* ---------- DOM that follows the same progress ---------- */
  const leaders = $('#leaders');
  const leaderLine = $('.leader', leaders);
  const leaderDot = $('.leader__dot', leaders);
  const cardEl = $('#card', backLayer);
  const LEAD = [
    ['Base', [0.4, 0.2, 1.71]],
    ['Board', [-1.4, 0.6, 1.0]],
    ['Card', [-2.7, 0.34, 0]],
    ['Plate', [1.0, 0.76, 0]],
    ['Lid', [-1.2, 0.93, 0.5]],
  ];
  const rowWords = $$('.row .w', backLayer);
  let leadStart = [];
  let rail = 0;
  let stageBox = { left: 0, top: 0 };

  function measure() {
    const sb = $('#stage').getBoundingClientRect();
    stageBox = { left: sb.left, top: sb.top };
    leadStart = rowWords.map((w) => {
      const r = w.getBoundingClientRect();
      return { x: r.right - sb.left, y: r.top - sb.top + r.height * 0.5 };
    });
    rail = Math.max(0, ...$$('.row .cap', backLayer).map((c) => c.getBoundingClientRect().right - sb.left)) + 28;
  }

  let intro = 0;
  let introStart = 0;
  const vars = { heroIn: 0 };

  function onFrame(p) {
    const phone = phoneMQ.matches;

    if (phone && macro.dirty && p < T.macro) {
      const lede = $('.lede', backLayer);
      const cr = canvas.getBoundingClientRect();
      let top = Infinity;
      for (const x of [box.x0, box.x1])
        for (const y of [0.18, 0.93])
          for (const z of [-1.71, 1.71]) {
            const pr = stage.project('Lid', [x, y, z]);
            if (pr && pr.visible) top = Math.min(top, pr.y);
          }
      if (lede && isFinite(top)) {
        const d = lede.getBoundingClientRect().bottom - cr.top + cr.height * 0.03 - top;
        if (Math.abs(d) < 4 || macro.tries >= 6) {
          macro.dirty = false;
        } else {
          macro.dy = clamp(macro.dy + d / cr.height, 0, 0.3);
          macro.tries++;
          build();
        }
      }
    }

    // hero
    if (introStart && intro < 1) intro = clamp((performance.now() - introStart) / 1100, 0, 1);
    const ie = 1 - Math.pow(1 - intro, 3);
    setVar('hero', '--in', ie);
    setVar('hero', '--out', win(p, T.heroOut[0], T.heroOut[1]));
    // On a phone the 'back' ease brings the case up behind the sentence early, so the sentence leaves first.
    setVar('lede', '--out', phone ? win(p, 0.028, 0.05) : win(p, T.heroOut[0], T.heroOut[1]));

    // parts ladder
    setVar('parts', '--in', win(p, T.partsIn[0], T.partsIn[1]));
    const pOut = win(p, T.partsOut[0], T.partsOut[1]);
    setVar('parts', '--out', pOut);
    let active = -1;
    for (let i = 0; i < 5; i++) {
      const s = ROW_START[i];
      const nxt = i < 4 ? ROW_START[i + 1] : T.partsOut[0];
      const rin = win(p, s, s + (phone ? SWAP : ROW_LEN));
      let rout = pOut;
      if (phone) {
        const at = i < 4 ? nxt : PHONE_WHOLE;
        rout = Math.max(rout, win(p, at, at + SWAP));
      }
      setVar('row' + i, '--in', rin);
      setVar('row' + i, '--out', rout);
      setCls('row' + i, 'is-done', p >= nxt - 0.002 && !phone ? true : false);
      if (p >= s && p < nxt) active = i;
    }
    setVar('whole', '--in', phone ? win(p, PHONE_WHOLE, PHONE_WHOLE + SWAP) : win(p, T.whole[0], T.whole[1]));
    setVar('whole', '--out', pOut);

    // scale beat
    setVar('scale', '--in', win(p, T.scaleIn[0], T.scaleIn[1]));

    // leader from the active row to its part: out of the word, along the rail past the captions, then to the part
    leaders.style.visibility = 'hidden';
    if (active >= 0 && !phone && leadStart[active] && p < T.partsOut[0]) {
      const [name, local] = LEAD[active];
      const pr = stage.project(name, local);
      const st = leadStart[active];
      if (pr && pr.visible) {
        const t = win(p, ROW_START[active] + ROW_LEN * 0.6, ROW_START[active] + ROW_LEN * 1.6);
        const pts = [[st.x + 14, st.y]];
        if (rail > pts[0][0] && rail < pr.x - 40) pts.push([rail, st.y]);
        pts.push([pr.x, pr.y]);
        let total = 0;
        for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        let left = total * t;
        const out = [pts[0]];
        for (let i = 1; i < pts.length && left > 0; i++) {
          const seg = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
          const k = Math.min(1, left / (seg || 1));
          out.push([lerp(pts[i - 1][0], pts[i][0], k), lerp(pts[i - 1][1], pts[i][1], k)]);
          left -= seg;
        }
        leaderLine.setAttribute('points', out.map((q) => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' '));
        leaderDot.setAttribute('cx', pr.x.toFixed(1));
        leaderDot.setAttribute('cy', pr.y.toFixed(1));
        leaderDot.style.opacity = t >= 1 ? 1 : 0;
        if (t > 0) leaders.style.visibility = 'visible';
      }
    }

    // the credit card: its corners come from the case's own ground plane, so it stays in the model's ratio
    setFlat(p > 0.58);
    if (p > T.scaleIn[0]) {
      const g = lay.gap;
      const x0 = box.x1 + g;
      const x1 = x0 + CARD_CM[0];
      const z1 = box.z1;
      const z0 = z1 - CARD_CM[1];
      const tl = stage.project('Base', [x0, 0, z0]);
      const tr = stage.project('Base', [x1, 0, z0]);
      const br = stage.project('Base', [x1, 0, z1]);
      if (tl && tr && br) {
        const w = Math.hypot(tr.x - tl.x, tr.y - tl.y);
        const h = (w * CARD_CM[1]) / CARD_CM[0];
        const ang = Math.atan2(tr.y - tl.y, tr.x - tl.x);
        cardEl.style.width = w.toFixed(1) + 'px';
        cardEl.style.left = ((tl.x + br.x) / 2 - w / 2).toFixed(1) + 'px';
        cardEl.style.top = ((tl.y + br.y) / 2 - h / 2).toFixed(1) + 'px';
        cardEl.style.transform = ang ? 'rotate(' + ang.toFixed(4) + 'rad)' : '';
      }
      const c1 = win(p, T.cardDraw[0], T.cardDraw[1]);
      setVar('gauge', '--c', c1);
      setCls('gauge', 'is-on', c1 > 0);
    } else {
      setVar('gauge', '--c', 0);
      setCls('gauge', 'is-on', false);
    }
  }

  stage.onFrame(onFrame);
  S.bindScroll(stage, pin);
  stage.snapTo(S.pinProgress(pin));

  let raf = 0;
  window.addEventListener('resize', () => {
    if (dead) return;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      Object.assign(macro, { dy: 0, dirty: true, tries: 0 });
      build();
      measure();
    });
  });
  // The scale beat is laid out from the slab's measured size, so it is rebuilt once the display fonts are in.
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      if (dead) return;
      Object.assign(macro, { dy: 0, dirty: true, tries: 0 });
      build();
      measure();
    });
  }

  stage.ready.then(
    () => {
      measure();
      introStart = performance.now();
      if (reduced) intro = 1;
      window.__ready = true;
    },
    () => teardown(),
  );
})();
