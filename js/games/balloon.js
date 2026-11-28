/* js/games/balloon.js — механический сплит из app.js, секции: GAME: balloon. Контракт: глобалы в window. */
'use strict';
/* ==================== GAME: balloon (explicit round lifecycle) ==================== */
var balloonState = null, balloonRoundRaf = 0;
function balloonResetRound(i) {
  var s = balloonState, c = s.cfg;
  s.round = i;
  BalloonGame.clearCanvas();
  s.pressure = 0; s.hold = 0; s.popped = false; s.grew = 0; s.phase = 'play'; s.phaseT = 0; s.roundActive = false;
  s.targetP = BalloonGame.targets[i] * s.scale - 24;
  s.popP = s.targetP + c.pop * s.scale;
  $('#balNeedle').style.transform = 'scaleX(0)';
  $('#balPct').textContent = '0%';
  $('#balState').textContent = 'Дуй плавно…';
  var lo = (s.targetP - c.tol * s.scale) / s.popP * 100, hi = (s.targetP + c.tol * s.scale) / s.popP * 100;
  var z = $('#balZone'); z.style.left = clamp(lo, 0, 100) + '%'; z.style.width = clamp(hi - lo, 0, 100) + '%';
  $('#balRounds').textContent = s.done.map(function (d, k) { return d ? '✅' : (k === s.round ? '🎈' : '⚪'); }).join('');
  if (DEV) Adapters.assert(balloonState.pressure === 0, 'pressure reset on round start');
  if (balloonRoundRaf) Adapters.caf(balloonRoundRaf);
  balloonRoundRaf = Adapters.raf(function () {
    balloonRoundRaf = 0;
    if (balloonState === s && s.phase === 'play') s.roundActive = true;
  });
}
var BalloonGame = {
  id: 'balloon', name: Core.GAMES.balloon.name, emoji: '🎈', color: Core.GAMES.balloon.color, skill: Core.GAMES.balloon.skill, desc: Core.GAMES.balloon.desc,
  artBg: 'linear-gradient(160deg,#FF9ECF,#E84393 55%,#A61E68)', windSound: true,
  cv: $('#balCanvas'), cx: null, W: 0, H: 0, g: null, targets: [86, 112, 138, 160],
  art: function () { return '<span class="art-bal"><svg viewBox="0 0 100 120"><circle cx="50" cy="44" r="34" fill="none" stroke="#FFF6E3" stroke-width="2" stroke-dasharray="6 5" opacity=".8"/><ellipse cx="50" cy="46" rx="24" ry="27" fill="#FF6FB0" stroke="#A61E68" stroke-width="2.5"/><ellipse cx="41" cy="36" rx="7" ry="10" fill="#fff" opacity=".5"/><path d="M46 73l4 6 4-6z" fill="#A61E68"/><path d="M50 79q-8 16 2 34" fill="none" stroke="#FFF6E3" stroke-width="2"/></svg></span>'; },
  getDifficulty: function () { return S().settings.difficulty.balloon; },
  clearCanvas: function () {
    if (this.cx) this.cx.clearRect(0, 0, this.W, this.H);
    if (balloonState) { balloonState.shards.length = 0; balloonState.fly.x = 0; balloonState.fly.y = 0; }
  },
  start: function () {
    $('#balHint').textContent = coarse ? 'Дуй в нижний край телефона 📱 Ровно и мягко: до метки 🎯 и удержи!' : Core.INTRO.balloon;
    this.resize(); this.restart(); UI.autoCalibrate();
  },
  restart: function () {
    var c = cfg('balloon'), ff = [], i, done = [];
    for (i = 0; i < 12; i++) ff.push({ x: Adapters.random(), y: .1 + Adapters.random() * .6, p: Adapters.random() * TAU, s: .5 + Adapters.random() });
    for (i = 0; i < c.rounds; i++) done.push(false);
    balloonState = {
      cfg: c, round: 0, pressure: 0, hold: 0, popped: false, roundActive: false, phase: 'play', phaseT: 0, shown: false, pops: 0, grew: 0,
      shards: [], fly: { x: 0, y: 0 }, scale: clamp(Math.min(this.W || 600, this.H || 400) / 520, .6, 1.15), done: done, targetP: 1, popP: 2, ff: ff
    };
    $('#balPops').textContent = '0'; Breath.reset(); UI.praise.breakStreak();
    balloonResetRound(0);
  },
  pause: function () { UI.releaseWind(); },
  resume: function () {},
  cleanup: function () {
    UI.releaseWind(); Breath.hideRest();
    if (balloonRoundRaf) { Adapters.caf(balloonRoundRaf); balloonRoundRaf = 0; }
    balloonState = null;
  },
  resize: function () {
    var r = $('#balStage').getBoundingClientRect();
    this.W = Math.max(300, r.width); this.H = Math.max(200, r.height);
    var d = Math.min(devicePixelRatio || 1, 2);
    this.cv.width = this.W * d; this.cv.height = this.H * d;
    this.cx = this.cv.getContext('2d'); this.cx.setTransform(d, 0, 0, d, 0, 0);
    var c = this.cx, g = c.createLinearGradient(0, 0, 0, this.H);
    g.addColorStop(0, '#123B4A'); g.addColorStop(.5, '#3E2A56'); g.addColorStop(.82, '#7A2E5E'); g.addColorStop(1, '#241430');
    this.g = g;
    if (balloonState) balloonState.scale = clamp(Math.min(this.W, this.H) / 520, .6, 1.15);
  },
  update: function (dt, t, wind) {
    var s = balloonState; if (!s) return;
    var c = s.cfg, tol = c.tol * s.scale;
    Breath.update(dt, wind, s.phase === 'play');
    var inZone = s.pressure >= s.targetP - tol && s.pressure <= s.targetP + tol;
    if (s.phase === 'play' && s.roundActive) {
      var prev = s.pressure;
      s.pressure += wind * 54 * s.scale * dt;
      if (wind < .08) s.pressure = Math.max(0, s.pressure - 6 * s.scale * dt);
      s.grew = s.pressure - prev;
      if (inZone) {
        s.hold += dt;
        if (s.hold >= c.hold) {
          s.phase = 'fly'; s.roundActive = false; s.phaseT = 0; s.fly = { x: 0, y: 0 };
          AudioFX.success(); UI.confetti.burst(innerWidth * .56, innerHeight * .42, 22);
          praise(UI.praise.hit() ? 'streak' : 'round');
        }
      } else s.hold = Math.max(0, s.hold - dt * 1.6);
      /* Pop only when the round is live AND pressure actually grew this frame. */
      if (s.roundActive && s.grew > 0.001 && s.pressure >= s.popP) {
        s.popped = true; s.roundActive = false; s.phase = 'pop'; s.phaseT = 0; s.pops++;
        $('#balPops').textContent = s.pops; AudioFX.pop(); UI.mascot.pose('sad'); UI.praise.breakStreak();
        for (var i = 0; i < 30; i++) {
          var a = Adapters.random() * TAU, sp = 120 + Adapters.random() * 360;
          s.shards.push({ x: this.W * .56, y: this.H * .42, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 100, rot: Adapters.random() * TAU, vr: (Adapters.random() - .5) * 18, t: 0, life: .5 + Adapters.random() * .5, sz: 4 + Adapters.random() * 6 });
        }
        UI.toast('Ой, лопнул! Дуй мягче 🌬️');
      }
      if (s.phase === 'play') $('#balState').textContent = inZone ? 'Держи! ' + (c.hold - s.hold).toFixed(1) + 'с' : (s.pressure < s.targetP - tol ? 'Дуй плавно…' : 'Чуть сдуй! 😬');
    } else if (s.phase === 'pop') {
      s.phaseT += dt; $('#balState').textContent = 'Ой! 💥';
      if (s.phaseT > 1.15) balloonResetRound(s.round);
    } else if (s.phase === 'fly') {
      s.phaseT += dt; s.fly.y -= 150 * dt; s.fly.x = Math.sin(t * 3) * 14; $('#balState').textContent = 'Улетел! 🎉';
      if (s.phaseT > 1.5) {
        s.done[s.round] = true;
        if (s.round < c.rounds - 1) { balloonResetRound(s.round + 1); AudioFX.chime(); }
        else if (!s.shown) {
          s.shown = true; s.phase = 'won'; s.roundActive = false;
          var metric = { pops: s.pops, rounds: c.rounds };
          var stars = Core.starsFor('balloon', metric);
          if (s.pops === 0) praise('perfect');
          var lines = ['Шарики: ' + c.rounds + '/' + c.rounds, 'Лопнуло: ' + s.pops, 'Режим: ' + Core.DIFF_NAME[this.getDifficulty()]];
          award('balloon', stars, lines, metric);
          var self = this;
          KeshaVoice.say('balloon.outtro', { fallbackText: Core.OUTRO.balloon });
          UI.result.show({ emoji: '🎈', title: 'Все шарики готовы!', stars: stars, lines: lines, replay: function () { self.restart(); } });
        }
      }
    }
    s.shards = s.shards.filter(function (p) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 700 * dt; p.rot += p.vr * dt; return p.t < p.life; });
    $('#balNeedle').style.transform = 'scaleX(' + clamp(s.pressure / s.popP, 0, 1) + ')';
    $('#balPct').textContent = Math.round(s.pressure / Math.max(1, s.targetP) * 100) + '%';
    this.draw(t, wind, inZone && s.phase === 'play');
  },
  draw: function (t, wind, inZone) {
    var c = this.cx, W = this.W, H = this.H, s = balloonState, i;
    c.fillStyle = this.g; c.fillRect(0, 0, W, H);
    c.fillStyle = 'rgba(255,246,227,.8)';
    for (i = 0; i < 24; i++) { var x = (i * 97.3) % W, y = (i * 57.7) % (H * .4); c.globalAlpha = (.4 + .6 * Math.abs(Math.sin(t * 1.5 + i))) * .7; c.fillRect(x, y, 2, 2); }
    c.globalAlpha = 1;
    for (i = 0; i < s.ff.length; i++) {
      var f = s.ff[i], fx = f.x * W + Math.sin(t * .6 + f.p) * 30, fy = f.y * H + Math.cos(t * .5 + f.p) * 22, fa = .35 + .5 * Math.abs(Math.sin(t * 2 + f.p));
      var fg = c.createRadialGradient(fx, fy, 0, fx, fy, 7 * f.s);
      fg.addColorStop(0, 'rgba(255,220,120,' + fa + ')'); fg.addColorStop(1, 'rgba(255,220,120,0)');
      c.fillStyle = fg; c.beginPath(); c.arc(fx, fy, 7 * f.s, 0, TAU); c.fill();
    }
    c.fillStyle = '#0B2E22'; c.beginPath(); c.moveTo(0, H);
    for (var gx = 0; gx <= W; gx += 30) c.lineTo(gx, H - 26 - Math.sin(gx * .05) * 8);
    c.lineTo(W, H); c.closePath(); c.fill();
    var r = 24 + s.pressure, bx = W * .56 + s.fly.x, by = H * .42 + s.fly.y, tx = W * .17, ty = H - 58;
    c.save(); c.translate(tx, ty);
    c.strokeStyle = '#0E7DC2'; c.lineWidth = 8; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-38, 12); c.quadraticCurveTo(-62, 4 + Math.sin(t * 2) * 6, -58, -18); c.stroke();
    c.fillStyle = '#E8332F'; c.strokeStyle = '#33200F'; c.lineWidth = 3;
    c.beginPath(); c.ellipse(0, 4, 42, 34, 0, 0, TAU); c.fill(); c.stroke();
    c.fillStyle = '#FFC53D'; c.beginPath(); c.ellipse(6, 14, 20, 16, 0, 0, TAU); c.fill();
    c.fillStyle = '#0E7DC2'; c.beginPath(); c.ellipse(-22, 0, 14, 22, .4, 0, TAU); c.fill(); c.stroke();
    var wv = s.phase === 'fly' ? Math.sin(t * 10) * .5 : 0;
    c.save(); c.translate(28, -10); c.rotate(-.5 + wv);
    c.fillStyle = '#0E7DC2'; c.beginPath(); c.ellipse(14, -8, 18, 9, -.5, 0, TAU); c.fill(); c.stroke(); c.restore();
    ShipGame.parrotFace(c, -4, -42, 24); c.restore();
    if (s.phase === 'play') {
      c.strokeStyle = 'rgba(255,246,227,.85)'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(tx + 52, ty - 30); c.quadraticCurveTo((tx + 52 + bx) / 2 + Math.sin(t * 1.6) * 16, (ty - 30 + by + r * 1.12) / 2 + 20, bx, by + r * 1.12 + 6); c.stroke();
      c.setLineDash([10, 8]); c.strokeStyle = '#FFC53D'; c.lineWidth = 2.5;
      c.beginPath(); c.arc(W * .56, H * .42, s.targetP + 24, 0, TAU); c.stroke();
      c.setLineDash([4, 10]); c.strokeStyle = 'rgba(255,77,94,.4)'; c.lineWidth = 2;
      c.beginPath(); c.arc(W * .56, H * .42, s.popP + 24, 0, TAU); c.stroke(); c.setLineDash([]);
      c.fillStyle = '#FFC53D'; c.font = '900 13px Nunito, sans-serif'; c.textAlign = 'center'; c.fillText('🎯 метка', W * .56, H * .42 - s.targetP - 34);
    } else if (s.phase === 'fly') {
      c.strokeStyle = 'rgba(255,246,227,.85)'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(bx, by + r * 1.12 + 6); c.quadraticCurveTo(bx + Math.sin(t * 4) * 10, by + r * 1.12 + 34, bx - 6, by + r * 1.12 + 56); c.stroke();
    }
    if (s.phase === 'play' || s.phase === 'fly') {
      var bg = c.createRadialGradient(bx - r * .32, by - r * .38, r * .1, bx, by, r * 1.2);
      bg.addColorStop(0, '#FF9ECF'); bg.addColorStop(.55, '#E84393'); bg.addColorStop(1, '#A61E68');
      c.fillStyle = bg; c.strokeStyle = inZone ? '#7ED321' : '#8F1B57'; c.lineWidth = inZone ? 4 : 3;
      c.beginPath(); c.ellipse(bx, by, r, r * 1.12, 0, 0, TAU); c.fill(); c.stroke();
      c.fillStyle = 'rgba(255,255,255,.4)'; c.beginPath(); c.ellipse(bx - r * .34, by - r * .42, r * .2, r * .3, -.5, 0, TAU); c.fill();
      c.fillStyle = '#8F1B57'; c.beginPath(); c.moveTo(bx - 6, by + r * 1.12); c.lineTo(bx + 6, by + r * 1.12); c.lineTo(bx, by + r * 1.12 + 8); c.closePath(); c.fill();
      if (s.hold > 0) {
        c.strokeStyle = '#7ED321'; c.lineWidth = 7; c.lineCap = 'round';
        c.beginPath(); c.arc(bx, by, r + 16, -Math.PI / 2, -Math.PI / 2 + TAU * (s.hold / s.cfg.hold)); c.stroke();
      }
    }
    for (i = 0; i < s.shards.length; i++) {
      var p = s.shards[i];
      c.save(); c.globalAlpha = 1 - p.t / p.life; c.translate(p.x, p.y); c.rotate(p.rot);
      c.fillStyle = p.sz > 7 ? '#E84393' : '#FF6FB0'; c.fillRect(-p.sz / 2, -p.sz / 3, p.sz, p.sz * .66); c.restore();
    }
    if (wind > .1 && s.phase === 'play') {
      c.strokeStyle = 'rgba(180,230,255,' + wind * .7 + ')'; c.lineWidth = 2.5; c.lineCap = 'round';
      for (i = 0; i < 3; i++) {
        var ph = (t * 2.2 + i * .33) % 1, x0 = tx + 18, y0 = ty - 52;
        var wx = x0 + ph * (bx - x0 - 30), wy = y0 + ph * (by - y0) + Math.sin(ph * 9 + i) * 8;
        c.beginPath(); c.moveTo(wx, wy); c.quadraticCurveTo(wx + 12, wy - 4, wx + 24, wy); c.stroke();
      }
    }
  }
};
$('#balRestart').addEventListener('click', function () { AudioFX.click(); BalloonGame.restart(); UI.toast('Новые шарики! 🎈'); });

