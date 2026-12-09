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
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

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
  /* The clock is built from digit columns that slide (an odometer). Each column holds two runs of 9..0, so
     a digit that goes round (0 -> 9) keeps rolling the same way and is then put back without a transition.
     Only transforms change, once a second. */
  var END = Date.now() + 3600 * 1000, lastRem = -1;
  var clockEl = document.getElementById("mq-time"), barEl = document.getElementById("mq-barfill"), srEl = document.getElementById("mq-sr");
  var slots = [];
  function two(n) { return n < 10 ? "0" + n : "" + n; }

  function buildClock() {
    clockEl.textContent = "";
    for (var i = 0; i < 6; i++) {
      if (i === 2 || i === 4) {
        var sep = document.createElement("span"); sep.className = "mq-sep";
        sep.appendChild(document.createElement("i")); sep.appendChild(document.createElement("i"));
        clockEl.appendChild(sep);
      }
      var d = document.createElement("span"); d.className = "mq-d";
      var col = document.createElement("span");
      for (var k = 0; k < 20; k++) { var b = document.createElement("b"); b.textContent = String(9 - (k % 10)); col.appendChild(b); }
      d.appendChild(col); clockEl.appendChild(d);
      slots.push({ col: col, val: -1, idx: 0 });
    }
    slots.forEach(function (s) {
      s.col.addEventListener("transitionend", function () {       // back to the first run, unseen
        if (s.idx >= 10) { s.idx -= 10; s.col.classList.add("is-still"); s.col.style.transform = "translateY(" + (-s.idx * 1.12) + "em)"; void s.col.offsetWidth; s.col.classList.remove("is-still"); }
      });
    });
  }

  function setDigit(s, v, instant) {
    if (v === s.val) return;
    var wrapped = s.val >= 0 && v > s.val;                         // it counts down, so a bigger digit means it went round
    s.idx = 9 - v + (wrapped ? 10 : 0);
    if (instant) s.col.classList.add("is-still");
    s.col.style.transform = "translateY(" + (-s.idx * 1.12) + "em)";
    if (instant) { void s.col.offsetWidth; s.col.classList.remove("is-still"); }
    s.val = v;
  }

  function tick() {
    var rem = Math.max(0, Math.ceil((END - Date.now()) / 1000));
    if (rem === lastRem) return;
    var first = lastRem < 0;
    lastRem = rem;
    var h = Math.floor(rem / 3600), m = Math.floor(rem % 3600 / 60), sec = rem % 60;
    var digits = [Math.floor(h / 10), h % 10, Math.floor(m / 10), m % 10, Math.floor(sec / 10), sec % 10];
    for (var i = 0; i < 6; i++) setDigit(slots[i], digits[i], first || reduce);
    barEl.style.transform = "scaleX(" + (rem / 3600).toFixed(5) + ")";
    srEl.textContent = two(h) + ":" + two(m) + ":" + two(sec);
  }
  buildClock();

  /* ---------------------------------------------------------------- mosquitos */
  var mosquitos = [], clock = 0, nextSpawn = 0.2, ptr = { x: -999, y: -999, on: false };
  var gold = null, nextGold = rand(14, 30);          // at most one golden mosquito, and it does not come often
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

  /* ---- the golden mosquito: faster, restless, it notices the cursor from further away and bolts, it leaves
     the screen and comes back somewhere else. It is hard but fair: it needs a moment to react (a quick flick
     can catch it), it does not always notice, it pauses to recover after every bolt, and it cannot keep it up. */
  function spawnGold() {
    var side = (Math.random() * 4) | 0, mg = 80, x, y, h;
    if (side === 0) { x = -mg; y = rand(0.15, 0.85) * H; h = rand(-0.5, 0.5); }
    else if (side === 1) { x = W + mg; y = rand(0.15, 0.85) * H; h = Math.PI + rand(-0.5, 0.5); }
    else if (side === 2) { x = rand(0.15, 0.85) * W; y = -mg; h = Math.PI / 2 + rand(-0.5, 0.5); }
    else { x = rand(0.15, 0.85) * W; y = H + mg; h = -Math.PI / 2 + rand(-0.5, 0.5); }
    var base = rand(520, 620) * SPEED;
    gold = {
      gold: true, x: x, y: y, vx: Math.cos(h) * base, vy: Math.sin(h) * base, base: base, size: rand(84, 94),
      state: 0, until: clock + 0.6, th: h, thRate: 0, dartMul: 1, bobF: rand(4, 6.5), bobA: rand(1.2, 2.6), ph: rand(0, TAU),
      flapF: rand(30, 36), flap: rand(0, TAU), face: Math.cos(h) >= 0 ? 1 : -1, pitch: 0, kick: 0,
      age: 0, entered: false, leaving: false, visibleUntil: clock + rand(9, 17), threat: 0, reactAt: 0, reactDelay: 0.01,
      fleeing: false, flees: 0, nextAfter: 0
    };
    mosquitos.push(gold);
  }

  function updateGold(m, dt) {
    m.age += dt;
    var cx = W / 2, cy = H / 2, dx = 0, dy = 0, tau = 0.2;
    if (!m.entered && m.x > 50 && m.x < W - 50 && m.y > 50 && m.y < H - 50) m.entered = true;
    if (!m.entered && m.age > 6) m.entered = true;
    if (m.entered && !m.leaving && clock > m.visibleUntil) { m.leaving = true; m.nextAfter = clock + rand(8, 24); }

    var ddx = m.x - ptr.x, ddy = m.y - ptr.y, near = ptr.on && ddx * ddx + ddy * ddy < 560 * 560;
    if (m.leaving) {                                  // slip away, away from the cursor if it is about
      var a = ptr.on ? Math.atan2(ddy, ddx) : Math.atan2(m.y - cy, m.x - cx);
      if (!ptr.on || !near) a = Math.atan2(m.y - cy, m.x - cx);
      dx = Math.cos(a) * m.base * 1.7; dy = Math.sin(a) * m.base * 1.7; tau = 0.3;
    } else if (!m.entered) {
      dx = Math.cos(m.th) * m.base; dy = Math.sin(m.th) * m.base; tau = 0.3;
    } else {
      // it feels the cursor coming: after a short reaction time, usually, it bolts the other way
      if (near) {
        if (!m.threat) { m.threat = clock; m.reactDelay = rand(0, 0.02); m.notices = true; }       // it does not always notice
        if (m.notices && clock - m.threat >= m.reactDelay && clock > m.reactAt) {
          m.state = 1; m.fleeing = true; m.until = clock + rand(0.3, 0.5); m.dartMul = rand(2.6, 3.0);
          m.th = Math.atan2(ddy, ddx) + rand(-0.35, 0.35);
          m.kick = (Math.cos(m.th) >= 0 ? 1 : -1) * 0.3 * (Math.sin(m.th) >= 0 ? 1 : -1);
          m.reactAt = clock + rand(0.05, 0.12);               // a window to catch it, after every bolt
          m.threat = 0; m.flees++;
          if (m.flees >= 4 && Math.random() < 0.45) { m.leaving = true; m.nextAfter = clock + rand(4, 12); }   // enough: it hides, and comes back elsewhere
        }
      } else if (ptr.on && ddx * ddx + ddy * ddy > 600 * 600) m.threat = 0;

      if (clock >= m.until) {
        var r = Math.random();
        if (m.fleeing) { m.fleeing = false; m.state = 0; m.until = clock + rand(0.15, 0.4); m.th = Math.atan2(m.vy, m.vx) + rand(-0.8, 0.8); m.thRate = rand(-3, 3); }       // no pause at all
        else if (r < 0.16) { m.state = 2; m.until = clock + rand(0.18, 0.4); }
        else if (r < 0.52) {                          // a sudden change of direction
          m.state = 1; m.until = clock + rand(0.1, 0.22); m.dartMul = rand(2.2, 2.8); m.th = Math.atan2(m.vy, m.vx) + rand(-2.8, 2.8);
          m.kick = (Math.cos(m.th) >= 0 ? 1 : -1) * rand(0.1, 0.24) * (Math.sin(m.th) >= 0 ? 1 : -1);
        } else { m.state = 0; m.until = clock + rand(0.25, 0.7); m.th = Math.atan2(m.vy, m.vx) + rand(-1.7, 1.7); m.thRate = rand(-2.2, 2.2); }
      }
      if (m.state === 0) { m.th += m.thRate * dt; var sp = m.base * (0.85 + 0.3 * Math.sin(clock * 3.1 + m.ph)); dx = Math.cos(m.th) * sp; dy = Math.sin(m.th) * sp; tau = 0.22; }
      else if (m.state === 1) { dx = Math.cos(m.th) * m.base * m.dartMul; dy = Math.sin(m.th) * m.base * m.dartMul; tau = 0.08; }
      else { dx = Math.cos(clock * 1.1 + m.ph) * 14; dy = Math.sin(clock * 1.5 + m.ph) * 11; tau = 0.18; }
      var pad = 70, out = Math.max(pad - m.x, m.x - (W - pad), pad - m.y, m.y - (H - pad), 0);
      if (out > 0) {
        var bb = Math.atan2(cy - m.y, cx - m.x), kk = Math.min(1, out / 80);
        dx += Math.cos(bb) * m.base * 1.8 * kk; dy += Math.sin(bb) * m.base * 1.8 * kk;
        if (m.state === 1) m.th = bb + rand(-0.5, 0.5);
      }
    }
    var f = 1 - Math.exp(-dt / tau);
    m.vx += (dx - m.vx) * f; m.vy += (dy - m.vy) * f;
    var spd = Math.sqrt(m.vx * m.vx + m.vy * m.vy), cap = 1700;      // fast, but never faster than this
    if (spd > cap) { m.vx *= cap / spd; m.vy *= cap / spd; }
    m.x += m.vx * dt; m.y += m.vy * dt;
    updatePose(m, dt);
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

    updatePose(m, dt);
  }

  function updatePose(m, dt) {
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
  var BW = { ink: INK, paper: PAPER, wf: "rgba(255, 255, 255, ", wl: "rgba(18, 17, 16, ", hl: "rgba(247, 246, 242, 0.7)", hatch: "rgba(18, 17, 16, 0.55)" };
  var GOLD = { ink: "#5c430b", paper: "#f6e3a0", wf: "rgba(255, 238, 176, ", wl: "rgba(107, 78, 10, ", hl: "rgba(255, 249, 220, 0.85)", hatch: "rgba(107, 78, 10, 0.5)" };
  var TH = BW;
  function gradV(c, y0, y1, stops) { var g = c.createLinearGradient(0, y0, 0, y1); stops.forEach(function (q) { g.addColorStop(q[0], q[1]); }); return g; }

  function band(c, x0, y0, x1, y1, k0, k1, w) {       // a pale ring on a dark leg segment
    c.strokeStyle = TH.paper; c.lineWidth = w * 0.62;
    c.beginPath(); c.moveTo(x0 + (x1 - x0) * k0, y0 + (y1 - y0) * k0); c.lineTo(x0 + (x1 - x0) * k1, y0 + (y1 - y0) * k1); c.stroke();
  }

  function leg(c, S, hx, hy, a1, a2, a3, wob, w, alpha) {
    var L1 = 0.27 * S, L2 = 0.36 * S, L3 = 0.30 * S;
    var x1 = hx + Math.cos(a1) * L1, y1 = hy + Math.sin(a1) * L1;
    var x2 = x1 + Math.cos(a2 + wob) * L2, y2 = y1 + Math.sin(a2 + wob) * L2;
    var x3 = x2 + Math.cos(a3 + wob * 1.6) * L3, y3 = y2 + Math.sin(a3 + wob * 1.6) * L3;
    c.globalAlpha *= alpha;
    c.strokeStyle = TH.ink;
    c.lineWidth = w * 1.3; c.beginPath(); c.moveTo(hx, hy); c.lineTo(x1, y1); c.stroke();
    c.lineWidth = w; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
    c.lineWidth = w * 0.72; c.beginPath(); c.moveTo(x2, y2); c.lineTo(x3, y3); c.stroke();
    band(c, hx, hy, x1, y1, 0.52, 0.60, w * 1.3);
    band(c, x1, y1, x2, y2, 0.30, 0.38, w); band(c, x1, y1, x2, y2, 0.66, 0.74, w);
    band(c, x2, y2, x3, y3, 0.40, 0.50, w * 0.72); band(c, x2, y2, x3, y3, 0.78, 0.86, w * 0.72);
    c.beginPath(); c.arc(x2, y2, w * 0.7, 0, TAU); c.fillStyle = TH.ink; c.fill();                       // the knee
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
    c.fillStyle = TH.wf + (0.55 * alpha) + ")";
    c.fill();
    c.strokeStyle = TH.wl + (0.85 * alpha) + ")";
    c.lineWidth = Math.max(0.8, S * 0.011);
    c.stroke();
    if (detail) {                                      // veins and a fine scribble of ink, like the marker hatching of the reference
      c.strokeStyle = TH.wl + (0.7 * alpha) + ")";
      c.lineWidth = Math.max(0.6, S * 0.006);
      c.beginPath(); c.moveTo(0.02 * S, 0); c.lineTo(0.60 * S, -0.004 * S); c.stroke();
      c.beginPath(); c.moveTo(0.08 * S, -0.012 * S); c.lineTo(0.50 * S, -0.045 * S); c.moveTo(0.10 * S, 0.008 * S); c.lineTo(0.50 * S, 0.034 * S); c.stroke();
      c.strokeStyle = TH.wl + (0.42 * alpha) + ")";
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
    var G = !!m.gold; TH = G ? GOLD : BW;
    var S = m.size * (grow || 1), t = clock, ph = m.ph;
    var bob = Math.sin(t * m.bobF + ph) * m.bobA, jx = Math.sin(t * 31 + ph) * 0.5;
    c.save();
    c.globalAlpha = alpha;
    c.translate(m.x + jx, m.y + bob);
    c.scale(m.face, 1);
    c.rotate(m.pitch);
    c.lineCap = "round"; c.lineJoin = "round";
    if (G) {                                           // a faint warm halo, so it can be found
      var hg = c.createRadialGradient(-0.05 * S, 0, 0, -0.05 * S, 0, 0.95 * S);
      hg.addColorStop(0, "rgba(246, 205, 90, 0.20)"); hg.addColorStop(1, "rgba(246, 205, 90, 0)");
      c.fillStyle = hg; c.beginPath(); c.arc(-0.05 * S, 0, 0.95 * S, 0, TAU); c.fill();
    }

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
    c.fillStyle = G ? gradV(c, -0.07 * S, 0.09 * S, [[0, "#fbeeb8"], [0.5, "#e8c765"], [1, "#b4841a"]]) : PAPER; c.fill();
    c.fillStyle = G ? gradV(c, -0.07 * S, 0.09 * S, [[0, "#d9ae3c"], [0.5, "#a87c14"], [1, "#6c4c08"]]) : INK;
    [[0, 2], [4, 6], [8, 10], [12, 14]].forEach(function (r) {
      c.beginPath(); c.moveTo(top[r[0]][0], top[r[0]][1]);
      for (var j = r[0] + 1; j <= r[1]; j++) c.lineTo(top[j][0], top[j][1]);
      for (var q = r[1]; q >= r[0]; q--) c.lineTo(bot[q][0], bot[q][1]);
      c.closePath(); c.fill();
    });
    c.strokeStyle = TH.hatch; c.lineWidth = 0.005 * S;                              // fine hatching in the pale bands
    [3, 7, 11].forEach(function (k) {
      for (var h = -1; h <= 1; h++) {
        var hx = top[k][0] + h * 0.012 * S, hy = top[k][1] + 0.012 * S, hy2 = bot[k][1] - 0.012 * S;
        c.beginPath(); c.moveTo(hx + 0.01 * S, hy); c.lineTo(hx - 0.01 * S, hy2); c.stroke();
      }
    });
    c.strokeStyle = TH.ink; c.lineWidth = 0.014 * S;
    c.beginPath(); c.moveTo(top[0][0], top[0][1]);
    for (i = 1; i <= N; i++) c.lineTo(top[i][0], top[i][1]);
    for (i = N; i >= 0; i--) c.lineTo(bot[i][0], bot[i][1]);
    c.closePath(); c.stroke();
    c.lineWidth = 0.006 * S;
    for (i = 1; i < N; i += 2) { c.beginPath(); c.moveTo(top[i][0], top[i][1]); c.lineTo(top[i][0] - 0.004 * S, top[i][1] - 0.024 * S); c.stroke(); }
    // the little balancing organ behind the thorax
    c.lineWidth = 0.009 * S;
    c.beginPath(); c.moveTo(-0.07 * S, 0.01 * S); c.lineTo(-0.115 * S, 0.055 * S); c.stroke();
    c.fillStyle = TH.ink; c.beginPath(); c.arc(-0.118 * S, 0.058 * S, 0.014 * S, 0, TAU); c.fill();

    // the thorax: humped, black, with a halftone of white dots and a pale highlight
    c.fillStyle = G ? gradV(c, -0.12 * S, 0.09 * S, [[0, "#fbe9a0"], [0.35, "#d4a024"], [1, "#6e4e08"]]) : INK;
    c.beginPath(); c.ellipse(0.03 * S, -0.018 * S, 0.125 * S, 0.105 * S, -0.1, 0, TAU); c.fill();
    c.fillStyle = G ? "#fff3c0" : PAPER;
    DOTS.forEach(function (d) { c.beginPath(); c.arc((0.03 + d[0]) * S, (-0.018 + d[1]) * S, d[2] * S, 0, TAU); c.fill(); });
    c.strokeStyle = TH.hl; c.lineWidth = 0.009 * S;
    c.beginPath(); c.arc(0.025 * S, -0.02 * S, 0.092 * S, Math.PI * 1.12, Math.PI * 1.55); c.stroke();

    // the head: black, with a spiral eye
    c.fillStyle = G ? "#5a410a" : INK;
    c.beginPath(); c.arc(0.185 * S, 0.004 * S, 0.056 * S, 0, TAU); c.fill();
    c.strokeStyle = TH.paper; c.lineWidth = 0.006 * S;
    c.beginPath();
    for (i = 0; i <= 22; i++) { var sa = i * 0.55, sr = (0.004 + i * 0.0011) * S; var sx = 0.195 * S + Math.cos(sa) * sr, sy = -0.004 * S + Math.sin(sa) * sr; if (i) c.lineTo(sx, sy); else c.moveTo(sx, sy); }
    c.stroke();

    // the proboscis: long, straight, thinning, pointing a little down; palps with ticks; two feathery antennae
    c.strokeStyle = TH.ink;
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
    if (G) {
      [[0.02, -0.05, 0], [-0.30, 0.02, 1.9], [0.19, -0.02, 3.4]].forEach(function (g) {
        var tw = Math.pow(Math.max(0, Math.sin(t * 3.1 + ph + g[2])), 6), L = (0.03 + 0.05 * tw) * S;
        if (tw < 0.04) return;
        c.strokeStyle = "rgba(255, 250, 225, " + (0.9 * tw) + ")"; c.lineWidth = 0.008 * S;
        c.beginPath(); c.moveTo(g[0] * S - L, g[1] * S); c.lineTo(g[0] * S + L, g[1] * S); c.moveTo(g[0] * S, g[1] * S - L); c.lineTo(g[0] * S, g[1] * S + L); c.stroke();
      });
    }
    c.restore();
  }

  /* ---------------------------------------------------------------- paint */
  /* Liquid paint on a pane of glass. Each splat is painted once into its own small canvas: a thin film, a main
     puddle that is denser in the middle and translucent at the edge, darker pools and paler patches inside, a
     darker rim where the liquid meets the glass, a soft glint, a few speckles, and small uneven droplets around
     it. The canvas is then scaled in (a quick expansion that creeps a little) and finally stamped onto the
     permanent layer. The rivulets are ribbons that grow downwards; each is drawn in the fx layer while it moves
     and stamped onto the permanent layer when it stops, so nothing keeps running afterwards. */
  var PAINTS = ["#c21634", "#6d1230", "#7b1a22", "#f26b5b", "#c4541a", "#e8a317", "#d4a72c", "#6b7a2a", "#0e8f5f", "#8fa58a",
                "#1ab5b0", "#14606e", "#1f4fbf", "#2a2cb0", "#a58bd6", "#6b3aa8", "#c2227e", "#d9a3a8", "#4a2a1e", "#16151a",
                // plain, vivid ones
                "#e8132b", "#ffd400", "#0a5cff", "#00b140", "#ff7a00", "#ff2d95", "#8a2be2", "#00c2ff", "#7ed321", "#ff4d00"];
  // crimson, burgundy, garnet, coral, burnt orange, amber, mustard, olive, emerald, sage,
  // turquoise, petrol blue, cobalt, ultramarine, lavender, violet, magenta, dusty rose, chocolate, ink black;
  // then pure red, yellow, blue, green, orange, hot pink, purple, cyan, lime, vermilion

  var ARCH = {                                         // each impact has a temperament
    gold:        { r: 1.65, a: 1.00, runs: [6, 9], len: 1.4, w: 1.15, split: 0.65, drops: [22, 32], sats: [20, 30], gy: 1.18, pools: 4, frags: 0, dark: 0 },
    dense:       { r: 0.85, a: 1.00, runs: [2, 4], len: 0.6, w: 1.3,  split: 0.10, drops: [8, 12],  sats: [6, 10],  gy: 1.05, pools: 3, frags: 0, dark: 0 },
    runny:       { r: 0.95, a: 0.95, runs: [5, 8], len: 1.35, w: 0.8, split: 0.65, drops: [10, 16], sats: [8, 14],  gy: 1.20, pools: 2, frags: 0, dark: 0 },
    scattered:   { r: 0.80, a: 0.90, runs: [1, 3], len: 0.7, w: 0.8,  split: 0.10, drops: [18, 28], sats: [18, 30], gy: 1.00, pools: 1, frags: 4, dark: 0 },
    translucent: { r: 1.15, a: 0.55, runs: [3, 5], len: 1.0, w: 0.9,  split: 0.30, drops: [8, 14],  sats: [8, 14],  gy: 1.10, pools: 2, frags: 0, dark: 0 },
    deep:        { r: 1.00, a: 1.10, runs: [3, 6], len: 0.9, w: 1.15, split: 0.25, drops: [10, 16], sats: [8, 12],  gy: 1.08, pools: 3, frags: 0, dark: -0.08 }
  };
  var ARCH_KEYS = ["dense", "dense", "runny", "runny", "scattered", "scattered", "translucent", "translucent", "deep"];

  function randInt(a, b) { return Math.floor(rand(a, b + 1)); }

  /* colour helpers: tonal variations of one paint */
  function toHsl(hex) {
    var n = parseInt(hex.slice(1), 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, h = 0, sat = 0, d = mx - mn;
    if (d) {
      sat = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6;
    }
    return [h, sat, l];
  }
  function hue2(p, q, t) { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }
  function tone(hsl, dl, ds, dh) {
    var h = (hsl[0] + (dh || 0) + 1) % 1, sat = clamp(hsl[1] + (ds || 0), 0, 1), l = clamp(hsl[2] + dl, 0.04, 0.96), r, g, b;
    if (!sat) { r = g = b = l; }
    else { var q = l < 0.5 ? l * (1 + sat) : l + sat - l * sat, p2 = 2 * l - q; r = hue2(p2, q, h + 1 / 3); g = hue2(p2, q, h); b = hue2(p2, q, h - 1 / 3); }
    return Math.round(r * 255) + "," + Math.round(g * 255) + "," + Math.round(b * 255);
  }
  function rgba(rgb, a) { return "rgba(" + rgb + "," + clamp(a, 0, 1).toFixed(3) + ")"; }

  /* an uneven, star-shaped outline as a function of the angle: soft lobes, a few bumps, smooth roughness */
  function makeShape(amount) {
    var K = 22, ctl = [], i, lobes = [];
    for (i = 0; i < K; i++) ctl.push(rand(-1, 1));
    for (i = 0; i < randInt(2, 4); i++) lobes.push({ a: rand(0, TAU), amp: rand(0.18, 0.55) * amount, wid: rand(0.22, 0.5) });
    var p1 = rand(0, TAU), p2 = rand(0, TAU), p3 = rand(0, TAU), a1 = rand(0.07, 0.18) * amount, a2 = rand(0.05, 0.13) * amount, a3 = rand(0.03, 0.09) * amount, jit = 0.09 * amount;
    return function (th) {
      var u = (th % TAU + TAU) % TAU / TAU * K, i0 = Math.floor(u) % K, i1 = (i0 + 1) % K, t = u - Math.floor(u), s2 = (1 - Math.cos(Math.PI * t)) / 2;
      var f = 1 + a1 * Math.sin(2 * th + p1) + a2 * Math.sin(3 * th + p2) + a3 * Math.sin(5 * th + p3) + (ctl[i0] * (1 - s2) + ctl[i1] * s2) * jit;
      for (var j = 0; j < lobes.length; j++) { var d = Math.atan2(Math.sin(th - lobes[j].a), Math.cos(th - lobes[j].a)) / lobes[j].wid; f += lobes[j].amp * Math.exp(-d * d); }
      return clamp(f, 0.5, 2.0);
    };
  }

  function shapePath(c, cx, cy, r, f, gy, k) {
    var N = 72, pts = [], i;
    for (i = 0; i < N; i++) { var th = i / N * TAU, rr = r * k * f(th); pts.push([cx + Math.cos(th) * rr, cy + Math.sin(th) * rr * gy]); }
    c.beginPath();
    c.moveTo((pts[N - 1][0] + pts[0][0]) / 2, (pts[N - 1][1] + pts[0][1]) / 2);
    for (i = 0; i < N; i++) { var p = pts[i], q = pts[(i + 1) % N]; c.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); }
    c.closePath();
  }

  function softBlob(c, x, y, rx, ry, rot, rgb, a0) {   // a soft patch of density: strongest at the middle, gone at the edge
    c.save(); c.translate(x, y); c.rotate(rot); c.scale(1, ry / rx);
    var g = c.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, rgba(rgb, a0)); g.addColorStop(1, rgba(rgb, 0));
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, rx, 0, TAU); c.fill(); c.restore();
  }

  function microPuddle(c, x, y, rx, ry, ang, col, alpha) {   // a small uneven droplet that has landed
    var n = 10, pts = [], i, ca = Math.cos(ang), sa = Math.sin(ang);
    for (i = 0; i < n; i++) { var th = i / n * TAU, j = rand(0.82, 1.18), px = Math.cos(th) * rx * j, py = Math.sin(th) * ry * j; pts.push([x + px * ca - py * sa, y + px * sa + py * ca]); }
    c.beginPath();
    c.moveTo((pts[n - 1][0] + pts[0][0]) / 2, (pts[n - 1][1] + pts[0][1]) / 2);
    for (i = 0; i < n; i++) { var p = pts[i], q = pts[(i + 1) % n]; c.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); }
    c.closePath();
    c.fillStyle = rgba(col.main, 0.66 * alpha * col.k); c.fill();
    c.strokeStyle = rgba(col.rim, 0.45 * alpha); c.lineWidth = Math.max(0.5, rx * 0.12); c.stroke();
    if (rx > 2.2) { c.fillStyle = "rgba(255,255,255," + (0.28 * alpha) + ")"; c.beginPath(); c.ellipse(x - rx * 0.3, y - ry * 0.3, rx * 0.22, ry * 0.15, -0.6, 0, TAU); c.fill(); }
  }

  /* ---- one impact -------------------------------------------------------------------------------------------- */
  function makePaint(x, y, isGold) {
    var hex = isGold ? "#d9a521" : PAINTS[(Math.random() * PAINTS.length) | 0], hsl = toHsl(hex), key = isGold ? "gold" : ARCH_KEYS[(Math.random() * ARCH_KEYS.length) | 0], A = ARCH[key];
    var dk = A.dark;
    if (isGold) return {
      x: x, y: y, r: rand(24, 32) * A.r, A: A, hsl: hsl, shape: makeShape(rand(0.9, 1.3)), phi: rand(0, TAU), age: 0, img: null, size: 0, k: 1, gold: true,
      col: { k: 1, metal: true, main: "212,160,34", deep: "146,100,12", pale: "252,232,150", rim: "112,76,6" }
    };
    return {
      x: x, y: y, r: rand(22, 34) * A.r, A: A, hsl: hsl, shape: makeShape(rand(0.8, 1.3)), phi: rand(0, TAU), age: 0, img: null, size: 0,
      k: hsl[2] < 0.25 ? 1.3 : 1,                     // dark inks are denser
      col: { k: hsl[2] < 0.25 ? 1.3 : 1, main: tone(hsl, dk, 0, rand(-0.012, 0.012)), deep: tone(hsl, dk - 0.11, 0.04), pale: tone(hsl, 0.2, -0.12), rim: tone(hsl, dk - 0.15, 0.05) }
    };
  }

  function renderPaint(pt) {                           // painted once, at full size, into a small canvas
    var A = pt.A, r = pt.r, E = Math.ceil(r * 3.9), size = E * 2, cv = document.createElement("canvas");
    cv.width = size * dpr; cv.height = size * dpr;
    var c = cv.getContext("2d"); c.scale(dpr, dpr);
    var col = pt.col, a = Math.min(1.15, A.a * pt.k), cx = E, cy = E, gy = A.gy, f = pt.shape, i;
    pt.img = cv; pt.size = size;

    // fragments (a scattered impact breaks up into several small puddles) or one main puddle
    var parts = [{ x: cx, y: cy, r: r, f: f }];
    if (A.frags) { parts = []; for (i = 0; i < A.frags; i++) { var fa = pt.phi + rand(-1.6, 1.6), fd = i ? rand(0.5, 1.2) * r : 0; parts.push({ x: cx + Math.cos(fa) * fd, y: cy + Math.sin(fa) * fd, r: r * (i ? rand(0.32, 0.6) : 0.62), f: makeShape(1.2) }); } }

    parts.forEach(function (q) {
      // the thin film around the puddle
      shapePath(c, q.x, q.y, q.r, q.f, gy, 1.14); c.fillStyle = rgba(col.main, 0.10 * a); c.fill();
      // the puddle: translucent at the edge, denser in the middle
      shapePath(c, q.x, q.y, q.r, q.f, gy, 1);
      var g = c.createRadialGradient(q.x - q.r * 0.1, q.y - q.r * 0.1, 0, q.x, q.y, q.r * 1.35);
      g.addColorStop(0, rgba(col.main, 0.80 * a)); g.addColorStop(0.62, rgba(col.main, 0.62 * a)); g.addColorStop(1, rgba(col.main, 0.44 * a));
      c.fillStyle = g; c.fill();
      if (pt.gold) {                                   // gold leaf: a diagonal sheen across the liquid, and a fine glitter
        c.save(); shapePath(c, q.x, q.y, q.r, q.f, gy, 1); c.clip();
        var mg = c.createLinearGradient(q.x - q.r, q.y - q.r, q.x + q.r, q.y + q.r * gy);
        mg.addColorStop(0, "rgba(255,246,196,0.60)"); mg.addColorStop(0.3, "rgba(255,255,255,0.02)"); mg.addColorStop(0.55, "rgba(112,76,6,0.34)");
        mg.addColorStop(0.78, "rgba(255,238,168,0.42)"); mg.addColorStop(1, "rgba(112,76,6,0.34)");
        c.fillStyle = mg; c.fillRect(q.x - q.r * 2, q.y - q.r * 2, q.r * 4, q.r * 4);
        for (i = 0; i < 70; i++) { var ga = rand(0, TAU), gr = Math.sqrt(Math.random()) * 0.9 * q.f(ga) * q.r; c.fillStyle = "rgba(255,248,214," + rand(0.25, 0.75) + ")"; c.beginPath(); c.arc(q.x + Math.cos(ga) * gr, q.y + Math.sin(ga) * gr * gy, rand(0.3, 1.1), 0, TAU); c.fill(); }
        c.restore();
      }
      // where the paint gathered, and where it is thin
      for (i = 0; i < A.pools; i++) { var pa = rand(0, TAU), pd = rand(0, 0.5) * q.r; softBlob(c, q.x + Math.cos(pa) * pd, q.y + Math.sin(pa) * pd * gy, q.r * rand(0.35, 0.6), q.r * rand(0.28, 0.5), rand(0, Math.PI), col.deep, 0.5 * a); }
      for (i = 0; i < 2; i++) { var ta = rand(0, TAU), td = rand(0.2, 0.7) * q.r; softBlob(c, q.x + Math.cos(ta) * td, q.y + Math.sin(ta) * td * gy, q.r * rand(0.25, 0.45), q.r * rand(0.18, 0.32), rand(0, Math.PI), col.pale, 0.30); }
      // the rim, where the liquid meets the glass
      shapePath(c, q.x, q.y, q.r, q.f, gy, 1);
      c.strokeStyle = rgba(col.rim, 0.55 * a); c.lineWidth = rand(0.9, 1.5); c.stroke();
      shapePath(c, q.x, q.y, q.r, q.f, gy, 0.93);
      c.strokeStyle = "rgba(255,255,255,0.07)"; c.lineWidth = 1.2; c.stroke();
      // a soft glint, not a mirror
      c.strokeStyle = "rgba(255,255,255,0.26)"; c.lineWidth = Math.max(1, q.r * 0.06); c.lineCap = "round";
      c.beginPath(); c.arc(q.x, q.y, q.r * 0.72, Math.PI * 1.08, Math.PI * 1.42); c.stroke();
      c.fillStyle = "rgba(255,255,255,0.30)"; c.beginPath(); c.ellipse(q.x - q.r * 0.34, q.y - q.r * 0.4 * gy, q.r * 0.08, q.r * 0.05, -0.7, 0, TAU); c.fill();
      // a fine speckle: tiny differences in density
      for (i = 0; i < 26; i++) {
        var sa = rand(0, TAU), sr = Math.sqrt(Math.random()) * 0.85 * q.f(sa) * q.r;
        c.fillStyle = Math.random() < 0.5 ? "rgba(255,255,255,0.07)" : rgba(col.deep, 0.10);
        c.beginPath(); c.arc(q.x + Math.cos(sa) * sr, q.y + Math.sin(sa) * sr * gy, rand(0.4, 1.4), 0, TAU); c.fill();
      }
    });

    // small uneven droplets around it, more to one side, elongated away from the impact
    var ns = randInt(A.sats[0], A.sats[1]);
    for (i = 0; i < ns; i++) {
      var ang = Math.random() < 0.55 ? pt.phi + rand(-1.2, 1.2) : rand(0, TAU), dist = r * (1.35 + Math.pow(Math.random(), 1.2) * 1.9);
      var rr = 0.8 + Math.pow(Math.random(), 3) * 5.5;
      var x = cx + Math.cos(ang) * dist, y = cy + Math.sin(ang) * dist;
      if (x > 4 && x < size - 4 && y > 4 && y < size - 4) microPuddle(c, x, y, rr * 1.2, rr * 0.8, ang, col, rand(0.8, 1));
    }
  }

  /* ---- the burst --------------------------------------------------------------------------------------------- */
  var growing = [], drops = [], pops = [], runs = [];
  var GROW = 0.22, SETTLE = 1.5;

  function growth(age) {                              // a small pool, then an uneven expansion with a slight overshoot, then a slow creep
    if (age < GROW) { var k = age / GROW, c1 = 1.5; return 0.16 + 0.84 * (1 + (c1 + 1) * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2)); }
    var q = Math.min(1, (age - GROW) / (SETTLE - GROW));
    return 1 + 0.06 * (1 - Math.pow(1 - q, 2));
  }

  function splash(m) {
    var pt = makePaint(m.x, m.y, m.gold), A = pt.A;
    if (m.gold) congratulate();
    renderPaint(pt);
    growing.push(pt);
    pops.push({ m: { gold: m.gold, x: m.x, y: m.y, vx: 0, vy: 0, size: m.size, face: m.face, pitch: m.pitch, ph: m.ph, bobF: 0, bobA: 0, flap: m.flap }, age: 0 });
    var n = randInt(A.drops[0], A.drops[1]);
    for (var i = 0; i < n; i++) {                      // droplets of very different sizes thrown out, more to one side
      var a = Math.random() < 0.6 ? pt.phi + rand(-1.1, 1.1) : rand(0, TAU);
      var big = Math.random() < 0.16, v = big ? rand(90, 200) : rand(130, 400);
      drops.push({ x: m.x, y: m.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: big ? rand(2.6, 4.6) : rand(1, 2.6), col: pt.col, age: 0, life: rand(0.2, 0.46) * (big ? 0.85 : 1) });
    }
    startRuns(pt);
  }

  /* ---- the rivulets ------------------------------------------------------------------------------------------ */
  var MAX_RUNS = 30;

  function newRun(o) {
    var r = { kind: 0, x: 0, y: 0, x0: 0, drift: 0, w: 3, v0: 80, vy: 0, len: 0, maxLen: 60, age: 0, delay: 0, ph: rand(0, TAU), pauseAt: 1e9, paused: false, pauseT: 0,
              splitAt: -1, split: false, nextDrip: 1e9, drips: 0, wc: 3, col: null, pts: [] };
    for (var k in o) r[k] = o[k];
    r.wc = r.w; r.x0 = r.x; r.pts = [{ x: r.x, y: r.y, w: r.w * 0.45 }];
    return r;
  }

  function startRuns(pt) {
    var A = pt.A, n = randInt(A.runs[0], A.runs[1]);
    if (runs.length > 16) n = Math.max(1, n - 3);
    for (var i = 0; i < n && runs.length < MAX_RUNS; i++) {
      var ang = rand(0.3, 2.85), rr = pt.r * pt.shape(ang) * 0.72, thick = Math.random() < 0.22;
      var maxLen = pt.r * (1.2 + Math.pow(Math.random(), 1.4) * 7) * A.len * (reduce ? 0.6 : 1);
      runs.push(newRun({
        x: pt.x + Math.cos(ang) * rr, y: pt.y + Math.sin(ang) * rr * A.gy * 0.9, drift: rand(-0.10, 0.10),
        w: (thick ? rand(4.5, 7.5) : rand(1.8, 4.2)) * A.w * (pt.r / 26), v0: rand(45, 120), maxLen: maxLen, delay: rand(0.15, 0.8),
        pauseAt: rand(0.15, 0.7) * maxLen, splitAt: Math.random() < A.split ? rand(0.25, 0.6) * maxLen : -1, nextDrip: rand(0.25, 0.8) * maxLen, col: pt.col
      }));
    }
  }

  function bead(c, x, y, w, col, a) {                  // paint that has gathered at the end of a run
    c.save(); c.translate(x, y + w * 0.12);
    var g = c.createRadialGradient(-w * 0.2, -w * 0.25, 0, 0, 0, w * 1.1);
    g.addColorStop(0, rgba(col.main, 0.82 * a * col.k)); g.addColorStop(1, rgba(col.main, 0.66 * a * col.k));
    c.fillStyle = g; c.beginPath(); c.ellipse(0, 0, w * 0.85, w * 1.05, 0, 0, TAU); c.fill();
    c.strokeStyle = rgba(col.rim, 0.5 * a); c.lineWidth = Math.max(0.6, w * 0.14); c.stroke();
    c.fillStyle = "rgba(255,255,255," + ((col.metal ? 0.5 : 0.30) * a) + ")"; c.beginPath(); c.ellipse(-w * 0.28, -w * 0.32, w * 0.2, w * 0.3, 0.2, 0, TAU); c.fill();
    c.restore();
  }

  function drawRun(c, r, a) {                          // the ribbon of paint left behind by a run
    var pts = r.pts, n = pts.length, i;
    if (n < 2) return;
    var L = [], R = [];
    for (i = 0; i < n; i++) { var p = pts[i], w = p.w * Math.min(1, 0.45 + i * 1.5 / 14); L.push([p.x - w / 2, p.y]); R.push([p.x + w / 2, p.y]); }
    c.beginPath(); c.moveTo(L[0][0], L[0][1]);
    for (i = 1; i < n; i++) c.lineTo(L[i][0], L[i][1]);
    for (i = n - 1; i >= 0; i--) c.lineTo(R[i][0], R[i][1]);
    c.closePath();
    c.fillStyle = rgba(r.col.main, 0.66 * a * r.col.k); c.fill();
    c.strokeStyle = rgba(r.col.rim, 0.38 * a); c.lineWidth = 0.8;
    c.beginPath(); c.moveTo(L[0][0], L[0][1]); for (i = 1; i < n; i++) c.lineTo(L[i][0], L[i][1]); c.stroke();
    c.beginPath(); c.moveTo(R[0][0], R[0][1]); for (i = 1; i < n; i++) c.lineTo(R[i][0], R[i][1]); c.stroke();
    c.strokeStyle = "rgba(255,255,255," + ((r.col.metal ? 0.42 : 0.20) * a) + ")"; c.lineWidth = Math.max(0.6, r.wc * (r.col.metal ? 0.28 : 0.2));       // a thin wet shine
    c.beginPath(); c.moveTo(pts[0].x - pts[0].w * 0.15, pts[0].y);
    for (i = 1; i < n; i++) c.lineTo(pts[i].x - pts[i].w * 0.17, pts[i].y);
    c.stroke();
  }

  function pushPoint(r) {
    var last = r.pts[r.pts.length - 1];
    if (r.y - last.y >= 1.5) r.pts.push({ x: r.x, y: r.y, w: r.wc });
  }

  function updateRuns(dt) {
    for (var i = runs.length - 1; i >= 0; i--) {
      var r = runs[i];
      r.age += dt;
      if (r.age < r.delay) continue;
      var u = r.len / r.maxLen, step;
      if (r.kind === 0) {
        var pulse = 0.55 + 0.45 * Math.pow(Math.sin(r.age * 1.7 + r.ph), 2);
        var tail = u > 0.8 ? Math.max(0, 1 - (u - 0.8) / 0.2) : 1;
        var v = r.v0 * pulse * tail * (0.5 + 0.5 * (1 - u));
        if (r.pauseT > 0) { r.pauseT -= dt; v = 0; r.w += dt * 0.6; }                  // it stops, and the paint piles up
        else if (!r.paused && r.len > r.pauseAt) { r.paused = true; r.pauseT = rand(0.4, 1.1); }
        step = v * dt;
        r.len += step; r.y += step;
        r.x = r.x0 + r.drift * r.len + Math.sin(r.len * 0.045 + r.ph) * r.w * 0.35;
        r.wc = r.w * (0.72 + 0.42 * u);
        pushPoint(r);
        if (r.splitAt > 0 && !r.split && r.len > r.splitAt && runs.length < MAX_RUNS) {    // the run divides into two smaller ones
          r.split = true; r.w *= 0.78;
          runs.push(newRun({ x: r.x, y: r.y, drift: r.drift + rand(-0.28, 0.28), w: r.w * rand(0.55, 0.8), v0: r.v0 * rand(0.7, 1.1), maxLen: (r.maxLen - r.len) * rand(0.5, 0.95), delay: 0, ph: rand(0, TAU), col: r.col, nextDrip: rand(0.3, 0.8) * r.maxLen }));
        }
        if (r.drips < 2 && r.len > r.nextDrip && runs.length < MAX_RUNS) {             // a drop lets go and keeps falling
          r.drips++; r.nextDrip = r.len + rand(0.25, 0.7) * r.maxLen;
          runs.push(newRun({ kind: 1, x: r.x, y: r.y, w: r.wc * rand(0.5, 0.8), vy: rand(20, 50), maxLen: rand(26, 90), col: r.col }));
        }
        if ((v < 1.2 && r.pauseT <= 0 && u > 0.5) || r.len >= r.maxLen) { drawRun(sctx, r, 1); bead(sctx, r.x, r.y, r.wc, r.col, 1); runs.splice(i, 1); }
      } else {
        r.vy += 300 * dt;
        step = r.vy * dt;
        r.len += step; r.y += step;
        r.wc = r.w * (1 - 0.35 * r.len / r.maxLen);
        pushPoint(r);
        if (r.len >= r.maxLen) { drawRun(sctx, r, 1); bead(sctx, r.x, r.y, r.wc * 0.9, r.col, 1); runs.splice(i, 1); }
      }
    }
  }

  function updateFx(dt) {
    var i;
    for (i = growing.length - 1; i >= 0; i--) {
      var pt = growing[i];
      pt.age += dt;
      if (pt.age >= SETTLE) {                          // it has dried: it becomes part of the permanent layer
        var g = growth(SETTLE), sz = pt.size * g;
        sctx.globalAlpha = 0.95;
        sctx.drawImage(pt.img, pt.x - sz / 2, pt.y - sz / 2 * 1.0, sz, sz * (1 + 0.03));
        sctx.globalAlpha = 1;
        growing.splice(i, 1);
      }
    }
    for (i = drops.length - 1; i >= 0; i--) {
      var d = drops[i];
      d.age += dt;
      var drag = Math.exp(-dt * 5.2);
      d.vx *= drag; d.vy = d.vy * drag + 60 * dt;       // a little weight
      d.x += d.vx * dt; d.y += d.vy * dt;
      if (d.age >= d.life) {                           // lands as a small uneven droplet that stays; a big one may run a little
        var ang = Math.atan2(d.vy, d.vx);
        microPuddle(sctx, d.x, d.y, d.r * 1.15, d.r * 0.8, ang, d.col, rand(0.8, 1));
        if (d.r > 3 && runs.length < MAX_RUNS - 2) runs.push(newRun({ kind: 1, x: d.x, y: d.y, w: d.r * 0.7, vy: rand(10, 25), maxLen: rand(10, 34), delay: rand(0.1, 0.5), col: d.col }));
        drops.splice(i, 1);
      }
    }
    for (i = pops.length - 1; i >= 0; i--) { pops[i].age += dt; if (pops[i].age > 0.1) pops.splice(i, 1); }
    updateRuns(dt);
  }

  function drawFx() {
    growing.forEach(function (pt) {
      var g = growth(pt.age), sz = pt.size * g, creep = pt.age > GROW ? Math.min(1, (pt.age - GROW) / (SETTLE - GROW)) : 0;
      fctx.globalAlpha = Math.min(1, 0.55 + pt.age / GROW * 0.45) * (1 - 0.05 * creep);          // wet at first, a little more matte as it dries
      fctx.drawImage(pt.img, pt.x - sz / 2, pt.y - sz / 2, sz, sz * (1 + 0.03 * creep));
      fctx.globalAlpha = 1;
    });
    runs.forEach(function (r) {
      if (r.age < r.delay) return;
      drawRun(fctx, r, 1);
      bead(fctx, r.x, r.y, r.wc * (r.kind ? 0.9 : 1), r.col, 1);
    });
    mosquitos.forEach(function (m) { drawMosquito(fctx, m, 1, 1); });
    pops.forEach(function (p) { var k = p.age / 0.1; drawMosquito(fctx, p.m, 1 - k, 1 + k * 0.35); });
    drops.forEach(function (d) {                       // flying drops are stretched along their motion
      var sp = Math.hypot(d.vx, d.vy), ang = Math.atan2(d.vy, d.vx), st = 1 + Math.min(1.6, sp / 380);
      fctx.fillStyle = rgba(d.col.main, 0.82);
      fctx.beginPath(); fctx.ellipse(d.x, d.y, d.r * st, d.r * (1 - 0.3 * d.age / d.life), ang, 0, TAU); fctx.fill();
    });
  }

  /* ---- the reward: a short, quiet message ------------------------------------------------------------------- */
  var cong = document.getElementById("mq-congrats");
  function congratulate() {
    if (!cong) return;
    cong.textContent = "FELICIDADES, OTI";
    cong.classList.remove("is-on");
    void cong.offsetWidth;                             // restart the animation if it is already showing
    cong.classList.add("is-on");
  }
  if (cong) cong.addEventListener("animationend", function (e) { if (e.animationName.indexOf("mq-congrats") === 0) { cong.classList.remove("is-on"); cong.textContent = ""; } });

  /* ---------------------------------------------------------------- input */
  function hit(px, py) {
    var best = -1, bd = 1e9;
    for (var i = 0; i < mosquitos.length; i++) {
      var m = mosquitos[i], r = m.gold ? Math.max(20, m.size * 0.3) : Math.max(34, m.size * 0.5);
      var dx = px - (m.x - m.face * m.size * 0.1), dy = py - (m.y + 2), d = dx * dx + dy * dy;
      if (d < r * r && d < bd) { bd = d; best = i; }
    }
    return best;
  }
  function pos(e) { var r = fxCv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }

  fxCv.addEventListener("pointerdown", function (e) {
    var p = pos(e), i = hit(p[0], p[1]);
    if (i < 0) return;
    var caught = mosquitos.splice(i, 1)[0];
    if (caught.gold) { gold = null; nextGold = clock + rand(40, 80); }
    splash(caught);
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

    if (clock >= nextSpawn && mosquitos.length - (gold ? 1 : 0) < maxMosquitos) { spawn(); nextSpawn = clock + rand(1.2, 3.2); }
    if (!gold && clock >= nextGold) spawnGold();
    for (var a = 0; a < mosquitos.length; a++) {        // they keep a little distance from each other
      for (var b = a + 1; b < mosquitos.length; b++) {
        var p = mosquitos[a], q = mosquitos[b], ex = q.x - p.x, ey = q.y - p.y, ed = Math.sqrt(ex * ex + ey * ey) || 1, min = 90;
        if (ed < min) { var f = (min - ed) / min * 260 * dt; p.vx -= ex / ed * f; p.vy -= ey / ed * f; q.vx += ex / ed * f; q.vy += ey / ed * f; }
      }
    }
    for (var i = mosquitos.length - 1; i >= 0; i--) {
      var m = mosquitos[i];
      if (m.gold) updateGold(m, dt); else updateMosquito(m, dt);
      if (m.leaving && (m.x < -120 || m.x > W + 120 || m.y < -120 || m.y > H + 120)) {
        if (m.gold) { gold = null; nextGold = m.nextAfter || clock + rand(8, 24); }      // it has left: it will be back, somewhere else
        mosquitos.splice(i, 1);
      }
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
