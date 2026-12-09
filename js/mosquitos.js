/* ==========================================================================
   Home test — a one-hour countdown, mosquitos, liquid paint

   One requestAnimationFrame loop does everything; there are no timers or intervals, and
   nothing per mosquito or per stain. Mosquitos are plain objects drawn with 2D vectors on a
   canvas, so there are no elements to create or clean up.

   MOSQUITOS are seen from the side and fly like insects, not like things walking on a
   surface: a velocity that eases towards a wanted velocity (so they have a little mass),
   and a small state machine per mosquito: cruise (an arc), dart (a quick burst in a new
   direction), hover (hang in the air, bobbing). The body pitches with the climb and kicks
   at a dart, turns around by squeezing the drawing, and the wings beat all the time.

   PAINT. A click removes the mosquito and bursts paint: a blob that grows with a small
   overshoot and creeps a little, uneven splashes with beads at their tips, droplets that fly
   out and land. Then the paint runs: a few rivulets slide down by gravity, each with its own
   length, width and speed, surging, pausing (the paint gathers there) and sometimes letting
   go of a drop that keeps falling. Rivulets paint straight onto the permanent canvas as they
   move, so when one stops it is already a still mark: nothing keeps running afterwards.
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

  /* ---------------------------------------------------------------- size */
  var W = 0, H = 0, dpr = 1, maxMosquitos = 6;
  function resize() {
    var keep = null;
    if (stainCv.width > 0) {                           // the paint stays where it is when the window changes
      keep = document.createElement("canvas");
      keep.width = stainCv.width; keep.height = stainCv.height;
      keep.getContext("2d").drawImage(stainCv, 0, 0);
    }
    W = window.innerWidth; H = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    [stainCv, fxCv].forEach(function (c) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); });
    if (keep) { sctx.setTransform(1, 0, 0, 1, 0, 0); sctx.drawImage(keep, 0, 0); }
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    maxMosquitos = clamp(Math.round(W * H / 150000), 4, 10);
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
  var mosquitos = [], clock = 0, nextSpawn = 0.2, ptr = { x: -999, y: -999, on: false };
  var SPEED = reduce ? 0.6 : 1;

  function spawn() {
    var side = (Math.random() * 4) | 0, m = 70, x, y, h;
    if (side === 0) { x = -m; y = rand(0.15, 0.85) * H; h = rand(-0.5, 0.5); }
    else if (side === 1) { x = W + m; y = rand(0.15, 0.85) * H; h = Math.PI + rand(-0.5, 0.5); }
    else if (side === 2) { x = rand(0.15, 0.85) * W; y = -m; h = Math.PI / 2 + rand(-0.5, 0.5); }
    else { x = rand(0.15, 0.85) * W; y = H + m; h = -Math.PI / 2 + rand(-0.5, 0.5); }
    var base = rand(70, 120) * SPEED;
    mosquitos.push({
      x: x, y: y, vx: Math.cos(h) * base, vy: Math.sin(h) * base, base: base, size: rand(78, 98),
      state: 0, until: clock + rand(1.2, 2.6), th: h, thRate: rand(-0.5, 0.5), dartMul: 1,     // 0 cruise, 1 dart, 2 hover
      dartP: rand(0.15, 0.5), hoverP: rand(0.12, 0.40),                                          // each one has its own temperament
      bobF: rand(3.2, 6.2), bobA: rand(1.0, 3.0), ph: rand(0, TAU), flapF: rand(24, 32), flap: rand(0, TAU),
      face: Math.cos(h) >= 0 ? 1 : -1, pitch: 0, kick: 0, reactAt: 0,
      age: 0, life: rand(30, 52), entered: false, leaving: false
    });
  }

  function nextState(m) {
    var r = Math.random();
    if (r < m.hoverP) { m.state = 2; m.until = clock + rand(0.45, 1.5); }
    else if (r < m.hoverP + m.dartP) {                // a quick burst, in a new direction
      m.state = 1; m.until = clock + rand(0.18, 0.34); m.dartMul = rand(2.3, 3.3);
      m.th = Math.atan2(m.vy, m.vx) + rand(-1.7, 1.7);
      m.kick = (Math.cos(m.th) >= 0 ? 1 : -1) * rand(0.12, 0.26) * (Math.sin(m.th) >= 0 ? 1 : -1);
    } else { m.state = 0; m.until = clock + rand(0.9, 2.8); m.th = Math.atan2(m.vy, m.vx) + rand(-1.2, 1.2); m.thRate = rand(-0.9, 0.9); }
  }

  function updateMosquito(m, dt) {
    m.age += dt;
    var cx = W / 2, cy = H / 2, dx = 0, dy = 0, tau = 0.45;

    if (!m.entered && m.x > 40 && m.x < W - 40 && m.y > 40 && m.y < H - 40) m.entered = true;
    if (!m.entered && m.age > 7) m.entered = true;
    if (m.age > m.life) m.leaving = true;

    if (m.leaving) {                                  // fly off, away from the middle
      var a = Math.atan2(m.y - cy, m.x - cx);
      dx = Math.cos(a) * m.base * 1.5; dy = Math.sin(a) * m.base * 1.5; tau = 0.5;
    } else if (!m.entered) {                          // coming in
      dx = Math.cos(m.th) * m.base; dy = Math.sin(m.th) * m.base;
    } else {
      if (ptr.on && clock > m.reactAt) {               // the cursor comes close: it notices, and darts away
        var rx = m.x - ptr.x, ry = m.y - ptr.y;
        if (rx * rx + ry * ry < 150 * 150) {
          m.state = 1; m.until = clock + rand(0.2, 0.36); m.dartMul = rand(2.6, 3.4);
          m.th = Math.atan2(ry, rx) + rand(-0.45, 0.45);
          m.kick = (Math.cos(m.th) >= 0 ? 1 : -1) * 0.22 * (Math.sin(m.th) >= 0 ? 1 : -1);
          m.reactAt = clock + rand(0.9, 1.7);
        }
      }
      if (clock >= m.until) nextState(m);
      if (m.state === 0) {                            // cruise: a lazy arc, speed that breathes
        m.th += m.thRate * dt;
        var sp = m.base * (0.78 + 0.25 * Math.sin(clock * 1.9 + m.ph));
        dx = Math.cos(m.th) * sp; dy = Math.sin(m.th) * sp * 0.8; tau = 0.5;
      } else if (m.state === 1) {                     // dart
        dx = Math.cos(m.th) * m.base * m.dartMul; dy = Math.sin(m.th) * m.base * m.dartMul; tau = 0.09;
      } else {                                        // hover: hang there, drifting very slowly
        dx = Math.cos(clock * 0.7 + m.ph) * 9; dy = Math.sin(clock * 0.9 + m.ph) * 7; tau = 0.3;
      }
      var pad = 80, out = Math.max(pad - m.x, m.x - (W - pad), pad - m.y, m.y - (H - pad), 0);
      if (out > 0) {                                  // stay in the room: a soft push away from the walls
        var b = Math.atan2(cy - m.y, cx - m.x), k = Math.min(1, out / 90);
        dx += Math.cos(b) * m.base * 1.7 * k; dy += Math.sin(b) * m.base * 1.7 * k;
        if (m.state === 1) m.th = b;
      }
    }
    var f = 1 - Math.exp(-dt / tau);
    m.vx += (dx - m.vx) * f; m.vy += (dy - m.vy) * f;
    m.x += m.vx * dt; m.y += m.vy * dt;

    // body: turns around by squeezing, pitches with the climb, kicks into a dart
    var tf = m.vx > 16 ? 1 : m.vx < -16 ? -1 : m.face >= 0 ? 1 : -1;
    m.face += (tf - m.face) * (1 - Math.exp(-dt / 0.09));
    m.kick *= Math.exp(-dt / 0.28);
    var pt = Math.atan2(m.vy, Math.abs(m.vx) + 70) * 0.5 + m.kick + 0.05 * Math.sin(clock * 1.3 + m.ph);
    m.pitch += (pt - m.pitch) * (1 - Math.exp(-dt / 0.16));
    m.flap += TAU * m.flapF * (reduce ? 0.6 : 1) * dt * (1 + 0.15 * Math.sin(clock * 9 + m.ph));
  }

  /* ---- drawing: a mosquito from the side, drawn along its length S ------------------------------------------- */
  /* Black and white only, in the spirit of the reference collage: a heavy ink outline, a boldly banded abdomen,
     a spiral eye, a halftone-dotted thorax, banded legs, wings drawn in fine ink over white. */
  var INK = "#121110", PAPER = "#f7f6f2";

  function band(c, x0, y0, x1, y1, k0, k1, w) {       // a pale ring on a dark leg segment
    c.strokeStyle = PAPER; c.lineWidth = w * 0.62;
    c.beginPath(); c.moveTo(x0 + (x1 - x0) * k0, y0 + (y1 - y0) * k0); c.lineTo(x0 + (x1 - x0) * k1, y0 + (y1 - y0) * k1); c.stroke();
  }

  function leg(c, S, hx, hy, a1, a2, a3, wob, w, alpha) {
    var L1 = 0.27 * S, L2 = 0.36 * S, L3 = 0.30 * S;
    var x1 = hx + Math.cos(a1) * L1, y1 = hy + Math.sin(a1) * L1;
    var x2 = x1 + Math.cos(a2 + wob) * L2, y2 = y1 + Math.sin(a2 + wob) * L2;
    var x3 = x2 + Math.cos(a3 + wob * 1.6) * L3, y3 = y2 + Math.sin(a3 + wob * 1.6) * L3;
    c.globalAlpha *= alpha;
    c.strokeStyle = INK;
    c.lineWidth = w * 1.3; c.beginPath(); c.moveTo(hx, hy); c.lineTo(x1, y1); c.stroke();
    c.lineWidth = w; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
    c.lineWidth = w * 0.72; c.beginPath(); c.moveTo(x2, y2); c.lineTo(x3, y3); c.stroke();
    band(c, hx, hy, x1, y1, 0.52, 0.60, w * 1.3);
    band(c, x1, y1, x2, y2, 0.30, 0.38, w); band(c, x1, y1, x2, y2, 0.66, 0.74, w);
    band(c, x2, y2, x3, y3, 0.40, 0.50, w * 0.72); band(c, x2, y2, x3, y3, 0.78, 0.86, w * 0.72);
    c.beginPath(); c.arc(x2, y2, w * 0.7, 0, TAU); c.fillStyle = INK; c.fill();                       // the knee
    c.globalAlpha /= alpha;
  }

  function wing(c, S, ang, alpha, k, detail) {
    c.save();
    c.translate(0.005 * S, -0.095 * S);
    c.rotate(ang);
    c.scale(k, k);
    c.beginPath();
    c.moveTo(0, 0);
    c.bezierCurveTo(0.10 * S, -0.075 * S, 0.46 * S, -0.075 * S, 0.66 * S, -0.004 * S);
    c.bezierCurveTo(0.46 * S, 0.052 * S, 0.10 * S, 0.050 * S, 0, 0);
    c.fillStyle = "rgba(255, 255, 255, " + (0.55 * alpha) + ")";
    c.fill();
    c.strokeStyle = "rgba(18, 17, 16, " + (0.85 * alpha) + ")";
    c.lineWidth = Math.max(0.8, S * 0.011);
    c.stroke();
    if (detail) {                                      // veins and a fine scribble of ink, like the marker hatching of the reference
      c.strokeStyle = "rgba(18, 17, 16, " + (0.7 * alpha) + ")";
      c.lineWidth = Math.max(0.6, S * 0.006);
      c.beginPath(); c.moveTo(0.02 * S, 0); c.lineTo(0.60 * S, -0.004 * S); c.stroke();
      c.beginPath(); c.moveTo(0.08 * S, -0.012 * S); c.lineTo(0.50 * S, -0.045 * S); c.moveTo(0.10 * S, 0.008 * S); c.lineTo(0.50 * S, 0.034 * S); c.stroke();
      c.strokeStyle = "rgba(18, 17, 16, " + (0.42 * alpha) + ")";
      c.lineWidth = Math.max(0.5, S * 0.0045);
      c.beginPath();
      c.moveTo(0.12 * S, -0.03 * S);
      for (var z = 1; z <= 9; z++) c.lineTo((0.12 + z * 0.048) * S, (z % 2 ? -0.012 : -0.04) * S);
      c.stroke();
      c.beginPath();
      c.moveTo(0.12 * S, 0.026 * S);
      for (var z2 = 1; z2 <= 9; z2++) c.lineTo((0.12 + z2 * 0.046) * S, (z2 % 2 ? 0.008 : 0.032) * S);
      c.stroke();
    }
    c.restore();
  }

  var DOTS = [[-0.04, -0.06, 0.012], [0.02, -0.075, 0.009], [0.08, -0.05, 0.011], [-0.07, -0.01, 0.009], [0.0, -0.02, 0.013],
              [0.07, -0.005, 0.009], [-0.03, 0.04, 0.010], [0.04, 0.035, 0.008], [0.10, 0.02, 0.007]];

  function drawMosquito(c, m, alpha, grow) {
    var S = m.size * (grow || 1), t = clock, ph = m.ph;
    var bob = Math.sin(t * m.bobF + ph) * m.bobA, jx = Math.sin(t * 31 + ph) * 0.5;
    c.save();
    c.globalAlpha = alpha;
    c.translate(m.x + jx, m.y + bob);
    c.scale(m.face, 1);
    c.rotate(m.pitch);
    c.lineCap = "round"; c.lineJoin = "round";

    var wob0 = Math.sin(t * 2.6 + ph) * 0.12, wob1 = Math.sin(t * 2.9 + ph + 1.7) * 0.12, wob2 = Math.sin(t * 2.3 + ph + 3.1) * 0.14;
    var base = Math.PI + 0.38, amp = 0.62, fl = Math.sin(m.flap);

    // the far side: legs and wing, fainter
    leg(c, S, 0.09 * S, 0.06 * S, 0.50, 1.25, 1.70, wob0 + 0.1, S * 0.012, 0.5);
    leg(c, S, 0.01 * S, 0.07 * S, 1.30, 1.95, 2.30, wob1 + 0.1, S * 0.012, 0.5);
    leg(c, S, -0.06 * S, 0.07 * S, 2.05, 2.55, 2.85, wob2 + 0.1, S * 0.012, 0.5);
    wing(c, S, base + 0.16 + amp * 0.8 * Math.sin(m.flap + 0.9), 0.55, 0.92, false);

    // the abdomen: long and thin, white with bold black bands, bristles along the back
    var N = 14, i, tt, cxs, cys, ws, top = [], bot = [];
    for (i = 0; i <= N; i++) {
      tt = i / N;
      cxs = -0.09 * S - tt * 0.54 * S; cys = 0.012 * S + 0.055 * S * tt * tt;
      ws = 0.056 * S * (1 - 0.58 * Math.pow(tt, 1.4)) + 0.010 * S;
      top.push([cxs, cys - ws]); bot.push([cxs, cys + ws]);
    }
    c.beginPath(); c.moveTo(top[0][0], top[0][1]);
    for (i = 1; i <= N; i++) c.lineTo(top[i][0], top[i][1]);
    for (i = N; i >= 0; i--) c.lineTo(bot[i][0], bot[i][1]);
    c.closePath();
    c.fillStyle = PAPER; c.fill();
    c.fillStyle = INK;
    [[0, 2], [4, 6], [8, 10], [12, 14]].forEach(function (r) {
      c.beginPath(); c.moveTo(top[r[0]][0], top[r[0]][1]);
      for (var j = r[0] + 1; j <= r[1]; j++) c.lineTo(top[j][0], top[j][1]);
      for (var q = r[1]; q >= r[0]; q--) c.lineTo(bot[q][0], bot[q][1]);
      c.closePath(); c.fill();
    });
    c.strokeStyle = "rgba(18, 17, 16, 0.55)"; c.lineWidth = 0.005 * S;                              // fine hatching in the pale bands
    [3, 7, 11].forEach(function (k) {
      for (var h = -1; h <= 1; h++) {
        var hx = top[k][0] + h * 0.012 * S, hy = top[k][1] + 0.012 * S, hy2 = bot[k][1] - 0.012 * S;
        c.beginPath(); c.moveTo(hx + 0.01 * S, hy); c.lineTo(hx - 0.01 * S, hy2); c.stroke();
      }
    });
    c.strokeStyle = INK; c.lineWidth = 0.014 * S;
    c.beginPath(); c.moveTo(top[0][0], top[0][1]);
    for (i = 1; i <= N; i++) c.lineTo(top[i][0], top[i][1]);
    for (i = N; i >= 0; i--) c.lineTo(bot[i][0], bot[i][1]);
    c.closePath(); c.stroke();
    c.lineWidth = 0.006 * S;
    for (i = 1; i < N; i += 2) { c.beginPath(); c.moveTo(top[i][0], top[i][1]); c.lineTo(top[i][0] - 0.004 * S, top[i][1] - 0.024 * S); c.stroke(); }
    // the little balancing organ behind the thorax
    c.lineWidth = 0.009 * S;
    c.beginPath(); c.moveTo(-0.07 * S, 0.01 * S); c.lineTo(-0.115 * S, 0.055 * S); c.stroke();
    c.fillStyle = INK; c.beginPath(); c.arc(-0.118 * S, 0.058 * S, 0.014 * S, 0, TAU); c.fill();

    // the thorax: humped, black, with a halftone of white dots and a pale highlight
    c.fillStyle = INK;
    c.beginPath(); c.ellipse(0.03 * S, -0.018 * S, 0.125 * S, 0.105 * S, -0.1, 0, TAU); c.fill();
    c.fillStyle = PAPER;
    DOTS.forEach(function (d) { c.beginPath(); c.arc((0.03 + d[0]) * S, (-0.018 + d[1]) * S, d[2] * S, 0, TAU); c.fill(); });
    c.strokeStyle = "rgba(247, 246, 242, 0.7)"; c.lineWidth = 0.009 * S;
    c.beginPath(); c.arc(0.025 * S, -0.02 * S, 0.092 * S, Math.PI * 1.12, Math.PI * 1.55); c.stroke();

    // the head: black, with a spiral eye
    c.fillStyle = INK;
    c.beginPath(); c.arc(0.185 * S, 0.004 * S, 0.056 * S, 0, TAU); c.fill();
    c.strokeStyle = PAPER; c.lineWidth = 0.006 * S;
    c.beginPath();
    for (i = 0; i <= 22; i++) { var sa = i * 0.55, sr = (0.004 + i * 0.0011) * S; var sx = 0.195 * S + Math.cos(sa) * sr, sy = -0.004 * S + Math.sin(sa) * sr; if (i) c.lineTo(sx, sy); else c.moveTo(sx, sy); }
    c.stroke();

    // the proboscis: long, straight, thinning, pointing a little down; palps with ticks; two feathery antennae
    c.strokeStyle = INK;
    c.lineWidth = 0.021 * S; c.beginPath(); c.moveTo(0.225 * S, 0.014 * S); c.lineTo(0.40 * S, 0.046 * S); c.stroke();
    c.lineWidth = 0.012 * S; c.beginPath(); c.moveTo(0.40 * S, 0.046 * S); c.lineTo(0.63 * S, 0.089 * S); c.stroke();
    c.lineWidth = 0.009 * S;
    c.beginPath(); c.moveTo(0.215 * S, 0.028 * S); c.lineTo(0.37 * S, 0.064 * S); c.stroke();
    c.lineWidth = 0.005 * S;
    for (i = 1; i <= 4; i++) { var px = 0.215 * S + i * 0.04 * S, py = 0.028 * S + i * 0.009 * S; c.beginPath(); c.moveTo(px, py); c.lineTo(px - 0.004 * S, py + 0.02 * S); c.stroke(); }
    c.lineWidth = 0.009 * S;
    c.beginPath(); c.moveTo(0.21 * S, -0.03 * S); c.quadraticCurveTo(0.27 * S, -0.10 * S, 0.37 * S, -0.125 * S); c.stroke();
    c.beginPath(); c.moveTo(0.205 * S, -0.036 * S); c.quadraticCurveTo(0.25 * S, -0.115 * S, 0.33 * S, -0.158 * S); c.stroke();
    c.lineWidth = 0.005 * S;
    for (i = 1; i <= 5; i++) {
      var ax = 0.215 * S + i * 0.032 * S, ay = -0.034 * S - i * 0.0185 * S - Math.sin(i) * 0.002 * S;
      c.beginPath(); c.moveTo(ax, ay); c.lineTo(ax + 0.004 * S, ay - 0.026 * S); c.stroke();
    }

    // the near side: legs
    leg(c, S, 0.10 * S, 0.075 * S, 0.62, 1.40, 1.80, wob1, S * 0.014, 1);
    leg(c, S, 0.02 * S, 0.085 * S, 1.22, 1.85, 2.25, wob2, S * 0.014, 1);
    leg(c, S, -0.06 * S, 0.08 * S, 1.95, 2.50, 2.80, wob0, S * 0.014, 1);

    // the near wing: a faint fan for the beat, and the wing itself, in fine ink over white
    var a0 = base + amp * fl;
    wing(c, S, base - amp, 0.16, 1, false); wing(c, S, base, 0.16, 1, false); wing(c, S, base + amp, 0.16, 1, false);
    wing(c, S, a0, 1, 1, true);
    c.restore();
  }

  /* ---------------------------------------------------------------- paint */
  var growing = [], drops = [], pops = [], runs = [];

  function rBlob(n, wob) {                             // an uneven outline: a few soft lobes plus a little roughness
    var p1 = rand(0, TAU), p2 = rand(0, TAU), p3 = rand(0, TAU), a1 = rand(0.10, 0.22), a2 = rand(0.06, 0.16), a3 = rand(0.04, 0.10), out = [];
    for (var i = 0; i < n; i++) {
      var a = i / n * TAU;
      out.push(clamp(1 + a1 * Math.sin(2 * a + p1) + a2 * Math.sin(3 * a + p2) + a3 * Math.sin(5 * a + p3) + rand(-wob, wob), 0.55, 1.5));
    }
    return out;
  }

  function makeSplat(x, y, color) {
    var phi = rand(0, TAU), r = rand(20, 36), i;
    var lobes = [];                                    // small blobs fused to the main one
    for (i = 0; i < (rand(2, 4) | 0); i++) { var la = phi + rand(-1.4, 1.4) + (Math.random() < 0.4 ? Math.PI : 0); lobes.push({ a: la, d: rand(0.65, 1.0), r: rand(0.32, 0.6), rad: rBlob(12, 0.1) }); }
    var spikes = [], n = (rand(7, 12)) | 0;
    for (i = 0; i < n; i++) {
      var a = Math.random() < 0.6 ? phi + (Math.random() + Math.random() + Math.random() - 1.5) * 1.8 : rand(0, TAU);
      var len = 0.35 + Math.pow(Math.random(), 2) * 2.0;
      spikes.push({ a: a, len: len, w: rand(0.09, 0.2), bead: Math.random() < 0.55 ? rand(0.8, 1.3) : 0, br: rand(0.07, 0.15) });
    }
    var sats = [];
    for (i = 0; i < (rand(14, 26) | 0); i++) {
      var sa = Math.random() < 0.55 ? phi + rand(-1.1, 1.1) : rand(0, TAU);
      sats.push({ a: sa, d: 1.3 + Math.pow(Math.random(), 1.2) * 1.9, r: 0.03 + Math.pow(Math.random(), 3) * 0.14 });
    }
    return { x: x, y: y, r: r, color: color, rad: rBlob(22, 0.07), lobes: lobes, spikes: spikes, sats: sats, age: 0 };
  }

  function blobPath(c, x, y, r, rad) {
    var N = rad.length, pts = [], i;
    for (i = 0; i < N; i++) { var a = i / N * TAU; pts.push([x + Math.cos(a) * r * rad[i], y + Math.sin(a) * r * rad[i]]); }
    c.beginPath();
    c.moveTo((pts[N - 1][0] + pts[0][0]) / 2, (pts[N - 1][1] + pts[0][1]) / 2);
    for (i = 0; i < N; i++) { var p = pts[i], q = pts[(i + 1) % N]; c.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); }
    c.closePath();
  }

  function drawSplat(c, sp, g) {
    var x = sp.x, y = sp.y, r = sp.r * g;
    c.save();
    c.fillStyle = sp.color;
    blobPath(c, x, y, r, sp.rad); c.fill();
    sp.lobes.forEach(function (l) { blobPath(c, x + Math.cos(l.a) * r * l.d, y + Math.sin(l.a) * r * l.d, r * l.r, l.rad); c.fill(); });
    sp.spikes.forEach(function (s) {                   // splashes: tapered, thinning out, often ending in a bead
      var ca = Math.cos(s.a), sa = Math.sin(s.a), w = r * s.w * 1.4, e = r * (1 + s.len * 0.62);
      var bx = x + ca * r * 0.6, by = y + sa * r * 0.6;
      var mx = x + ca * (r + (e - r) * 0.5), my = y + sa * (r + (e - r) * 0.5);
      c.beginPath();
      c.moveTo(bx - sa * w, by + ca * w);
      c.quadraticCurveTo(mx - sa * w * 0.4, my + ca * w * 0.4, x + ca * e, y + sa * e);
      c.quadraticCurveTo(mx + sa * w * 0.4, my - ca * w * 0.4, bx + sa * w, by - ca * w);
      c.closePath(); c.fill();
      if (s.bead) { c.beginPath(); c.arc(x + ca * (e + r * s.bead * 0.22), y + sa * (e + r * s.bead * 0.22), Math.max(1, r * s.br), 0, TAU); c.fill(); }
    });
    sp.sats.forEach(function (s) {
      c.beginPath(); c.arc(x + Math.cos(s.a) * r * s.d, y + Math.sin(s.a) * r * s.d, Math.max(0.8, r * s.r), 0, TAU); c.fill();
    });
    c.globalAlpha = sp.color === "#151413" ? 0.10 : 0.2;     // a small wet glint
    c.fillStyle = "#ffffff";
    c.beginPath(); c.ellipse(x - r * 0.25, y - r * 0.28, r * 0.24, r * 0.15, -0.6, 0, TAU); c.fill();
    c.restore();
  }

  function splash(m) {
    var color = PALETTE[(Math.random() * PALETTE.length) | 0];
    var sp = makeSplat(m.x, m.y, color);
    growing.push(sp);
    pops.push({ m: { x: m.x, y: m.y, vx: 0, vy: 0, size: m.size, face: m.face, pitch: m.pitch, ph: m.ph, bobF: 0, bobA: 0, flap: m.flap }, age: 0 });
    var n = (rand(16, 26)) | 0;
    for (var i = 0; i < n; i++) {                      // droplets of very different sizes, flying out, more to one side
      var a = Math.random() < 0.5 ? sp.spikes[(Math.random() * sp.spikes.length) | 0].a + rand(-0.25, 0.25) : rand(0, TAU);
      var big = Math.random() < 0.18, v = big ? rand(90, 210) : rand(140, 420);
      drops.push({ x: m.x, y: m.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: big ? rand(3, 5.5) : rand(1.1, 3), color: color, age: 0, life: rand(0.22, 0.5) * (big ? 0.8 : 1) });
    }
    startRuns(sp);
  }

  /* ---- the paint runs ---------------------------------------------------------------------------------------- */
  var MAX_RUNS = 30;
  function startRuns(sp) {
    var n = (rand(3, 7)) | 0;
    if (runs.length > 18) n = Math.max(1, n - 3);
    for (var i = 0; i < n && runs.length < MAX_RUNS; i++) {
      var dx = rand(-0.8, 0.8) * sp.r, thick = Math.random() < 0.2;
      var y0 = sp.y + Math.sqrt(Math.max(0, 1 - (dx / sp.r) * (dx / sp.r))) * sp.r * 0.55;
      var maxLen = sp.r * (1.2 + Math.pow(Math.random(), 1.4) * 7.5) * (reduce ? 0.6 : 1);
      runs.push({
        kind: 0, x0: sp.x + dx, x: sp.x + dx, y: y0, w: (thick ? rand(5, 8) : rand(2.2, 4.6)) * (sp.r / 28),
        v0: rand(55, 130), vy: 0, len: 0, maxLen: maxLen, age: 0, delay: rand(0.2, 0.8), ph: rand(0, TAU),
        pauseAt: rand(0.15, 0.7) * maxLen, paused: false, pauseT: 0, nextDrip: rand(0.25, 0.8) * maxLen, drips: 0,
        color: sp.color, wc: 0
      });
    }
  }

  function bead(c, x, y, w, color) {                   // where a run stops, the paint has gathered
    c.fillStyle = color;
    c.beginPath(); c.ellipse(x, y + w * 0.15, w * 0.8, w * 1.0, 0, 0, TAU); c.fill();
    c.fillStyle = "rgba(255,255,255,0.16)";
    c.beginPath(); c.ellipse(x - w * 0.22, y - w * 0.05, w * 0.22, w * 0.34, 0, 0, TAU); c.fill();
  }

  function paintSegment(r, px, py) {
    sctx.strokeStyle = r.color;
    sctx.lineCap = "round";
    sctx.lineWidth = r.wc;
    sctx.beginPath(); sctx.moveTo(px, py); sctx.lineTo(r.x, r.y); sctx.stroke();
    sctx.strokeStyle = "rgba(255,255,255,0.09)";      // a thin wet shine along the run
    sctx.lineWidth = Math.max(0.6, r.wc * 0.22);
    sctx.beginPath(); sctx.moveTo(px - r.wc * 0.2, py); sctx.lineTo(r.x - r.wc * 0.2, r.y); sctx.stroke();
  }

  function updateRuns(dt) {
    for (var i = runs.length - 1; i >= 0; i--) {
      var r = runs[i];
      r.age += dt;
      if (r.age < r.delay) continue;
      var u = r.len / r.maxLen, px = r.x, py = r.y, step;
      if (r.kind === 0) {
        var pulse = 0.55 + 0.45 * Math.pow(Math.sin(r.age * 1.7 + r.ph), 2);
        var tail = u > 0.8 ? Math.max(0, 1 - (u - 0.8) / 0.2) : 1;                   // it slows down as it runs out
        var v = r.v0 * pulse * tail * (0.5 + 0.5 * (1 - u));
        if (r.pauseT > 0) { r.pauseT -= dt; v = 0; r.w += dt * 0.7; }                 // it stops, and the paint piles up
        else if (!r.paused && r.len > r.pauseAt) { r.paused = true; r.pauseT = rand(0.4, 1.1); }
        step = v * dt;
        r.len += step; r.y += step;
        r.x = r.x0 + Math.sin(r.len * 0.045 + r.ph) * r.w * 0.35;
        r.wc = r.w * (0.72 + 0.42 * u);
        if (r.drips < 2 && r.len > r.nextDrip && runs.length < MAX_RUNS) {            // a drop lets go and keeps falling
          r.drips++; r.nextDrip = r.len + rand(0.25, 0.7) * r.maxLen;
          runs.push({ kind: 1, x: r.x, y: r.y, w: r.wc * rand(0.55, 0.85), vy: rand(20, 50), len: 0, maxLen: rand(26, 90), age: 0, delay: 0, color: r.color, wc: 0 });
        }
        paintSegment(r, px, py);
        if ((v < 1.2 && r.pauseT <= 0 && u > 0.5) || r.len >= r.maxLen) { bead(sctx, r.x, r.y, r.wc, r.color); runs.splice(i, 1); }
      } else {
        r.vy += 300 * dt;
        step = r.vy * dt;
        r.len += step; r.y += step;
        r.wc = r.w * (1 - 0.35 * r.len / r.maxLen);
        paintSegment(r, px, py);
        if (r.len >= r.maxLen) { bead(sctx, r.x, r.y, r.wc * 0.9, r.color); runs.splice(i, 1); }
      }
    }
  }

  /* ---- bursts ------------------------------------------------------------------------------------------------ */
  var GROW = 0.2, SETTLE = 1.4;
  function growth(age) {                              // a quick expansion with a small overshoot, then a slow creep
    if (age < GROW) { var k = age / GROW, c1 = 1.9; return 1 + (c1 + 1) * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); }
    var q = Math.min(1, (age - GROW) / (SETTLE - GROW));
    return 1 + 0.07 * (1 - Math.pow(1 - q, 2));
  }

  function updateFx(dt) {
    var i;
    for (i = growing.length - 1; i >= 0; i--) {
      var sp = growing[i];
      sp.age += dt;
      if (sp.age >= SETTLE) { drawSplat(sctx, sp, growth(SETTLE)); growing.splice(i, 1); }   // done: it becomes part of the permanent layer
    }
    for (i = drops.length - 1; i >= 0; i--) {
      var d = drops[i];
      d.age += dt;
      var drag = Math.exp(-dt * 5.2);
      d.vx *= drag; d.vy = d.vy * drag + 60 * dt;       // a little weight
      d.x += d.vx * dt; d.y += d.vy * dt;
      if (d.age >= d.life) {                           // lands as a small splash that stays; a big one may run a little
        sctx.fillStyle = d.color; sctx.globalAlpha = 0.93;
        sctx.beginPath(); sctx.ellipse(d.x, d.y, d.r * 0.85, d.r * 0.7, rand(0, Math.PI), 0, TAU); sctx.fill();
        sctx.globalAlpha = 1;
        if (d.r > 3.2 && runs.length < MAX_RUNS - 2) runs.push({ kind: 1, x: d.x, y: d.y, w: d.r * 0.7, vy: rand(10, 25), len: 0, maxLen: rand(10, 34), age: 0, delay: rand(0.1, 0.5), color: d.color, wc: 0 });
        drops.splice(i, 1);
      }
    }
    for (i = pops.length - 1; i >= 0; i--) { pops[i].age += dt; if (pops[i].age > 0.1) pops.splice(i, 1); }
    updateRuns(dt);
  }

  function drawFx() {
    growing.forEach(function (sp) { drawSplat(fctx, sp, growth(sp.age)); });
    mosquitos.forEach(function (m) { drawMosquito(fctx, m, 1, 1); });
    pops.forEach(function (p) { var k = p.age / 0.1; drawMosquito(fctx, p.m, 1 - k, 1 + k * 0.35); });
    drops.forEach(function (d) {                       // flying drops are stretched along their motion
      var sp = Math.hypot(d.vx, d.vy), ang = Math.atan2(d.vy, d.vx), st = 1 + Math.min(1.6, sp / 380);
      fctx.fillStyle = d.color;
      fctx.beginPath(); fctx.ellipse(d.x, d.y, d.r * st, d.r * (1 - 0.3 * d.age / d.life), ang, 0, TAU); fctx.fill();
    });
  }

  /* ---------------------------------------------------------------- input */
  function hit(px, py) {
    var best = -1, bd = 1e9;
    for (var i = 0; i < mosquitos.length; i++) {
      var m = mosquitos[i], r = Math.max(34, m.size * 0.5);
      var dx = px - (m.x - m.face * m.size * 0.1), dy = py - (m.y + 2), d = dx * dx + dy * dy;
      if (d < r * r && d < bd) { bd = d; best = i; }
    }
    return best;
  }
  function pos(e) { var r = fxCv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }

  fxCv.addEventListener("pointerdown", function (e) {
    var p = pos(e), i = hit(p[0], p[1]);
    if (i < 0) return;
    splash(mosquitos.splice(i, 1)[0]);
  });

  fxCv.addEventListener("pointerleave", function () { ptr.on = false; });
  var overOne = false;
  fxCv.addEventListener("pointermove", function (e) {
    if (e.pointerType === "touch") return;
    var p = pos(e), over = hit(p[0], p[1]) >= 0;
    ptr.x = p[0]; ptr.y = p[1]; ptr.on = true;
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

    if (clock >= nextSpawn && mosquitos.length < maxMosquitos) { spawn(); nextSpawn = clock + rand(1.2, 3.2); }
    for (var a = 0; a < mosquitos.length; a++) {        // they keep a little distance from each other
      for (var b = a + 1; b < mosquitos.length; b++) {
        var p = mosquitos[a], q = mosquitos[b], ex = q.x - p.x, ey = q.y - p.y, ed = Math.sqrt(ex * ex + ey * ey) || 1, min = 90;
        if (ed < min) { var f = (min - ed) / min * 260 * dt; p.vx -= ex / ed * f; p.vy -= ey / ed * f; q.vx += ex / ed * f; q.vy += ey / ed * f; }
      }
    }
    for (var i = mosquitos.length - 1; i >= 0; i--) {
      var m = mosquitos[i];
      updateMosquito(m, dt);
      if (m.leaving && (m.x < -120 || m.x > W + 120 || m.y < -120 || m.y > H + 120)) mosquitos.splice(i, 1);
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
