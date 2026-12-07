/* Nuru Adé — portfolio. Hand-written, no dependencies. */
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const DPR = Math.min(window.devicePixelRatio || 1, 2);

  const PAPER = '#EDE9E1';
  const INK = '#121110';
  const ACCENT = '#2F2BFF';

  /* ───────────── Maths helpers: ordered dithering + value noise ───────────── */
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16);

  function hash(x, y) {
    let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function noise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  const fbm = (x, y) => noise(x, y) * 0.55 + noise(x * 2.1, y * 2.1) * 0.3 + noise(x * 4.3, y * 4.3) * 0.15;

  function mix(hexA, hexB, t) {
    const a = parseInt(hexA.slice(1), 16), b = parseInt(hexB.slice(1), 16);
    const r = Math.round(lerp(a >> 16, b >> 16, t));
    const g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, t));
    const bl = Math.round(lerp(a & 255, b & 255, t));
    return `rgb(${r},${g},${bl})`;
  }

  function fitCanvas(canvas) {
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
    canvas.width = Math.round(w * DPR);
    canvas.height = Math.round(h * DPR);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    return { ctx, w, h };
  }

  /* Draws a scalar field (0..1) as ordered-dither squares. Batches into one path. */
  function dither(ctx, w, h, cell, field, color, size = 0.62) {
    const cols = Math.ceil(w / cell), rows = Math.ceil(h / cell);
    const s = cell * size, off = (cell - s) / 2;
    ctx.beginPath();
    for (let j = 0; j < rows; j++) {
      const y = j * cell;
      const v = (y + cell / 2) / h;
      const brow = (j & 3) * 4;
      for (let i = 0; i < cols; i++) {
        const x = i * cell;
        if (field((x + cell / 2) / w, v) > BAYER[brow + (i & 3)]) ctx.rect(x + off, y + off, s, s);
      }
    }
    ctx.fillStyle = color;
    ctx.fill();
  }

  /* ───────────── Generative cover recipes (u,v in 0..1, a = aspect) ───────────── */
  const typeMask = (() => {
    const c = document.createElement('canvas');
    c.width = 200; c.height = 150;
    let data = null;
    return {
      build() {
        const x = c.getContext('2d');
        x.fillStyle = '#000'; x.fillRect(0, 0, 200, 150);
        x.fillStyle = '#fff';
        x.font = 'italic 150px "Instrument Serif", serif';
        x.textAlign = 'center'; x.textBaseline = 'middle';
        x.fillText('Aa', 100, 82);
        data = x.getImageData(0, 0, 200, 150).data;
      },
      at(u, v) {
        if (!data) this.build();
        const px = clamp(Math.floor(u * 200), 0, 199), py = clamp(Math.floor(v * 150), 0, 149);
        return data[(py * 200 + px) * 4] / 255;
      }
    };
  })();

  const RECIPES = {
    orb(u, v, t, a, k) {
      const x = (u - 0.5) * a, y = v - 0.52;
      const R = 0.3 + k * 0.05;
      const lx = Math.cos(t * 0.5) * 0.8, ly = -0.45 + Math.sin(t * 0.35) * 0.25, lz = 0.55;
      const ll = Math.hypot(lx, ly, lz);
      const d = Math.hypot(x, y) / R;
      if (d < 1) {
        const z = Math.sqrt(1 - d * d);
        const L = Math.max(0, ((x / R) * lx + (y / R) * ly + z * lz) / ll);
        const lon = Math.atan2(x / R, z) + t * 0.4;
        const band = Math.abs(Math.sin(lon * 5)) < 0.08 ? 0.25 : 0;
        return L * 0.95 + band * (1 - L) + 0.03;
      }
      const ring = Math.exp(-(d - 1) * 9) * 0.35;
      const floor = y > 0.3 ? Math.max(0, 0.22 - Math.abs(y - 0.4) * 1.6) * Math.max(0, 1 - Math.abs(x) * 2.2) : 0;
      return ring + floor;
    },
    waves(u, v, t, a, k) {
      const y = v - 0.5;
      let s = 0;
      for (let n = -3; n <= 3; n++) {
        const amp = (0.05 + 0.04 * Math.sin(t * 0.7 + n)) * (1 + k);
        const env = Math.sin(u * Math.PI);
        const w = Math.sin(u * (12 + n * 2) + t * (1.6 + n * 0.21)) * Math.sin(u * 3.3 - t * 0.6 + n) * amp * env;
        const dy = (y - n * 0.1 - w) * 70;
        s += Math.exp(-dy * dy) * (1 - Math.abs(n) * 0.2);
      }
      return Math.min(1, s);
    },
    dune(u, v, t, a, k) {
      const n = fbm(u * 2.6 * a + t * 0.08, v * 2.6 - t * 0.05);
      const stripes = Math.sin((v + n * 0.9) * 26 + t * 0.6) * 0.5 + 0.5;
      const develop = 0.45 + 0.4 * Math.sin(t * 0.4) + k * 0.4;
      const vig = 1 - Math.hypot((u - 0.5) * 1.3, v - 0.5) * 1.1;
      return stripes * clamp(develop, 0.1, 1) * clamp(vig + 0.25, 0, 1) + n * 0.12;
    },
    rings(u, v, t, a) {
      const cx = 0.5 + Math.sin(t * 0.3) * 0.12, cy = 0.5 + Math.cos(t * 0.23) * 0.08;
      const d = Math.hypot((u - cx) * a, v - cy);
      const contour = fbm(u * 3 + 10, v * 3) * 0.25;
      const r = Math.sin((d + contour) * 46 - t * 1.4);
      return r > 0.82 ? 0.95 : Math.max(0, 0.22 - d * 0.35);
    },
    pill(u, v, t, a) {
      const x = (u - 0.5) * a, y = v - 0.5;
      const ang = Math.sin(t * 0.4) * 0.5;
      const rx = x * Math.cos(ang) - y * Math.sin(ang), ry = x * Math.sin(ang) + y * Math.cos(ang);
      const bx = 0.12, by = 0.26, r = 0.12;
      const qx = Math.abs(rx) - bx + r, qy = Math.abs(ry) - by + r;
      const sd = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
      if (sd < 0) return 0.3 + Math.max(0, 0.7 - Math.abs(rx + 0.04) * 6) + (ry < -0.15 ? 0.2 : 0);
      return Math.exp(-sd * 14) * 0.45;
    },
    grid(u, v, t, a) {
      const x = (u - 0.5) * a, y = v - 0.5;
      const d = Math.hypot(x, y);
      const g = 9;
      const gx = Math.abs(((x * g + t * 0.3) % 1 + 1) % 1 - 0.5), gy = Math.abs(((y * g) % 1 + 1) % 1 - 0.5);
      const line = (gx < 0.06 || gy < 0.06) ? 0.75 : 0;
      const pulse = Math.exp(-Math.pow((d - ((t * 0.18) % 0.7)) * 14, 2));
      const plus = (Math.abs(x) < 0.03 && Math.abs(y) < 0.12) || (Math.abs(y) < 0.03 && Math.abs(x) < 0.12) ? 1 : 0;
      return Math.max(line * (1 - d * 1.4), pulse * 0.9, plus);
    },
    moon(u, v, t, a) {
      const x = (u - 0.5) * a, y = v - 0.5;
      const R = 0.3;
      const d1 = Math.hypot(x, y);
      const off = 0.16 + Math.sin(t * 0.3) * 0.12;
      const d2 = Math.hypot(x - off, y + 0.04);
      if (d1 < R && d2 > R * 0.95) return 0.45 + fbm(x * 9, y * 9) * 0.6;
      const groove = Math.sin(d1 * 120) > 0.6 && d1 > R * 1.15 && d1 < 0.62 ? 0.18 : 0;
      return groove;
    },
    type(u, v, t, a, k) {
      const m = typeMask.at(u + Math.sin(v * 9 + t) * 0.008 * (1 + k * 4), v);
      const sweep = Math.sin(u * 4 - t * 1.2) * 0.5 + 0.5;
      return m * (0.55 + 0.45 * sweep) + (1 - m) * Math.max(0, Math.sin((u + v) * 40 + t) - 0.92) * 2;
    },
  };

  const PROJECTS = [
    { name: 'Halden Bank', client: 'Halden Co-operative', disc: 'Product design', year: 2026, color: '#2F2BFF', recipe: 'orb' },
    { name: 'Kora Radio', client: 'Kora Media Group', disc: 'Identity, motion, web', year: 2025, color: '#FF5A1F', recipe: 'waves' },
    { name: 'Field Study', client: 'Accra Photo Biennale', disc: 'Experience, WebGL', year: 2025, color: '#0E8F6B', recipe: 'dune' },
    { name: 'Mono Atlas', client: 'Mono Travel', disc: 'Product, maps', year: 2024, color: '#1C1B19', recipe: 'rings' },
    { name: 'Saltwork', client: 'Saltwork Skincare', disc: 'E-commerce, 3D', year: 2024, color: '#B8862B', recipe: 'pill' },
    { name: 'Oko Health', client: 'Oko Clinics', disc: 'Product, design system', year: 2023, color: '#00849B', recipe: 'grid' },
    { name: 'Paper Moon', client: 'Paper Moon Records', disc: 'Identity, packaging', year: 2022, color: '#6B45F0', recipe: 'moon' },
    { name: 'Tessellate', client: 'Self-initiated', disc: 'Generative type tool', year: 2021, color: '#C93465', recipe: 'type' },
  ];

  /* ───────────── Render loop registry (only visible things animate) ───────────── */
  const renderers = new Set();
  const visible = new WeakSet();
  const visObs = new IntersectionObserver(entries => {
    entries.forEach(e => e.isIntersecting ? visible.add(e.target) : visible.delete(e.target));
  }, { rootMargin: '80px' });

  function register(el, fn) { renderers.add({ el, fn }); visObs.observe(el); }

  let last = performance.now();
  let clockT = 0;
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    clockT += dt;
    for (const r of renderers) if (visible.has(r.el)) r.fn(dt, clockT);
    requestAnimationFrame(loop);
  }

  /* ───────────── Sound (off by default) ───────────── */
  const Sound = {
    on: false, ctx: null, hum: null, humGain: null,
    toggle() {
      this.on = !this.on;
      if (this.on && !this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) { this.on = false; return; }
        this.ctx = new AC();
      }
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
      if (this.on) this.blip(660, 0.12, 0.05);
    },
    blip(freq, dur = 0.09, vol = 0.035, type = 'sine') {
      if (!this.on || !this.ctx) return;
      const c = this.ctx, o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.value = freq;
      g.gain.setValueAtTime(0, c.currentTime);
      g.gain.linearRampToValueAtTime(vol, c.currentTime + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
      o.connect(g).connect(c.destination);
      o.start(); o.stop(c.currentTime + dur + 0.02);
    },
    holdStart() {
      if (!this.on || !this.ctx) return;
      const c = this.ctx;
      this.hum = c.createOscillator(); this.humGain = c.createGain();
      this.hum.type = 'triangle'; this.hum.frequency.value = 110;
      this.humGain.gain.value = 0;
      this.humGain.gain.linearRampToValueAtTime(0.03, c.currentTime + 0.2);
      this.hum.connect(this.humGain).connect(c.destination);
      this.hum.start();
    },
    holdUpdate(k) { if (this.hum) this.hum.frequency.value = 110 + k * 330; },
    holdEnd(burst) {
      if (this.hum) {
        const c = this.ctx;
        this.humGain.gain.cancelScheduledValues(c.currentTime);
        this.humGain.gain.setValueAtTime(this.humGain.gain.value, c.currentTime);
        this.humGain.gain.linearRampToValueAtTime(0, c.currentTime + 0.15);
        this.hum.stop(c.currentTime + 0.2);
        this.hum = null;
      }
      if (burst) [523.25, 659.25, 783.99].forEach((f, i) => setTimeout(() => this.blip(f, 0.35, 0.03), i * 45));
    },
  };

  /* ───────────── Cursor ───────────── */
  const cursor = $('.cursor');
  const cursorLabel = $('.cursor__label');
  const mouse = { x: innerWidth / 2, y: innerHeight / 2, cx: innerWidth / 2, cy: innerHeight / 2, moved: false };
  let forcedLabel = null;

  function setCursorLabel(text) {
    if (text) { cursorLabel.textContent = text; cursor.classList.add('is-label'); }
    else cursor.classList.remove('is-label');
  }

  addEventListener('pointermove', e => {
    mouse.x = e.clientX; mouse.y = e.clientY; mouse.moved = true;
    if (forcedLabel !== null) return;
    const t = e.target.closest && e.target.closest('[data-cursor]');
    setCursorLabel(t ? t.dataset.cursor : '');
  }, { passive: true });
  addEventListener('pointerdown', () => cursor.classList.add('is-down'));
  addEventListener('pointerup', () => cursor.classList.remove('is-down'));
  document.addEventListener('mouseleave', () => cursor.classList.add('is-hidden'));
  document.addEventListener('mouseenter', () => cursor.classList.remove('is-hidden'));

  function updateCursor() {
    mouse.cx = lerp(mouse.cx, mouse.x, 0.22);
    mouse.cy = lerp(mouse.cy, mouse.y, 0.22);
    cursor.style.transform = `translate3d(${mouse.cx}px, ${mouse.cy}px, 0)`;
  }

  /* ───────────── Hero: a sphere made of ink dots ───────────── */
  function initHero() {
    const canvas = $('.hero__field');
    const hero = $('.hero');
    const ring = $('.hold-ring__p');
    const wordEl = $('.js-word');
    const WORDS = ['loud', 'odd', 'brave', 'tender', 'stubborn', 'tiny'];
    let wordIndex = 0;
    let ctx, w, h, cell;
    let cx, cy, R;
    const light = { x: 0.6, y: -0.55 };
    let spin = 0, spinVel = 0.25;
    let charge = 0, holding = false;
    const ripples = [];
    let local = { x: -999, y: -999 };

    function layout() {
      ({ ctx, w, h } = fitCanvas(canvas));
      const narrow = w < 760;
      cell = narrow ? 5 : 6;
      if (narrow) { cx = w * 0.56; cy = h * 0.53; R = Math.min(w * 0.3, h * 0.14); }
      else { cx = w * 0.7; cy = h * 0.44; R = Math.min(w, h) * 0.26; }
    }
    layout();
    addEventListener('resize', layout);

    const inSphere = (x, y) => Math.hypot(x - cx, y - cy) < R * 1.12;

    canvas.addEventListener('pointermove', e => {
      const r = canvas.getBoundingClientRect();
      local.x = e.clientX - r.left; local.y = e.clientY - r.top;
      if (!holding) {
        forcedLabel = inSphere(local.x, local.y) ? 'Hold' : null;
        if (forcedLabel) setCursorLabel(forcedLabel);
      }
    });
    canvas.addEventListener('pointerleave', () => { local.x = local.y = -999; forcedLabel = null; setCursorLabel(''); });
    canvas.addEventListener('pointerdown', e => {
      const r = canvas.getBoundingClientRect();
      if (!inSphere(e.clientX - r.left, e.clientY - r.top)) return;
      holding = true; forcedLabel = '…'; setCursorLabel('…');
      Sound.holdStart();
    });
    const release = () => {
      if (!holding) return;
      holding = false;
      const burst = charge > 0.3;
      Sound.holdEnd(burst);
      if (burst) {
        ripples.push({ age: 0, power: charge });
        spinVel += 4 * charge;
        swapWord();
      }
      forcedLabel = null; setCursorLabel(inSphere(local.x, local.y) ? 'Hold' : '');
    };
    addEventListener('pointerup', release);
    addEventListener('pointercancel', release);

    function swapWord() {
      wordIndex = (wordIndex + 1) % WORDS.length;
      wordEl.classList.add('is-swap');
      setTimeout(() => { wordEl.textContent = WORDS[wordIndex]; wordEl.classList.remove('is-swap'); }, 320);
    }

    function draw(dt, t) {
      // light follows the cursor, or wanders on its own
      let tx, ty;
      if (local.x > -999) {
        const dx = local.x - cx, dy = local.y - cy;
        const len = Math.hypot(dx, dy, R * 1.1);
        tx = dx / len; ty = dy / len;
      } else {
        tx = Math.cos(t * 0.35) * 0.7; ty = -0.45 + Math.sin(t * 0.5) * 0.25;
      }
      light.x = lerp(light.x, tx, 0.06); light.y = lerp(light.y, ty, 0.06);
      const lz = Math.sqrt(Math.max(0.12, 1 - light.x * light.x - light.y * light.y));

      charge = holding ? Math.min(1, charge + dt / 1.3) : Math.max(0, charge - dt * 1.8);
      ring.style.strokeDashoffset = (100.5 * (1 - charge)).toFixed(1);
      Sound.holdUpdate(charge);
      spinVel = lerp(spinVel, 0.25 + charge * 2.2, 0.04);
      spin += spinVel * dt;

      for (let i = ripples.length - 1; i >= 0; i--) { ripples[i].age += dt; if (ripples[i].age > 1.8) ripples.splice(i, 1); }

      const shake = charge * charge * 3.5;
      const ccx = cx + (Math.random() - 0.5) * shake, ccy = cy + (Math.random() - 0.5) * shake;
      const RR = R * (1 + 0.16 * charge + 0.015 * Math.sin(t * 1.3));
      const lx = light.x, ly = light.y;
      const sx = ccx - lx * RR * 0.7, sy = ccy + RR * 1.1;
      const shRx = RR * 0.95, shRy = RR * 0.13;

      ctx.clearRect(0, 0, w, h);

      const cols = Math.ceil(w / cell), rows = Math.ceil(h / cell);
      const s = cell * 0.6, off = (cell - s) / 2;
      const haloR = 70;

      ctx.beginPath();
      for (let j = 0; j < rows; j++) {
        const py = j * cell + cell / 2;
        const brow = (j & 3) * 4;
        for (let i = 0; i < cols; i++) {
          const px = i * cell + cell / 2;
          const dx = (px - ccx) / RR, dy = (py - ccy) / RR;
          const d2 = dx * dx + dy * dy;
          let dens = 0;

          if (d2 < 1) {
            const z = Math.sqrt(1 - d2);
            const lam = Math.max(0, dx * lx + dy * ly + z * lz);
            const spec = Math.pow(lam, 28);
            dens = (1 - lam) * 0.94 + 0.05 - spec * 0.6;
            const lon = Math.atan2(dx, z) + spin;
            const lat = Math.asin(clamp(dy, -1, 1));
            if (Math.abs(Math.sin(lon * 4)) < 0.045 || Math.abs(Math.sin(lat * 5)) < 0.03) dens += 0.38 * lam;
          } else {
            // cast shadow
            const ex = (px - sx) / shRx, ey = (py - sy) / shRy;
            const e2 = ex * ex + ey * ey;
            if (e2 < 1) dens = (1 - e2) * 0.55;
            // rim glow
            const d = Math.sqrt(d2);
            if (d < 1.08) dens = Math.max(dens, (1.08 - d) * 3.2 * Math.max(0, -(dx * lx + dy * ly)) / d);
          }

          for (let r = 0; r < ripples.length; r++) {
            const rp = ripples[r];
            const rad = (1 + rp.age * 2.1) * R;
            const dist = Math.hypot(px - cx, py - cy);
            const k = (dist - rad) / (R * 0.12);
            dens += Math.exp(-k * k) * (1 - rp.age / 1.8) * 0.8 * (0.5 + rp.power);
          }

          if (local.x > -999) {
            const hx = px - local.x, hy = py - local.y;
            const hd = hx * hx + hy * hy;
            if (hd < haloR * haloR * 4) dens += Math.exp(-hd / (haloR * haloR)) * 0.22;
          }

          if (dens > BAYER[brow + (i & 3)]) ctx.rect(px - cell / 2 + off, py - cell / 2 + off, s, s);
        }
      }
      ctx.fillStyle = charge > 0.01 ? mix(INK, ACCENT, Math.min(1, charge * 1.4)) : INK;
      ctx.fill();
    }

    if (reduced) { draw(0, 0); return; }
    register(hero, draw);
  }

  /* ───────────── Index table + floating preview ───────────── */
  function initIndex() {
    const table = $('.table');
    PROJECTS.forEach((p, i) => {
      const row = document.createElement('a');
      row.className = 'row';
      row.href = '#work';
      row.setAttribute('role', 'listitem');
      row.dataset.cursor = 'View';
      row.style.setProperty('--row-c', p.color);
      row.innerHTML = `<span class="row__no mono">${String(i + 1).padStart(2, '0')}</span>
        <span class="row__name">${p.name}</span>
        <span class="row__client">${p.client}</span>
        <span class="row__disc">${p.disc}</span>
        <span class="row__year mono">${p.year}</span>`;
      row.addEventListener('pointerenter', () => { if (finePointer) setActive(i); Sound.blip(196 * Math.pow(2, [0, 2, 4, 7, 9, 12, 14, 16][i] / 12), 0.12); });
      table.appendChild(row);
    });

    if (!finePointer) return;
    const preview = $('.preview');
    const cap = $('.preview__cap');
    const canvas = $('canvas', preview);
    let active = -1, on = false;
    let ctx, w, h;
    const pos = { x: 0, y: 0, s: 0.6, r: 0 };
    let px = 0;

    function setActive(i) {
      active = i; on = true;
      table.classList.add('is-hovering');
      preview.classList.add('is-on');
      cap.textContent = `${PROJECTS[i].name} — ${PROJECTS[i].year}`;
    }
    table.addEventListener('pointerleave', () => { on = false; table.classList.remove('is-hovering'); preview.classList.remove('is-on'); });

    function size() { ({ ctx, w, h } = fitCanvas(canvas)); }
    size(); addEventListener('resize', size);

    const idx = $('.index');
    register(idx, (dt, t) => {
      const vx = mouse.x - px; px = mouse.x;
      pos.x = lerp(pos.x, mouse.x + 40, 0.14);
      pos.y = lerp(pos.y, mouse.y, 0.14);
      pos.s = lerp(pos.s, on ? 1 : 0.6, 0.12);
      pos.r = lerp(pos.r, clamp(vx * 0.25, -8, 8), 0.1);
      preview.style.transform = `translate(${pos.x}px, ${pos.y}px) translate(-15%, -50%) rotate(${pos.r}deg) scale(${pos.s})`;
      if (active < 0 || !on) return;
      const p = PROJECTS[active];
      ctx.fillStyle = p.color; ctx.fillRect(0, 0, w, h);
      dither(ctx, w, h, 4, (u, v) => RECIPES[p.recipe](u, v, t, w / h, 0), PAPER);
    });
  }

  /* ───────────── Case study artworks ───────────── */
  function initCases() {
    $$('.case__art').forEach(fig => {
      const canvas = $('canvas', fig);
      const recipe = RECIPES[canvas.dataset.recipe];
      const color = canvas.dataset.color;
      let ctx, w, h, t = Math.random() * 10, k = 0, hold = false;
      const size = () => ({ ctx, w, h } = fitCanvas(canvas));
      size(); addEventListener('resize', size);
      fig.addEventListener('pointerdown', () => { hold = true; Sound.blip(330, 0.2); });
      addEventListener('pointerup', () => { hold = false; });
      const draw = dt => {
        k = lerp(k, hold ? 1 : 0, 0.06);
        t += dt * (1 + k * 3);
        ctx.fillStyle = color; ctx.fillRect(0, 0, w, h);
        dither(ctx, w, h, w < 500 ? 4 : 5, (u, v) => recipe(u, v, t, w / h, k), PAPER);
      };
      if (reduced) { draw(0); return; }
      register(fig, draw);
    });
  }

  /* ───────────── After hours experiments ───────────── */
  const FONT3x5 = {
    0: '111101101101111', 1: '010110010010111', 2: '111001111100111', 3: '111001111001111', 4: '101101111001001',
    5: '111100111001111', 6: '111100111101111', 7: '111001010010010', 8: '111101111101111', 9: '111101111001111',
  };

  const LAB = {
    ascii(ctx, w, h) {
      const chars = ' .·:-=+*%#@';
      const size = 11;
      return (dt, t, m) => {
        ctx.fillStyle = '#0B0A09'; ctx.fillRect(0, 0, w, h);
        ctx.font = `${size}px "JetBrains Mono", monospace`;
        ctx.textBaseline = 'top';
        const cols = Math.floor(w / (size * 0.62)), rows = Math.floor(h / size);
        for (let j = 0; j < rows; j++) {
          let line = '';
          for (let i = 0; i < cols; i++) {
            const u = i / cols, v = j / rows;
            let n = fbm(u * 3 + t * 0.25, v * 3 - t * 0.08);
            if (m.in) n += Math.exp(-((u - m.u) ** 2 + (v - m.v) ** 2) * 30) * 0.5;
            line += chars[clamp(Math.floor(n * n * 1.6 * chars.length), 0, chars.length - 1)];
          }
          ctx.fillStyle = j % 7 === 0 ? 'rgba(237,233,225,.95)' : 'rgba(237,233,225,.62)';
          ctx.fillText(line, 0, j * size);
        }
      };
    },
    flow(ctx, w, h) {
      const P = Array.from({ length: 700 }, () => ({ x: Math.random() * w, y: Math.random() * h, a: Math.random() }));
      ctx.fillStyle = '#0B0A09'; ctx.fillRect(0, 0, w, h);
      return (dt, t, m) => {
        ctx.fillStyle = 'rgba(11,10,9,.06)'; ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = 'rgba(237,233,225,.8)';
        for (const p of P) {
          let ang = fbm(p.x * 0.006, p.y * 0.006 + t * 0.05) * Math.PI * 4;
          if (m.in) { const dx = m.x - p.x, dy = m.y - p.y; if (dx * dx + dy * dy < 9000) ang = Math.atan2(dy, dx) + Math.PI / 2; }
          p.x += Math.cos(ang) * 1.1; p.y += Math.sin(ang) * 1.1;
          if (p.x < 0 || p.x > w || p.y < 0 || p.y > h || Math.random() < 0.004) { p.x = Math.random() * w; p.y = Math.random() * h; }
          ctx.fillRect(p.x, p.y, 1.2, 1.2);
        }
        ctx.fillStyle = ACCENT; ctx.fillRect(w - 14, 10, 4, 4);
      };
    },
    moire(ctx, w, h) {
      return (dt, t, m) => {
        ctx.fillStyle = '#0B0A09'; ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = 'rgba(237,233,225,.75)'; ctx.lineWidth = 1;
        const c1 = { x: w * 0.5 + Math.sin(t * 0.4) * w * 0.12, y: h * 0.5 };
        const c2 = m.in ? { x: m.x, y: m.y } : { x: w * 0.5 + Math.cos(t * 0.31) * w * 0.15, y: h * 0.5 + Math.sin(t * 0.27) * h * 0.12 };
        for (const c of [c1, c2]) {
          ctx.beginPath();
          for (let r = 4; r < w * 0.9; r += 6) { ctx.moveTo(c.x + r, c.y); ctx.arc(c.x, c.y, r, 0, Math.PI * 2); }
          ctx.stroke();
        }
      };
    },
    breath(ctx, w, h) {
      return (dt, t, m) => {
        ctx.fillStyle = '#0B0A09'; ctx.fillRect(0, 0, w, h);
        const phase = (Math.sin(t * (m.in ? 0.5 : 0.9)) + 1) / 2;
        const R = Math.min(w, h) * (0.16 + phase * 0.2);
        dither(ctx, w, h, 4, (u, v) => {
          const d = Math.hypot((u - 0.5) * (w / h), v - 0.5) * Math.min(w, h);
          return d < R ? 0.15 + (1 - d / R) * 0.85 : Math.exp(-(d - R) / 14) * 0.5;
        }, ACCENT, 0.7);
        ctx.fillStyle = 'rgba(237,233,225,.8)';
        ctx.font = 'italic 26px "Instrument Serif", serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(Math.cos(t * (m.in ? 0.5 : 0.9)) > 0 ? 'in' : 'out', w / 2, h / 2);
        ctx.textAlign = 'start';
      };
    },
    life(ctx, w, h) {
      const N = 56;
      let g = new Uint8Array(N * N).map(() => Math.random() < 0.28 ? 1 : 0);
      let acc = 0, gens = 0;
      const step = () => {
        const n = new Uint8Array(N * N);
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
          let c = 0;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) c += g[((y + dy + N) % N) * N + ((x + dx + N) % N)];
          const a = g[y * N + x];
          n[y * N + x] = (a && (c === 2 || c === 3)) || (!a && c === 3) ? 1 : 0;
        }
        g = n; gens++;
        if (gens > 260) { g = g.map(() => Math.random() < 0.28 ? 1 : 0); gens = 0; }
      };
      return (dt, t, m) => {
        acc += dt;
        if (acc > 0.09) { acc = 0; step(); }
        if (m.in && m.down) {
          const x = Math.floor(m.u * N), y = Math.floor(m.v * N);
          for (let k = 0; k < 6; k++) g[(((y + ((Math.random() * 5) | 0) - 2) + N) % N) * N + (((x + ((Math.random() * 5) | 0) - 2) + N) % N)] = 1;
        }
        ctx.fillStyle = '#0B0A09'; ctx.fillRect(0, 0, w, h);
        const cw = w / N, ch = h / N;
        ctx.beginPath();
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (g[y * N + x]) ctx.rect(x * cw + 1, y * ch + 1, cw - 2, ch - 2);
        ctx.fillStyle = 'rgba(237,233,225,.85)'; ctx.fill();
      };
    },
    clock(ctx, w, h) {
      return (dt, t, m) => {
        ctx.fillStyle = '#0B0A09'; ctx.fillRect(0, 0, w, h);
        const s = new Date().toLocaleTimeString('en-GB', { timeZone: 'Africa/Accra', hour12: false });
        const glyphs = s.split('');
        const totalCols = glyphs.reduce((a, c) => a + (c === ':' ? 1 : 3) + 1, -1);
        const cell = Math.floor(w * 0.86 / totalCols);
        let x0 = (w - totalCols * cell) / 2;
        const y0 = (h - 5 * cell) / 2;
        const r = cell * 0.36;
        for (const c of glyphs) {
          const cw = c === ':' ? 1 : 3;
          const bits = c === ':' ? '01010' : FONT3x5[c];
          for (let y = 0; y < 5; y++) for (let x = 0; x < cw; x++) {
            const on = bits[y * cw + x] === '1';
            const px = x0 + x * cell + cell / 2, py = y0 + y * cell + cell / 2;
            const wob = m.in ? Math.exp(-((px - m.x) ** 2 + (py - m.y) ** 2) / 1800) * 5 : 0;
            ctx.beginPath(); ctx.arc(px, py, r + wob * (on ? 1 : 0.3), 0, Math.PI * 2);
            ctx.fillStyle = on ? (c === ':' ? ACCENT : 'rgba(237,233,225,.92)') : 'rgba(237,233,225,.07)';
            ctx.fill();
          }
          x0 += (cw + 1) * cell;
        }
        ctx.fillStyle = 'rgba(237,233,225,.4)';
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.fillText('ACCRA · GMT', 12, h - 14);
      };
    },
  };

  function initLab() {
    $$('.tile').forEach(tile => {
      const canvas = $('canvas', tile);
      const kind = canvas.dataset.lab;
      const m = { in: false, down: false, x: 0, y: 0, u: 0.5, v: 0.5 };
      let ctx, w, h, fn;
      const build = () => { ({ ctx, w, h } = fitCanvas(canvas)); fn = LAB[kind](ctx, w, h); };
      build();
      let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(build, 150); });
      canvas.addEventListener('pointermove', e => {
        const r = canvas.getBoundingClientRect();
        m.x = e.clientX - r.left; m.y = e.clientY - r.top; m.u = m.x / r.width; m.v = m.y / r.height; m.in = true;
      });
      canvas.addEventListener('pointerleave', () => { m.in = false; m.down = false; });
      canvas.addEventListener('pointerdown', () => { m.down = true; Sound.blip(880, 0.06, 0.02, 'square'); });
      addEventListener('pointerup', () => { m.down = false; });
      if (reduced) { fn(0, 1, m); return; }
      register(tile, (dt, t) => fn(dt, t, m));
    });
  }

  /* ───────────── Text: split into lines for the reveal ───────────── */
  function splitLines(el) {
    const original = el.innerHTML;
    const frag = document.createDocumentFragment();
    const pushWords = (text, wrapTag) => {
      text.split(/(\s+)/).forEach(p => {
        if (!p) return;
        if (/^\s+$/.test(p)) { frag.append(' '); return; }
        const s = document.createElement('span');
        s.className = 'w'; s.style.display = 'inline-block';
        if (wrapTag) { const e = document.createElement(wrapTag); e.textContent = p; s.append(e); }
        else s.textContent = p;
        frag.append(s);
      });
    };
    [...el.childNodes].forEach(n => {
      if (n.nodeType === 3) pushWords(n.textContent);
      else if (n.nodeName === 'BR') frag.append(document.createElement('br'));
      else pushWords(n.textContent, n.nodeName.toLowerCase());
    });
    el.innerHTML = ''; el.append(frag);
    const lines = []; let top = null;
    $$('.w', el).forEach(w => {
      const t = w.offsetTop;
      if (top === null || Math.abs(t - top) > 4) { lines.push([]); top = t; }
      lines[lines.length - 1].push(w);
    });
    el.innerHTML = '';
    lines.forEach((ws, i) => {
      const rl = document.createElement('span'); rl.className = 'rl';
      const inner = document.createElement('span'); inner.style.transitionDelay = `${i * 0.08}s`;
      ws.forEach((w, k) => { if (k) inner.append(' '); inner.append(...w.childNodes); });
      rl.append(inner); el.append(rl);
    });
    el._restore = () => { el.innerHTML = original; };
    el._lines = lines.length;
  }

  function initReveals() {
    $$('.sec-head, .case__meta, .approach__cols, .cap, .tile, .awards, .contact__title, .contact__mail, .contact__note, .table__head, .testimonial footer, .eyebrow:not(.hero .eyebrow)')
      .forEach(el => el.classList.add('fade-up'));
    $$('.cap').forEach((el, i) => el.style.transitionDelay = `${i * 0.08}s`);
    $$('.tile').forEach((el, i) => el.style.transitionDelay = `${(i % 3) * 0.08}s`);
    $$('.reveal-lines').forEach(splitLines);

    const io = new IntersectionObserver(entries => {
      entries.forEach(e => {
        if (!e.isIntersecting) return;
        const el = e.target;
        el.classList.add('is-in');
        io.unobserve(el);
        if (el._restore) setTimeout(el._restore, 1400 + el._lines * 80);
      });
    }, { threshold: 0.15, rootMargin: '0px 0px -8% 0px' });
    $$('.fade-up, .reveal-lines, .case__art').forEach(el => io.observe(el));

    // index rows slide in
    const rows = $$('.row');
    rows.forEach((r, i) => { r.classList.add('fade-up'); r.style.transitionDelay = `${i * 0.05}s`; io.observe(r); });
    setTimeout(() => rows.forEach(r => r.style.transitionDelay = ''), 3000);
  }

  /* ───────────── Frame: clock, section label, progress, dark mode ───────────── */
  function initFrame() {
    const clock = $('.js-clock');
    const tick = () => { clock.textContent = new Date().toLocaleTimeString('en-GB', { timeZone: 'Africa/Accra', hour12: false }); };
    tick(); setInterval(tick, 1000);

    const num = $('.js-section-num'), name = $('.js-section-name'), foot = $('.frame__foot');
    const prog = $('.js-progress');
    const sections = $$('[data-section]');
    const lab = $('.lab');
    let current = null;

    const onScroll = () => {
      const max = document.documentElement.scrollHeight - innerHeight;
      prog.style.transform = `scaleX(${clamp(scrollY / max, 0, 1)})`;
      const mid = innerHeight * 0.5;
      let found = sections[0];
      for (const s of sections) { const r = s.getBoundingClientRect(); if (r.top <= mid) found = s; }
      if (found !== current) {
        current = found;
        foot.classList.add('is-swapping');
        setTimeout(() => { num.textContent = found.dataset.num; name.textContent = found.dataset.section; foot.classList.remove('is-swapping'); }, 220);
      }
      const lr = lab.getBoundingClientRect();
      document.body.classList.toggle('on-dark', lr.top < 44 && lr.bottom > 44);
    };
    addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    // menu
    const menu = $('.menu'), btn = $('.js-menu');
    const setMenu = open => {
      menu.classList.toggle('is-open', open);
      menu.setAttribute('aria-hidden', String(!open));
      btn.setAttribute('aria-expanded', String(open));
      btn.textContent = open ? 'Close' : 'Menu';
      btn.dataset.cursor = open ? 'Close' : 'Open';
      document.body.classList.toggle('menu-open', open);
      Sound.blip(open ? 440 : 330, 0.12);
    };
    btn.addEventListener('click', () => setMenu(!menu.classList.contains('is-open')));
    $$('a', menu).forEach(a => a.addEventListener('click', () => setMenu(false)));
    addEventListener('keydown', e => { if (e.key === 'Escape' && menu.classList.contains('is-open')) setMenu(false); });

    // sound
    const sbtn = $('.js-sound'), slabel = $('.js-sound-label');
    sbtn.addEventListener('click', () => {
      Sound.toggle();
      sbtn.setAttribute('aria-pressed', String(Sound.on));
      slabel.textContent = Sound.on ? 'Sound on' : 'Sound off';
    });

    // copy email
    const toast = $('.toast');
    let tt;
    const showToast = msg => { toast.textContent = msg; toast.classList.add('is-on'); clearTimeout(tt); tt = setTimeout(() => toast.classList.remove('is-on'), 2200); };
    $('.js-copy').addEventListener('click', async e => {
      const mail = e.currentTarget.dataset.mail;
      try { await navigator.clipboard.writeText(mail); showToast('Copied. Talk soon.'); }
      catch { showToast(mail); }
      Sound.blip(784, 0.2);
    });
  }

  /* ───────────── Footer wordmark: fill the full width ───────────── */
  function fitFooter() {
    const wrap = $('.foot__name'), span = $('span', wrap);
    span.style.fontSize = '100px';
    const ratio = wrap.clientWidth / span.getBoundingClientRect().width;
    span.style.fontSize = `${100 * ratio * 0.97}px`;
  }

  /* ───────────── Loader ───────────── */
  function runLoader(done) {
    const numEl = $('.loader__num'), fill = $('.loader__fill'), label = $('.loader__label');
    const labels = ['mixing ink', 'warming the paper', 'placing 36,000 dots', 'almost'];
    const start = performance.now();
    const minTime = reduced ? 200 : 1500;
    let fontsReady = false;
    (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => { fontsReady = true; });
    const step = now => {
      const p = clamp((now - start) / minTime, 0, fontsReady ? 1 : 0.9);
      const e = 1 - Math.pow(1 - p, 3);
      numEl.textContent = String(Math.round(e * 100)).padStart(3, '0');
      fill.setAttribute('y', String(64 - 64 * e));
      label.textContent = labels[Math.min(labels.length - 1, Math.floor(e * labels.length))];
      if (p < 1) requestAnimationFrame(step);
      else setTimeout(done, 150);
    };
    requestAnimationFrame(step);
  }

  /* ───────────── Boot ───────────── */
  function boot() {
    initFrame();
    initHero();
    initIndex();
    initCases();
    initLab();
    if (finePointer) register(document.body, updateCursor);
    requestAnimationFrame(loop);

    runLoader(() => {
      document.body.classList.add('is-loaded');
      setTimeout(() => document.body.classList.remove('is-loading'), 900);
      fitFooter();
      typeMask.build();
      initReveals();
    });
    let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(fitFooter, 120); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
