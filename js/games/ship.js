/* js/games/ship.js — механический сплит из app.js, секции: GAME: ship. Контракт: глобалы в window. */
'use strict';
/* ==================== GAME: ship ==================== */
var ShipGame = {
  id: 'ship', name: Core.GAMES.ship.name, emoji: '⛵', color: Core.GAMES.ship.color, skill: Core.GAMES.ship.skill, desc: Core.GAMES.ship.desc,
  artBg: 'linear-gradient(160deg,#7ADCF5,#29B6E8 55%,#0E7DC2)', windSound: true,
  cv: $('#shipCanvas'), cx: null, W: 0, H: 0, g: null, st: null, ppm: 26,
  art: function () { return '<span class="art-ship"><svg viewBox="0 0 160 100"><circle cx="132" cy="20" r="13" fill="#FFC53D"/><path d="M0 78q20-10 40 0t40 0 40 0 40 0V100H0Z" fill="#0A5E96"/><path d="M0 84q20-8 40 0t40 0 40 0 40 0V100H0Z" fill="#063A5C"/><g><path d="M52 72q-4 12 8 14h40q12-2 8-14z" fill="#8A4B2A" stroke="#5C3016" stroke-width="2.5"/><rect x="78" y="24" width="4" height="50" fill="#5C3016"/><path d="M82 26q26 22 0 46z" fill="#FF7A1A" stroke="#B34702" stroke-width="2"/><path d="M80 22l18 5-18 5z" fill="#E84393"/></g></svg></span>'; },
  getDifficulty: function () { return S().settings.difficulty.ship; },
  start: function () {
    $('#shipHint').textContent = coarse ? 'Дуй в нижний край телефона 📱 Проплывай звёздные ворота, не прерывая выдох!' : Core.INTRO.ship;
    this.resize(); this.restart(); UI.autoCalibrate();
  },
  restart: function () {
    var c = cfg('ship'), stars = [], i;
    for (i = 0; i < c.count; i++) stars.push({ m: c.goal * (i + 1) / (c.count + 1), got: false, miss: false, fade: 0, i: i });
    this.st = {
      goal: c.goal, gate: c.gate, drag: c.drag, dist: 0, vel: 0, time: 0, phase: 'play', phaseT: 0, collected: 0, missed: 0, shown: false,
      stars: stars, total: c.count, streaks: [], foam: [], trail: [], hist: [], smooth: false, smoothRun: 0, smoothMax: 0, toastAt: 0, missToast: false,
      clouds: [{ x: .15, y: .14, s: 1, v: 7 }, { x: .55, y: .09, s: .7, v: 10 }, { x: .85, y: .2, s: 1.2, v: 5 }],
      gulls: [{ x: .3, y: .22, p: 0 }, { x: .7, y: .16, p: 2 }], spark: []
    };
    $('#shipSmooth').classList.remove('show');
    $('#shipGateMark').style.left = (c.gate * 100) + '%';
    UI.praise.breakStreak(); Breath.reset(); this.hud(true);
  },
  pause: function () { UI.releaseWind(); },
  resume: function () {},
  cleanup: function () { UI.releaseWind(); Breath.hideRest(); this.st = null; },
  resize: function () {
    var r = $('#shipStage').getBoundingClientRect();
    this.W = Math.max(300, r.width); this.H = Math.max(200, r.height);
    var d = Math.min(devicePixelRatio || 1, 2);
    this.cv.width = this.W * d; this.cv.height = this.H * d;
    this.cx = this.cv.getContext('2d'); this.cx.setTransform(d, 0, 0, d, 0, 0);
    var c = this.cx;
    var sky = c.createLinearGradient(0, 0, 0, this.H * .62); sky.addColorStop(0, '#6FD8F5'); sky.addColorStop(.6, '#A8E9FB'); sky.addColorStop(1, '#D8F6FF');
    var sea = c.createLinearGradient(0, this.H * .6, 0, this.H); sea.addColorStop(0, '#2BB0E8'); sea.addColorStop(.5, '#0E7DC2'); sea.addColorStop(1, '#084E80');
    this.g = { sky: sky, sea: sea };
  },
  hud: function (force) {
    var s = this.st, pct = clamp(s.dist / s.goal * 100, 0, 100);
    $('#shipProg').style.width = pct + '%'; $('#shipMark').style.left = pct + '%';
    var a = s.collected + '/' + s.total; if (force || this._ls !== a) { $('#shipStars').textContent = a; this._ls = a; }
    var b = Math.floor(s.time) + 'с'; if (force || this._lt !== b) { $('#shipTime').textContent = b; this._lt = b; }
  },
  seaY: function (t, m) { return this.H * .62 + Math.sin(t * 1.8 + m * .25) * 6; },
  update: function (dt, t, wind) {
    var s = this.st; if (!s) return;
    Breath.update(dt, wind, s.phase === 'play');
    var i, st;
    if (s.phase === 'play') {
      s.time += dt; s.vel += (wind * 30 - s.vel * s.drag) * dt;
      if (wind < .04) s.vel -= 2 * dt;
      s.vel = clamp(s.vel, -1.2, 20); s.dist = Math.max(0, s.dist + s.vel * dt);
      for (i = 0; i < s.stars.length; i++) {
        st = s.stars[i];
        if (st.got || st.miss) continue;
        if (Math.abs(st.m - s.dist) < 1.7) {
          if (wind >= s.gate) {
            st.got = true; s.collected++; AudioFX.collect();
            var sx = this.W * .32, sy = this.seaY(t, st.m) - 42;
            for (var k = 0; k < 8; k++) s.spark.push({ x: sx, y: sy, vx: (Adapters.random() - .5) * 240, vy: -40 - Adapters.random() * 180, t: 0, life: .7 });
            praise(UI.praise.hit() ? 'streak' : 'round');
          }
        } else if (s.dist > st.m + 1.7) {
          st.miss = true; s.missed++; AudioFX.miss(); UI.praise.breakStreak();
          if (!s.missToast) { s.missToast = true; UI.toast('Звезда уплыла — дуй у ворот! ⭐'); }
        }
      }
      s.hist.push(wind); if (s.hist.length > 90) s.hist.shift();
      if (s.hist.length > 60) {
        var m = s.hist.reduce(function (a, b) { return a + b; }, 0) / s.hist.length;
        var v = s.hist.reduce(function (a, b) { return a + (b - m) * (b - m); }, 0) / s.hist.length;
        s.smooth = m > .3 && v < .016;
      } else s.smooth = false;
      if (s.smooth) { s.smoothRun += dt; s.smoothMax = Math.max(s.smoothMax, s.smoothRun); } else s.smoothRun = 0;
      $('#shipSmooth').classList.toggle('show', s.smooth);
      if (s.smooth && t > s.toastAt) { s.toastAt = t + 10; UI.toast('Плавно! Так держать ✨'); }
      if (s.dist >= s.goal) { s.phase = 'won'; s.phaseT = 0; AudioFX.success(); if (s.missed === 0) praise('perfect'); }
    } else {
      s.phaseT += dt; s.vel = lerp(s.vel, 2, dt * 2); s.dist = Math.min(s.goal + 2.4, s.dist + s.vel * dt);
      if (s.phaseT > 1 && !s.shown) {
        s.shown = true;
        var metric = { time: s.time, collected: s.collected, total: s.total, smoothMax: s.smoothMax };
        var stars2 = Core.starsFor('ship', metric);
        var lines = ['Время: ' + Math.floor(s.time) + ' с', 'Ворота: ' + s.collected + '/' + s.total, 'Ровный выдох: ' + s.smoothMax.toFixed(1) + ' с'];
        award('ship', stars2, lines, metric);
        var self = this;
        KeshaVoice.say('ship.outtro', { fallbackText: Core.OUTRO.ship });
        UI.result.show({ emoji: '⛵', title: s.collected === s.total ? 'Вот это ветер!' : 'До острова доплыли!', stars: stars2, lines: lines, replay: function () { self.restart(); } });
      }
    }
    if (wind > .12 && Adapters.random() < wind * .9) s.streaks.push({ x: this.W + 20, y: this.H * (.1 + Adapters.random() * .45), len: 30 + Adapters.random() * 60, v: (300 + Adapters.random() * 350) * (.5 + wind), t: 0, life: .8 });
    s.streaks = s.streaks.filter(function (p) { p.t += dt; p.x -= p.v * dt; return p.t < p.life && p.x > -120; });
    if (s.vel > 3 && Adapters.random() < .5) s.foam.push({ x: this.W * .32 - 40, y: this.seaY(t, s.dist) + 22, vx: -s.vel * this.ppm * .35, vy: -6 - Adapters.random() * 24, t: 0, life: .6, r: 2 + Adapters.random() * 3 });
    s.foam = s.foam.filter(function (p) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 60 * dt; return p.t < p.life; });
    s.spark = s.spark.filter(function (p) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 500 * dt; return p.t < p.life; });
    s.stars.forEach(function (x) { if (x.miss) x.fade = Math.min(1, x.fade + dt); });
    if (s.smooth && s.vel > 2) { s.trail.push({ m: s.dist, t: t }); if (s.trail.length > 46) s.trail.shift(); } else if (s.trail.length) s.trail.shift();
    $('#shipGaugeFill').style.transform = 'scaleX(' + wind + ')';
    $('#shipWindPct').textContent = Math.round(wind * 100) + '%';
    this.hud(); this.draw(t, wind);
  },
  draw: function (t, wind) {
    var c = this.cx, W = this.W, H = this.H, s = this.st, cam = s.dist * this.ppm - W * .32, i;
    c.fillStyle = this.g.sky; c.fillRect(0, 0, W, H * .63);
    var g = c.createRadialGradient(W * .82, H * .13, 4, W * .82, H * .13, 90);
    g.addColorStop(0, '#FFF3C4'); g.addColorStop(.35, 'rgba(255,197,61,.85)'); g.addColorStop(1, 'rgba(255,197,61,0)');
    c.fillStyle = g; c.beginPath(); c.arc(W * .82, H * .13, 90, 0, TAU); c.fill();
    c.fillStyle = 'rgba(255,255,255,.92)';
    for (i = 0; i < s.clouds.length; i++) {
      var cl = s.clouds[i], x = ((cl.x * W + t * cl.v) % (W + 240)) - 120, y = cl.y * H;
      c.beginPath(); c.ellipse(x, y, 46 * cl.s, 17 * cl.s, 0, 0, TAU); c.ellipse(x - 30 * cl.s, y + 6, 28 * cl.s, 12 * cl.s, 0, 0, TAU); c.ellipse(x + 32 * cl.s, y + 7, 30 * cl.s, 13 * cl.s, 0, 0, TAU); c.fill();
    }
    c.strokeStyle = '#3A5568'; c.lineWidth = 2.5; c.lineCap = 'round';
    for (i = 0; i < s.gulls.length; i++) {
      var gu = s.gulls[i], gx = ((gu.x * W + t * 26) % (W + 80)) - 40, gy = gu.y * H + Math.sin(t * 1.3 + gu.p) * 10, f = Math.sin(t * 7 + gu.p) * 6;
      c.beginPath(); c.moveTo(gx - 11, gy); c.quadraticCurveTo(gx - 5, gy - 6 - f, gx, gy); c.quadraticCurveTo(gx + 5, gy - 6 - f, gx + 11, gy); c.stroke();
    }
    c.fillStyle = '#1E7A52'; c.beginPath(); c.moveTo(0, H * .6);
    for (var hx = 0; hx <= W; hx += 40) c.lineTo(hx, H * .6 - 14 - Math.sin((hx + cam * .15) * .012) * 16);
    c.lineTo(W, H * .63); c.lineTo(0, H * .63); c.fill();
    c.fillStyle = this.g.sea; c.fillRect(0, H * .6, W, H * .4);
    var ix = s.goal * this.ppm - cam + 70, iy = H * .62;
    if (ix < W + 260 && ix > -260) {
      c.fillStyle = '#F5D08C'; c.strokeStyle = '#D9A85C'; c.lineWidth = 3;
      c.beginPath(); c.ellipse(ix, iy + 16, 120, 30, 0, 0, TAU); c.fill(); c.stroke();
      c.strokeStyle = '#8A4B2A'; c.lineWidth = 9; c.beginPath(); c.moveTo(ix + 26, iy + 8); c.quadraticCurveTo(ix + 38, iy - 52, ix + 18, iy - 84); c.stroke();
      c.strokeStyle = '#2E9E4F'; c.lineWidth = 7;
      for (i = 0; i < 5; i++) {
        var a = -Math.PI * .15 - i * Math.PI * .2;
        c.beginPath(); c.moveTo(ix + 18, iy - 84); c.quadraticCurveTo(ix + 18 + Math.cos(a) * 46, iy - 98 + Math.sin(a) * 30, ix + 18 + Math.cos(a) * 66, iy - 76 + Math.sin(a) * 44); c.stroke();
      }
      c.strokeStyle = '#5C3016'; c.lineWidth = 4; c.beginPath(); c.moveTo(ix - 52, iy + 6); c.lineTo(ix - 52, iy - 56); c.stroke();
      c.fillStyle = '#E84393'; c.beginPath(); c.moveTo(ix - 52, iy - 56); c.lineTo(ix - 14, iy - 47); c.lineTo(ix - 52, iy - 38); c.closePath(); c.fill();
      this.parrotFace(c, ix - 14, iy - 4, 15);
      c.fillStyle = '#FFF6E3'; c.font = '900 14px Nunito, sans-serif'; c.textAlign = 'center'; c.fillText('ОСТРОВ', ix, iy + 44);
    }
    for (i = 0; i < s.stars.length; i++) {
      var st = s.stars[i], sx2 = st.m * this.ppm - cam;
      if (sx2 < -60 || sx2 > W + 60 || st.got) continue;
      var sy2 = this.seaY(t, st.m) - 42 + Math.sin(t * 2.4 + st.i) * 5 - st.fade * 40;
      c.save(); c.globalAlpha = 1 - st.fade;
      var ok = wind >= s.gate;
      c.setLineDash([7, 6]); c.lineWidth = 3;
      c.strokeStyle = st.miss ? 'rgba(180,180,180,.6)' : ok ? 'rgba(126,211,33,.95)' : 'rgba(255,197,61,.75)';
      c.beginPath(); c.arc(sx2, sy2, 26, 0, TAU); c.stroke(); c.setLineDash([]);
      if (!st.miss) { c.shadowColor = '#FFC53D'; c.shadowBlur = ok ? 18 : 10; }
      c.fillStyle = st.miss ? '#B9B2A4' : '#FFC53D'; c.strokeStyle = st.miss ? '#8E8779' : '#C88A0A'; c.lineWidth = 2;
      starPath(c, sx2, sy2, 14, t * .7 + st.i); c.fill(); c.stroke(); c.restore();
    }
    if (s.trail.length > 2) {
      c.lineCap = 'round';
      for (i = 1; i < s.trail.length; i++) {
        var ta = s.trail[i - 1], tb = s.trail[i];
        c.strokeStyle = 'hsla(' + ((t * 140 + i * 9) % 360) + ',90%,62%,' + (i / s.trail.length * .6) + ')'; c.lineWidth = 6;
        c.beginPath(); c.moveTo(ta.m * this.ppm - cam, this.seaY(ta.t, ta.m) + 18); c.lineTo(tb.m * this.ppm - cam, this.seaY(tb.t, tb.m) + 18); c.stroke();
      }
    }
    this.waveLine(c, t, cam, H * .62 + 8, 10, .02, 'rgba(255,255,255,.22)', 2.5);
    var shx = W * .32, shy = this.seaY(t, s.dist), tilt = Math.sin(t * 1.8 + s.dist * .25 + 1) * .045 + clamp(s.vel * .004, 0, .06);
    c.save(); c.translate(shx, shy); c.rotate(tilt);
    c.fillStyle = '#8A4B2A'; c.strokeStyle = '#5C3016'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(-48, 2); c.quadraticCurveTo(-52, 24, -30, 27); c.lineTo(34, 27); c.quadraticCurveTo(54, 22, 48, 2); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#FFC53D'; c.beginPath(); c.arc(0, 15, 5, 0, TAU); c.fill();
    c.fillStyle = '#5C3016'; c.fillRect(-2, -80, 4, 84);
    var bulge = 12 + wind * 30;
    var sg = c.createLinearGradient(0, -76, 44, -10); sg.addColorStop(0, '#FFA63E'); sg.addColorStop(1, '#E85D04');
    c.fillStyle = sg; c.strokeStyle = '#B34702'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(4, -76); c.quadraticCurveTo(4 + bulge, -42, 4, -10); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#E84393'; c.beginPath(); c.moveTo(0, -82); c.lineTo(22 + Math.sin(t * 9) * 4, -75); c.lineTo(0, -68); c.closePath(); c.fill();
    this.parrotFace(c, -26, -8, 11); c.restore();
    c.fillStyle = 'rgba(255,255,255,.85)';
    for (i = 0; i < s.foam.length; i++) { var fp = s.foam[i]; c.globalAlpha = 1 - fp.t / fp.life; c.beginPath(); c.arc(fp.x, fp.y, fp.r, 0, TAU); c.fill(); }
    c.globalAlpha = 1;
    for (i = 0; i < s.spark.length; i++) { var sp = s.spark[i]; c.globalAlpha = 1 - sp.t / sp.life; c.fillStyle = '#FFC53D'; starPath(c, sp.x, sp.y, 5, sp.t * 6); c.fill(); }
    c.globalAlpha = 1;
    this.waveFill(c, t, cam, H * .66, 13, .017, 'rgba(8,78,128,.55)', 1.4);
    this.waveFill(c, t, cam, H * .78, 15, .014, 'rgba(6,58,92,.7)', 1.9);
    for (i = 0; i < s.streaks.length; i++) {
      var wp = s.streaks[i];
      c.strokeStyle = 'rgba(255,255,255,' + ((1 - wp.t / wp.life) * .7) + ')'; c.lineWidth = 2.5;
      c.beginPath(); c.moveTo(wp.x, wp.y); c.quadraticCurveTo(wp.x + wp.len * .5, wp.y - 6, wp.x + wp.len, wp.y); c.stroke();
    }
  },
  waveLine: function (c, t, cam, y, amp, k, style, lw) {
    c.beginPath();
    for (var x = 0; x <= this.W; x += 14) { var yy = y + Math.sin((x + cam) * k + t * 2) * amp; if (x) c.lineTo(x, yy); else c.moveTo(x, yy); }
    c.strokeStyle = style; c.lineWidth = lw; c.stroke();
  },
  waveFill: function (c, t, cam, y, amp, k, style, sp) {
    c.beginPath(); c.moveTo(0, this.H);
    for (var x = 0; x <= this.W; x += 14) c.lineTo(x, y + Math.sin((x + cam) * k + t * 2 * sp) * amp);
    c.lineTo(this.W, this.H); c.closePath(); c.fillStyle = style; c.fill();
  },
  parrotFace: function (c, x, y, r) {
    c.save(); c.translate(x, y); c.lineWidth = Math.max(1.4, r * .13); c.strokeStyle = '#33200F';
    c.fillStyle = '#FFC53D'; c.beginPath(); c.moveTo(-r * .2, -r * .85); c.quadraticCurveTo(-r * .35, -r * 1.4, r * .05, -r * 1.5); c.quadraticCurveTo(r * .05, -r * 1.1, r * .15, -r * .85); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#E8332F'; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill(); c.stroke();
    c.fillStyle = '#FFF6E3'; c.beginPath(); c.ellipse(0, r * .3, r * .6, r * .45, 0, 0, TAU); c.fill();
    c.fillStyle = '#FFF'; c.beginPath(); c.arc(-r * .35, -r * .15, r * .2, 0, TAU); c.fill(); c.beginPath(); c.arc(r * .35, -r * .15, r * .2, 0, TAU); c.fill();
    c.fillStyle = '#33200F'; c.beginPath(); c.arc(-r * .32, -r * .12, r * .1, 0, TAU); c.fill(); c.beginPath(); c.arc(r * .38, -r * .12, r * .1, 0, TAU); c.fill();
    c.fillStyle = '#E8D9B8'; c.beginPath(); c.moveTo(-r * .1, r * .1); c.quadraticCurveTo(r * .55, r * .1, r * .5, r * .6); c.quadraticCurveTo(r * .45, r * .9, r * .05, r * .95); c.quadraticCurveTo(r * .25, r * .5, -r * .1, r * .1); c.closePath(); c.fill(); c.stroke();
    c.restore();
  }
};
$('#shipRestart').addEventListener('click', function () { AudioFX.click(); ShipGame.restart(); UI.toast('Новое плавание! ⛵'); });

