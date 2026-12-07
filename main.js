/* Nuru Adé. Plain JavaScript, no libraries. */
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const DPR = Math.min(window.devicePixelRatio || 1, 2);

  const FG = '#E9E6DF';
  const ACCENT = '#E9E6DF';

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
        x.font = '600 128px "Familjen Grotesk", sans-serif';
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
    { name: 'Halden Bank', client: 'Halden Co-operative', what: 'App redesign', year: 2026, color: '#0B5CAD', recipe: 'orb' },
    { name: 'Kora Radio', client: 'Kora Media', what: 'Identity and website', year: 2025, color: '#E4521B', recipe: 'waves' },
    { name: 'Field Study', client: 'Accra Photo Biennale', what: 'Online exhibition', year: 2025, color: '#0E7A5C', recipe: 'dune' },
    { name: 'Mono Atlas', client: 'Mono Travel', what: 'Maps for a travel app', year: 2024, color: '#2B2A27', recipe: 'rings' },
    { name: 'Saltwork', client: 'Saltwork Skincare', what: 'Shop and product renders', year: 2024, color: '#A97A22', recipe: 'pill' },
    { name: 'Oko Health', client: 'Oko Clinics', what: 'Booking system', year: 2023, color: '#007C8F', recipe: 'grid' },
    { name: 'Paper Moon', client: 'Paper Moon Records', what: 'Label identity and sleeves', year: 2022, color: '#B2392B', recipe: 'moon' },
    { name: 'Tessellate', client: 'My own', what: 'A tool for drawing type', year: 2021, color: '#C93465', recipe: 'type' },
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


  /* ───────────── Hero: a ball made of dots ───────────── */
  function initHero() {
    const canvas = $('.hero__ball');
    const hero = $('.hero');
    const hint = $('.js-hint');
    let ctx, w, h, cell, cx, cy, R;
    const light = { x: 0.6, y: -0.55 };
    let spin = 0, spinVel = 0.25, charge = 0, holding = false;
    const ripples = [];
    const local = { x: -999, y: -999 };
    let colorIndex = -1;          // -1 = plain
    let base = FG, target = FG;

    function layout() {
      ({ ctx, w, h } = fitCanvas(canvas));
      const narrow = w < 760;
      cell = narrow ? 5 : 6;
      if (narrow) { cx = w * 0.55; cy = h * 0.42; R = Math.min(w * 0.36, h * 0.2); }
      else { R = Math.min(w * 0.3, h * 0.3, (h - 220) / 2.5); cx = w * 0.63; cy = Math.max(h * 0.44, R + 96); }
    }
    layout();
    addEventListener('resize', layout);

    const inBall = (x, y) => Math.hypot(x - cx, y - cy) < R * 1.12;
    const pos = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

    canvas.addEventListener('pointermove', e => {
      [local.x, local.y] = pos(e);
      canvas.style.cursor = inBall(local.x, local.y) ? 'pointer' : '';
    });
    canvas.addEventListener('pointerleave', () => { local.x = local.y = -999; });
    canvas.addEventListener('pointerdown', e => {
      const [x, y] = pos(e);
      if (!inBall(x, y)) return;
      holding = true;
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
        colorIndex = (colorIndex + 1) % (PROJECTS.length + 1);
        if (colorIndex === PROJECTS.length) { target = FG; hint.textContent = 'Back to plain'; }
        else { target = PROJECTS[colorIndex].color; hint.textContent = `${PROJECTS[colorIndex].name} colour. Again?`; }
      }
    };
    addEventListener('pointerup', release);
    addEventListener('pointercancel', release);

    function draw(dt, t) {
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
      Sound.holdUpdate(charge);
      spinVel = lerp(spinVel, 0.25 + charge * 2.2, 0.04);
      spin += spinVel * dt;
      for (let i = ripples.length - 1; i >= 0; i--) { ripples[i].age += dt; if (ripples[i].age > 1.8) ripples.splice(i, 1); }

      const shake = charge * charge * 3.5;
      const ccx = cx + (Math.random() - 0.5) * shake, ccy = cy + (Math.random() - 0.5) * shake;
      const RR = R * (1 + 0.14 * charge + 0.012 * Math.sin(t * 1.3));
      const lx = light.x, ly = light.y;
      const sx = ccx - lx * RR * 0.7, sy = ccy + RR * 1.1;
      const shRx = RR * 0.95, shRy = RR * 0.12;

      ctx.clearRect(0, 0, w, h);
      const cols = Math.ceil(w / cell), rows = Math.ceil(h / cell);
      const s = cell * 0.58, off = (cell - s) / 2;
      const haloR = 70;

      // On a dark page a dot means light, so density follows brightness.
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
            dens = lam * 0.92 + 0.04 + Math.pow(lam, 30) * 0.5;
            const lon = Math.atan2(dx, z) + spin;
            const lat = Math.asin(clamp(dy, -1, 1));
            if (Math.abs(Math.sin(lon * 4)) < 0.045 || Math.abs(Math.sin(lat * 5)) < 0.03) dens *= 0.35;
          } else {
            const ex = (px - sx) / shRx, ey = (py - sy) / shRy;
            const e2 = ex * ex + ey * ey;
            if (e2 < 1) dens = (1 - e2) * 0.16;
          }
          for (let r = 0; r < ripples.length; r++) {
            const rp = ripples[r];
            const rad = (1 + rp.age * 2.1) * R;
            const k = (Math.hypot(px - cx, py - cy) - rad) / (R * 0.1);
            dens += Math.exp(-k * k) * (1 - rp.age / 1.8) * 0.7 * (0.5 + rp.power);
          }
          if (local.x > -999) {
            const hx = px - local.x, hy = py - local.y;
            const hd = hx * hx + hy * hy;
            if (hd < haloR * haloR * 4) dens += Math.exp(-hd / (haloR * haloR)) * 0.16;
          }
          if (dens > BAYER[brow + (i & 3)]) ctx.rect(px - cell / 2 + off, py - cell / 2 + off, s, s);
        }
      }
      base = target;
      ctx.fillStyle = base;
      ctx.fill();
    }

    if (reduced) { draw(0, 0); return; }
    register(hero, draw);
  }

  /* ───────────── Work list with a cover that follows the pointer ───────────── */
  function initList() {
    const list = $('.js-list');
    const rows = PROJECTS.map((p, i) => {
      const row = document.createElement('a');
      row.className = 'row';
      row.href = ['#halden', '#kora', '#field-study'][i] || '#work';
      row.innerHTML = `<span class="row__name"></span><span class="row__client"></span><span class="row__what"></span><span class="row__year"></span>`;
      row.querySelector('.row__name').textContent = p.name;
      row.querySelector('.row__client').textContent = p.client;
      row.querySelector('.row__what').textContent = p.what;
      row.querySelector('.row__year').textContent = p.year;
      list.appendChild(row);
      return row;
    });
    if (!finePointer) return;

    const peek = $('.peek');
    const canvas = $('canvas', peek);
    let ctx, w, h, active = -1;
    const size = () => ({ ctx, w, h } = fitCanvas(canvas));
    size(); addEventListener('resize', size);
    const mouse = { x: 0, y: 0 };
    addEventListener('pointermove', e => { mouse.x = e.clientX; mouse.y = e.clientY; }, { passive: true });

    rows.forEach((row, i) => row.addEventListener('pointerenter', () => {
      active = i;
      rows.forEach(r => r.classList.toggle('is-on', r === row));
      list.classList.add('is-hover');
      peek.classList.add('is-on');
      Sound.blip(196 * Math.pow(2, [0, 2, 4, 7, 9, 12, 14, 16][i] / 12), 0.12);
    }));
    list.addEventListener('pointerleave', () => {
      active = -1; list.classList.remove('is-hover'); peek.classList.remove('is-on');
      rows.forEach(r => r.classList.remove('is-on'));
    });

    register($('.work'), (dt, t) => {
      const x = Math.min(mouse.x + 24, innerWidth - w - 12);
      peek.style.transform = `translate(${x}px, ${mouse.y - h / 2}px)`;
      if (active < 0) return;
      const p = PROJECTS[active];
      ctx.fillStyle = p.color; ctx.fillRect(0, 0, w, h);
      dither(ctx, w, h, 4, (u, v) => RECIPES[p.recipe](u, v, t, w / h, 0), FG);
    });
  }

  /* ───────────── Case artwork: hold to speed it up ───────────── */
  function initCases() {
    $$('.case__art').forEach(canvas => {
      const recipe = RECIPES[canvas.dataset.recipe];
      const color = canvas.dataset.color;
      let ctx, w, h, t = Math.random() * 10, k = 0, hold = false;
      const size = () => ({ ctx, w, h } = fitCanvas(canvas));
      size(); addEventListener('resize', size);
      canvas.addEventListener('pointerdown', () => { hold = true; Sound.blip(330, 0.2); });
      addEventListener('pointerup', () => { hold = false; });
      const draw = dt => {
        k = lerp(k, hold ? 1 : 0, 0.06);
        t += dt * (1 + k * 3);
        ctx.fillStyle = color; ctx.fillRect(0, 0, w, h);
        dither(ctx, w, h, w < 500 ? 4 : 5, (u, v) => recipe(u, v, t, w / h, k), FG);
      };
      if (reduced) { draw(0); return; }
      register(canvas, draw);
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
        ctx.font = `${size}px ui-monospace, Menlo, Consolas, monospace`;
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
        ctx.font = '500 22px "Familjen Grotesk", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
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


  /* ───────────── Small things: clock, sound, copy email ───────────── */
  function initBits() {
    const clock = $('.js-clock');
    const tick = () => { clock.textContent = new Date().toLocaleTimeString('en-GB', { timeZone: 'Africa/Accra', hour: '2-digit', minute: '2-digit' }); };
    tick(); setInterval(tick, 10000);

    const sbtn = $('.js-sound');
    sbtn.addEventListener('click', () => {
      Sound.toggle();
      sbtn.setAttribute('aria-pressed', String(Sound.on));
      sbtn.textContent = Sound.on ? 'Sound on' : 'Sound off';
    });

    const note = $('.js-copied');
    let tt;
    $('.js-copy').addEventListener('click', async e => {
      const mail = e.currentTarget.dataset.mail;
      try { await navigator.clipboard.writeText(mail); note.textContent = 'Copied to your clipboard.'; }
      catch { note.textContent = 'Copy didn’t work here, sorry. The address is ' + mail + '.'; }
      clearTimeout(tt); tt = setTimeout(() => { note.textContent = ''; }, 3000);
    });
  }

  function boot() {
    initBits();
    initHero();
    initList();
    initCases();
    initLab();
    requestAnimationFrame(loop);
    if (document.fonts) document.fonts.ready.then(() => typeMask.build());
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
