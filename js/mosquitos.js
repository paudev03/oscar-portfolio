/* ==========================================================================
   Home test — a one-hour countdown, mosquitos, paint

   One requestAnimationFrame loop does everything; there are no timers or intervals, and
   nothing per mosquito. Mosquitos are plain objects drawn with 2D vectors on a canvas (no
   elements to create or clean up). Paint stains are drawn once onto their own canvas and
   stay for the session; they are kept as a short list so they can be redrawn on resize.

   - Mosquitos enter from any edge, fly with a smoothed turn rate (a wander, a small loop,
     a zigzag) and a speed that breathes, stay on screen, and eventually fly off again.
   - Clicking one removes it at once and bursts paint: a blob that grows, droplets that
     fly out and land as dots, and a permanent stain of a random colour.
   - Reduced motion: slower flight, softer wings.
   ========================================================================== */
(function () {
  "use strict";

  var stage = document.querySelector(".mq-stage");
  if (!stage) return;
  var stainCv = document.getElementById("mq-stains");
  var fxCv = document.getElementById("mq-fx");
  var sctx = stainCv.getContext("2d");
  var fctx = fxCv.getContext("2d");
  var hEl = document.getElementById("mq-h"), mEl = document.getElementById("mq-m"), sEl = document.getElementById("mq-s");
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var PALETTE = ["#e0332b", "#151413", "#f5c518", "#2fa84f", "#2563eb"];   // red, black, yellow, green, blue
  var TAU = Math.PI * 2;

  function rand(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function angDiff(a, b) { var d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }

  /* ---------------------------------------------------------------- size */
  var W = 0, H = 0, dpr = 1, maxMosquitos = 6;
  function resize() {
    W = window.innerWidth; H = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    [stainCv, fxCv].forEach(function (c) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); });
    maxMosquitos = clamp(Math.round(W * H / 130000), 4, 12);
    redrawStains();
  }

  /* ---------------------------------------------------------------- countdown */
  var END = Date.now() + 3600 * 1000, lastRem = -1;
  function two(n) { return n < 10 ? "0" + n : "" + n; }
  function tick() {
    var rem = Math.max(0, Math.ceil((END - Date.now()) / 1000));
    if (rem === lastRem) return;
    lastRem = rem;
    hEl.textContent = two(Math.floor(rem / 3600));
    mEl.textContent = two(Math.floor(rem % 3600 / 60));
    sEl.textContent = two(rem % 60);
  }

  /* ---------------------------------------------------------------- mosquitos */
  var mosquitos = [], clock = 0, nextSpawn = 0.2;
  var SPEED = reduce ? 0.55 : 1;

  function spawn() {
    var side = (Math.random() * 4) | 0, m = 50, x, y, h;
    if (side === 0) { x = -m; y = rand(0.12, 0.88) * H; h = rand(-0.6, 0.6); }
    else if (side === 1) { x = W + m; y = rand(0.12, 0.88) * H; h = Math.PI + rand(-0.6, 0.6); }
    else if (side === 2) { x = rand(0.12, 0.88) * W; y = -m; h = Math.PI / 2 + rand(-0.6, 0.6); }
    else { x = rand(0.12, 0.88) * W; y = H + m; h = -Math.PI / 2 + rand(-0.6, 0.6); }
    var r = Math.random();
    mosquitos.push({
      x: x, y: y, h: h, speed: 0, base: rand(85, 150), size: rand(32, 42),
      mode: r < 0.55 ? 0 : r < 0.78 ? 1 : 2,            // wander, a small loop, a zigzag
      turn: 0, turnT: 0, nextTurn: clock + rand(0.3, 1.2),
      loopUntil: 0, loopDir: 1, loopRate: 3,
      zA: rand(1.6, 2.6), zF: rand(0.55, 1.0),
      p1: rand(0, TAU), p2: rand(0, TAU), flap: rand(0, TAU), flapRate: rand(48, 62),
      age: 0, life: rand(26, 46), entered: false, leaving: false
    });
    // a loop-the-loop starts from wandering
    if (mosquitos[mosquitos.length - 1].mode === 1) { var q = mosquitos[mosquitos.length - 1]; q.loopUntil = clock + rand(1.2, 2.0); q.loopDir = Math.random() < 0.5 ? -1 : 1; q.loopRate = rand(2.6, 3.8); }
  }

  function updateMosquito(m, dt) {
    m.age += dt;
    // what it wants to do with its heading
    if (m.mode === 1) {
      if (clock < m.loopUntil) m.turnT = m.loopDir * m.loopRate;
      else { m.mode = 0; m.nextTurn = clock; }
    } else if (m.mode === 2) {
      m.turnT = m.zA * Math.sin(clock * m.zF * TAU + m.p1);
    }
    if (m.mode === 0 && clock >= m.nextTurn) {
      m.turnT = rand(-1.7, 1.7);
      m.nextTurn = clock + rand(0.6, 2.2);
      if (Math.random() < 0.10) { m.mode = 1; m.loopUntil = clock + rand(1.0, 1.9); m.loopDir = Math.random() < 0.5 ? -1 : 1; m.loopRate = rand(2.6, 3.8); }
    }
    m.turn += (m.turnT - m.turn) * (1 - Math.exp(-dt / 0.25));
    m.h += m.turn * dt;

    var cx = W / 2, cy = H / 2;
    if (!m.entered && m.x > 24 && m.x < W - 24 && m.y > 24 && m.y < H - 24) m.entered = true;
    if (!m.entered && m.age > 6) m.entered = true;
    if (m.age > m.life) m.leaving = true;

    if (m.leaving) {                                  // fly off, away from the middle
      m.h += angDiff(m.h, Math.atan2(m.y - cy, m.x - cx)) * Math.min(1, dt * 2.2);
    } else if (m.entered) {                           // stay on screen: a soft push back from the edges
      var pad = 44;
      var out = Math.max(pad - m.x, m.x - (W - pad), pad - m.y, m.y - (H - pad), 0);
      if (out > 0) m.h += angDiff(m.h, Math.atan2(cy - m.y, cx - m.x)) * Math.min(1, out / 60) * Math.min(1, dt * 3.5);
    }

    var sp = m.base * SPEED * (0.8 + 0.28 * Math.sin(clock * 1.7 + m.p1) + 0.12 * Math.sin(clock * 4.1 + m.p2));
    m.speed += (sp - m.speed) * (1 - Math.exp(-dt / 0.2));
    m.x += Math.cos(m.h) * m.speed * dt;
    m.y += Math.sin(m.h) * m.speed * dt;
    m.flap += m.flapRate * (reduce ? 0.5 : 1) * dt;
  }

  /* a simple, readable mosquito: striped abdomen, thorax, head with a long proboscis, flapping wings, trailing legs */
  function drawMosquito(c, m, scale, alpha) {
    var S = m.size * scale, t = clock;
    c.save();
    c.globalAlpha = alpha;
    c.translate(m.x, m.y + Math.sin(t * 38 + m.p2) * 0.7);   // a tiny buzz
    c.rotate(m.h);

    // legs
    c.strokeStyle = "#2a2826";
    c.lineWidth = Math.max(1, S * 0.03);
    c.lineCap = "round";
    var legA = [0.95, 1.55, 2.15];
    for (var i = 0; i < 3; i++) {
      for (var side = -1; side <= 1; side += 2) {
        var a = legA[i] * side, w = Math.sin(t * 7 + i * 1.3 + side) * 0.18;
        var kx = 0.03 * S + Math.cos(a) * 0.30 * S, ky = Math.sin(a) * 0.30 * S;
        var ex = kx - 0.22 * S + w * S * 0.2, ey = ky + side * 0.20 * S + w * S * 0.3;
        c.beginPath(); c.moveTo(0.03 * S, side * 0.05 * S); c.lineTo(kx, ky); c.lineTo(ex, ey); c.stroke();
      }
    }

    // wings
    var fl = Math.sin(m.flap), wob = fl * 0.20;
    c.fillStyle = "rgba(170, 182, 196, 0.38)";
    c.strokeStyle = "rgba(70, 80, 92, 0.55)";
    c.lineWidth = Math.max(0.8, S * 0.022);
    for (var s2 = -1; s2 <= 1; s2 += 2) {
      c.save();
      c.translate(0.02 * S, s2 * 0.05 * S);
      c.rotate(s2 * (0.85 + wob));
      c.beginPath();
      c.ellipse(-0.20 * S, 0, 0.27 * S, 0.075 * S * (0.65 + 0.35 * Math.abs(fl)), 0, 0, TAU);
      c.fill(); c.stroke();
      c.restore();
    }

    // abdomen, with pale bands
    c.fillStyle = "#23211f";
    c.beginPath(); c.ellipse(-0.36 * S, 0, 0.34 * S, 0.085 * S, 0, 0, TAU); c.fill();
    c.strokeStyle = "#9a958a";
    c.lineWidth = Math.max(1, S * 0.026);
    for (var b = 0; b < 3; b++) {
      var bx = -0.22 * S - b * 0.12 * S, bh = 0.07 * S * (1 - b * 0.16);
      c.beginPath(); c.moveTo(bx, -bh); c.lineTo(bx, bh); c.stroke();
    }
    // thorax, head
    c.fillStyle = "#2f2d2a";
    c.beginPath(); c.ellipse(0.05 * S, 0, 0.16 * S, 0.11 * S, 0, 0, TAU); c.fill();
    c.fillStyle = "#1a1918";
    c.beginPath(); c.arc(0.25 * S, 0, 0.075 * S, 0, TAU); c.fill();
    // proboscis and antennae
    c.strokeStyle = "#151413";
    c.lineWidth = Math.max(1, S * 0.032);
    c.beginPath(); c.moveTo(0.30 * S, 0); c.lineTo(0.60 * S, 0.01 * S); c.stroke();
    c.lineWidth = Math.max(0.8, S * 0.02);
    c.beginPath(); c.moveTo(0.28 * S, -0.04 * S); c.lineTo(0.42 * S, -0.13 * S); c.moveTo(0.28 * S, 0.04 * S); c.lineTo(0.42 * S, 0.13 * S); c.stroke();
    c.restore();
  }

  /* ---------------------------------------------------------------- paint */
  var growing = [], drops = [], pops = [], stains = [], dots = [];   // stains/dots: permanent, kept for redrawing on resize

  function makeSplat(x, y, color) {
    var N = 16, rad = [], i;
    for (i = 0; i < N; i++) rad.push(rand(0.72, 1.22));
    var streaks = [], sats = [], ns = (rand(5, 9)) | 0, nt = (rand(5, 10)) | 0;
    for (i = 0; i < ns; i++) streaks.push({ a: rand(0, TAU), len: rand(0.6, 1.7), w: rand(0.10, 0.20) });
    for (i = 0; i < nt; i++) sats.push({ a: rand(0, TAU), d: rand(1.25, 2.1), r: rand(0.05, 0.16) });
    return { nx: x / W, ny: y / H, r: rand(18, 34), color: color, alpha: rand(0.82, 0.97), rad: rad, streaks: streaks, sats: sats, age: 0 };
  }

  function blobPath(c, x, y, r, rad) {
    var N = rad.length, pts = [], i;
    for (i = 0; i < N; i++) { var a = i / N * TAU; pts.push([x + Math.cos(a) * r * rad[i], y + Math.sin(a) * r * rad[i]]); }
    c.beginPath();
    c.moveTo((pts[N - 1][0] + pts[0][0]) / 2, (pts[N - 1][1] + pts[0][1]) / 2);
    for (i = 0; i < N; i++) { var p = pts[i], q = pts[(i + 1) % N]; c.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); }
    c.closePath();
  }

  function drawSplat(c, sp, k) {
    var x = sp.nx * W, y = sp.ny * H;
    var g = k >= 1 ? 1 : (1 - Math.pow(1 - k, 3)) * 1.05;     // grows quickly, settles
    var r = sp.r * g;
    c.save();
    c.globalAlpha = sp.alpha;
    c.fillStyle = sp.color;
    c.strokeStyle = sp.color;
    c.lineCap = "round";
    blobPath(c, x, y, r, sp.rad); c.fill();
    // streaks and satellite drops, which reach further as it grows
    sp.streaks.forEach(function (s) {                  // tapered splashes
      var ca = Math.cos(s.a), sa = Math.sin(s.a), w = r * s.w * 1.5, e = r * (1 + s.len * 0.55);
      var bx = x + ca * r * 0.7, by = y + sa * r * 0.7;
      c.beginPath();
      c.moveTo(bx - sa * w, by + ca * w);
      c.quadraticCurveTo(x + ca * (r + (e - r) * 0.55) - sa * w * 0.35, y + sa * (r + (e - r) * 0.55) + ca * w * 0.35, x + ca * e, y + sa * e);
      c.quadraticCurveTo(x + ca * (r + (e - r) * 0.55) + sa * w * 0.35, y + sa * (r + (e - r) * 0.55) - ca * w * 0.35, bx + sa * w, by - ca * w);
      c.closePath(); c.fill();
    });
    sp.sats.forEach(function (s) {
      c.beginPath(); c.arc(x + Math.cos(s.a) * r * s.d, y + Math.sin(s.a) * r * s.d, Math.max(0.8, r * s.r), 0, TAU); c.fill();
    });
    // a lighter wet centre, so they are not all flat
    c.globalAlpha = sp.color === "#151413" ? 0.10 : 0.20;
    c.fillStyle = "#ffffff";
    c.beginPath(); c.arc(x - r * 0.22, y - r * 0.24, r * 0.26, 0, TAU); c.fill();
    c.restore();
  }

  function drawDot(c, d) {
    c.globalAlpha = d.a; c.fillStyle = d.color;
    c.beginPath(); c.arc(d.nx * W, d.ny * H, d.r, 0, TAU); c.fill();
    c.globalAlpha = 1;
  }

  function redrawStains() {
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sctx.clearRect(0, 0, W, H);
    stains.forEach(function (sp) { drawSplat(sctx, sp, 1); });
    dots.forEach(function (d) { drawDot(sctx, d); });
  }

  function burst(m) {
    var color = PALETTE[(Math.random() * PALETTE.length) | 0];
    var sp = makeSplat(m.x, m.y, color);
    growing.push(sp);
    pops.push({ m: { x: m.x, y: m.y, h: m.h, size: m.size, p1: m.p1, p2: m.p2, flap: m.flap }, age: 0 });
    var n = (rand(12, 20)) | 0;
    for (var i = 0; i < n; i++) {
      var a = rand(0, TAU), v = rand(110, 340);
      drops.push({ x: m.x, y: m.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: rand(1.4, 4.4), color: color, age: 0, life: rand(0.26, 0.5) });
    }
  }

  function updateFx(dt) {
    var i;
    for (i = growing.length - 1; i >= 0; i--) {
      var sp = growing[i];
      sp.age += dt;
      if (sp.age >= 0.22) {                            // done growing: commit it to the permanent layer
        drawSplat(sctx, sp, 1);
        stains.push(sp);
        growing.splice(i, 1);
      }
    }
    for (i = drops.length - 1; i >= 0; i--) {
      var d = drops[i];
      d.age += dt;
      var drag = Math.exp(-dt * 5.5);
      d.vx *= drag; d.vy *= drag;
      d.x += d.vx * dt; d.y += d.vy * dt;
      if (d.age >= d.life) {                           // lands as a small dot, which stays
        var dot = { nx: d.x / W, ny: d.y / H, r: d.r * 0.8, color: d.color, a: 0.92 };
        drawDot(sctx, dot);
        dots.push(dot);
        drops.splice(i, 1);
      }
    }
    for (i = pops.length - 1; i >= 0; i--) {
      pops[i].age += dt;
      if (pops[i].age > 0.1) pops.splice(i, 1);
    }
  }

  function drawFx() {
    var i;
    growing.forEach(function (sp) { drawSplat(fctx, sp, sp.age / 0.22); });
    mosquitos.forEach(function (m) { drawMosquito(fctx, m, 1, 1); });
    pops.forEach(function (p) { var k = p.age / 0.1; drawMosquito(fctx, p.m, 1 + k * 0.45, 1 - k); });
    drops.forEach(function (d) {
      fctx.fillStyle = d.color;
      fctx.beginPath(); fctx.arc(d.x, d.y, d.r * (1 - 0.35 * d.age / d.life), 0, TAU); fctx.fill();
    });
  }

  /* ---------------------------------------------------------------- input */
  function hit(px, py) {
    var best = -1, bd = 1e9;
    for (var i = 0; i < mosquitos.length; i++) {
      var m = mosquitos[i], r = Math.max(28, m.size * 0.85);
      var dx = px - (m.x - Math.cos(m.h) * m.size * 0.12), dy = py - (m.y - Math.sin(m.h) * m.size * 0.12), d = dx * dx + dy * dy;
      if (d < r * r && d < bd) { bd = d; best = i; }
    }
    return best;
  }
  function pos(e) { var r = fxCv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }

  fxCv.addEventListener("pointerdown", function (e) {
    var p = pos(e), i = hit(p[0], p[1]);
    if (i < 0) return;
    var m = mosquitos.splice(i, 1)[0];
    burst(m);
  });

  var overOne = false;
  fxCv.addEventListener("pointermove", function (e) {
    if (e.pointerType === "touch") return;
    var p = pos(e), over = hit(p[0], p[1]) >= 0;
    if (over !== overOne) { overOne = over; fxCv.style.cursor = over ? "pointer" : "default"; }
  }, { passive: true });

  /* ---------------------------------------------------------------- loop */
  var last = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    clock += dt;
    tick();

    if (clock >= nextSpawn && mosquitos.length < maxMosquitos) { spawn(); nextSpawn = clock + rand(1.0, 2.8); }
    for (var i = mosquitos.length - 1; i >= 0; i--) {
      var m = mosquitos[i];
      updateMosquito(m, dt);
      if (m.leaving && (m.x < -90 || m.x > W + 90 || m.y < -90 || m.y > H + 90)) mosquitos.splice(i, 1);
    }
    updateFx(dt);

    fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fctx.clearRect(0, 0, W, H);
    drawFx();
  }

  window.addEventListener("resize", resize, { passive: true });
  resize();
  tick();
  spawn(); spawn();
  requestAnimationFrame(frame);
})();
