/* js/ui/mascot.js — механический сплит из app.js, секции: UI: confetti + mascot + praise/award. Контракт: глобалы в window. */
'use strict';
/* ==================== UI: confetti + feather particles ==================== */
UI.confetti = {
  cv: $('#fx'), cx: null, parts: [], dirty: false,
  colors: ['#FF7A1A', '#FFC53D', '#7ED321', '#29B6E8', '#E84393', '#FF4D5E', '#FFF6E3'],
  resize: function () {
    var d = Math.min(devicePixelRatio || 1, 2);
    this.cv.width = innerWidth * d; this.cv.height = innerHeight * d;
    this.cx = this.cv.getContext('2d'); this.cx.setTransform(d, 0, 0, d, 0, 0);
  },
  burst: function (x, y, n) {
    n = n || 28; if (reducedMotion()) n = Math.min(n, 8);
    for (var i = 0; i < n; i++) {
      var a = Adapters.random() * TAU, sp = 140 + Adapters.random() * 420;
      this.parts.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 160, rot: Adapters.random() * TAU, vr: (Adapters.random() - .5) * 16, s: 5 + Adapters.random() * 6, c: this.colors[i % 7], life: .9 + Adapters.random() * .7, t: 0, sh: i % 2 });
    }
  },
  feathers: function (n) {
    n = n || 12;
    if (coarse || reducedMotion()) { this.burst(innerWidth * .7, innerHeight * .6, 14); return; }
    var ox = innerWidth - 90, oy = innerHeight - 90;
    for (var i = 0; i < n; i++) {
      var a = -Math.PI / 2 + (Adapters.random() - .5) * 1.6, sp = 180 + Adapters.random() * 300;
      this.parts.push({ x: ox, y: oy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, rot: Adapters.random() * TAU, vr: (Adapters.random() - .5) * 10, s: 8 + Adapters.random() * 8, c: this.colors[i % 7], life: 1.2, t: 0, sh: 2 });
    }
  },
  rain: function (n) {
    n = n || 80; if (reducedMotion()) n = 20;
    for (var i = 0; i < n; i++) this.parts.push({ x: Adapters.random() * innerWidth, y: -Adapters.random() * innerHeight * .3 - 10, vx: (Adapters.random() - .5) * 120, vy: 60 + Adapters.random() * 160, rot: Adapters.random() * TAU, vr: (Adapters.random() - .5) * 12, s: 6 + Adapters.random() * 6, c: this.colors[i % 7], life: 1.8 + Adapters.random() * 1.2, t: 0, sh: i % 2 });
  },
  update: function (dt) {
    if (!this.parts.length) { if (this.dirty) { this.cx.clearRect(0, 0, innerWidth, innerHeight); this.dirty = false; } return; }
    this.dirty = true;
    var c = this.cx; c.clearRect(0, 0, innerWidth, innerHeight);
    this.parts = this.parts.filter(function (p) {
      p.t += dt; if (p.t > p.life || p.y > innerHeight + 40) return false;
      p.vy += (p.sh === 2 ? 420 : 760) * dt; p.vx *= (1 - 1.2 * dt);
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      c.save(); c.globalAlpha = Math.max(0, 1 - p.t / p.life); c.translate(p.x, p.y); c.rotate(p.rot); c.fillStyle = p.c;
      if (p.sh === 2) {
        c.beginPath(); c.ellipse(0, 0, p.s * .42, p.s, 0, 0, TAU); c.fill();
        c.strokeStyle = 'rgba(51,32,15,.55)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(0, -p.s); c.lineTo(0, p.s); c.stroke();
      } else if (p.sh) c.fillRect(-p.s / 2, -p.s / 3, p.s, p.s * .66);
      else { c.beginPath(); c.arc(0, 0, p.s / 2, 0, TAU); c.fill(); }
      c.restore(); return true;
    });
  }
};
UI.confetti.resize();

/* ==================== UI: mascot ==================== */
UI.mascot = {
  sleep: false, idle: 0, _t: null, px: 0, py: 0, dirty: false,
  wrap: $('#mascotWrap'), hero: $('#parrotHero'), mini: $('#logoBtn'),
  wake: function () {
    this.idle = 0;
    if (this.sleep) { this.sleep = false; this.hero.classList.remove('sleep'); this.wrap.classList.remove('sleeping'); this.mini.classList.remove('sleep'); }
  },
  track: function (x, y) {
    var r = this.wrap.getBoundingClientRect();
    var cx = r.width ? r.left + r.width / 2 : innerWidth * .25, cy = r.height ? r.top + r.height * .4 : innerHeight * .4;
    this.px = clamp((x - cx) / Math.max(innerWidth * .5, 1), -1, 1);
    this.py = clamp((y - cy) / Math.max(innerHeight * .5, 1), -1, 1);
    this.dirty = true; this.wake();
  },
  pose: function (kind) {
    var self = this;
    clearTimeout(this._t);
    this.wrap.classList.remove('happy', 'sad', 'chirp', 'double');
    this.mini.classList.remove('happy', 'sad', 'double');
    void this.wrap.offsetWidth;
    var cls = (kind === 'perfect' || kind === 'gameWin') ? 'happy' : kind === 'streak' ? 'double' : kind === 'sad' ? 'sad' : 'chirp';
    this.wrap.classList.add(cls); this.mini.classList.add(cls === 'chirp' ? 'happy' : cls);
    this._t = setTimeout(function () { self.wrap.classList.remove(cls); self.mini.classList.remove('happy', 'sad', 'double'); }, kind === 'sad' ? 600 : 1000);
  },
  speaking: function (on) {
    this.wrap.classList.toggle('speaking', !!on);
    $('#keshaSays').classList.toggle('speaking', !!on);
    $('#tutMascot').classList.toggle('speaking', !!on);
  },
  tick: function (dt) {
    this.idle += dt;
    if (!this.sleep && this.idle > 8) { this.sleep = true; this.hero.classList.add('sleep'); this.wrap.classList.add('sleeping'); this.mini.classList.add('sleep'); }
    if (this.dirty) {
      this.dirty = false;
      var p = $('#pupils'), m = $('#miniPupils');
      if (p) p.style.transform = 'translate(' + this.px * 4 + 'px,' + this.py * 3 + 'px)';
      if (m) m.style.transform = 'translate(' + this.px * 1.6 + 'px,' + this.py * 1.2 + 'px)';
    }
  }
};
KeshaVoice.onChange(function (playing) { UI.mascot.speaking(playing); });
UI.mascot.wrap.addEventListener('pointerdown', function () {
  UI.mascot.wake(); UI.mascot.pose('chirp'); AudioFX.chirp();
  if (Adapters.random() < .5) KeshaVoice.say('game.welcome', { fallbackText: 'Чик-чирик! Привет!' });
});

/* ==================== UI: praise bubble + public praise API ==================== */
UI.praise = {
  timer: null, lastRoundAt: 0, lastText: {}, streak: 0,
  pick: function (level) {
    var arr = Core.PRAISE[level] || Core.PRAISE.round, t, guard = 0;
    do { t = arr[Math.floor(Adapters.random() * arr.length)]; guard++; } while (t === this.lastText[level] && guard < 8);
    this.lastText[level] = t; return t;
  },
  hit: function () { this.streak++; return this.streak % 3 === 0; },
  breakStreak: function () { this.streak = 0; },
  show: function (level, text, action) {
    var box = $('#keshaSays'), now = Adapters.perf();
    if (level === 'gameWin') { this.hide(); return; }
    if (level === 'round' && now - this.lastRoundAt < 1200) return;
    if (level === 'round') this.lastRoundAt = now;
    $('#ksText').textContent = text;
    var btn = $('#ksBtn');
    if (action) { btn.hidden = false; btn.textContent = action.label; btn.onclick = function () { UI.praise.hide(); action.fn(); }; }
    else { btn.hidden = true; btn.onclick = null; }
    box.hidden = false; box.classList.remove('show'); void box.offsetWidth; box.classList.add('show');
    clearTimeout(this.timer);
    this.timer = setTimeout(function () { UI.praise.hide(); }, level === 'round' ? 2500 : 4000);
  },
  hide: function () {
    var box = $('#keshaSays'); box.classList.remove('show'); clearTimeout(this.timer);
    this.timer = setTimeout(function () { box.hidden = true; }, 260);
  }
};
$('#keshaSays').addEventListener('click', function (e) { if (e.target.id !== 'ksBtn') UI.praise.hide(); });

function praise(level, opt) {
  opt = opt || {};
  var text = opt.text || UI.praise.pick(level);
  Store.dispatch({ type: 'child/praise' });
  UI.mascot.wake(); UI.mascot.pose(level);
  if (level === 'round') { AudioFX.chirp(); KeshaVoice.say('praise.round.' + (1 + Math.floor(Adapters.random() * 5)), { fallbackText: text }); }
  else if (level === 'streak') { AudioFX.chirp(); setTimeout(function () { AudioFX.chirp(); }, 180); KeshaVoice.say('praise.streak', { fallbackText: text }); }
  else if (level === 'perfect') { AudioFX.fanfare(); UI.confetti.feathers(12); KeshaVoice.say('praise.perfect', { fallbackText: text }); }
  else if (level === 'gameWin') { AudioFX.fanfare(); UI.confetti.feathers(12); KeshaVoice.say('praise.gameWin', { fallbackText: text }); }
  UI.praise.show(level, text, opt.action);
  UI.refreshHeader();
  Achievements.check({});
  return text;
}

/* Single entry point: every game reports its result here. */
function award(game, stars, lines, metric) {
  var p = currentChild(); if (!p) return;
  var best = Object.assign({}, p.best);
  if (stars > (p.best[game] || 0)) best[game] = stars;
  var cur = stars === 3 ? (p.streak.current || 0) + 1 : 0;
  Store.dispatch({ type: 'child/update', payload: { id: p.id, patch: { best: best, streak: { current: cur, best: Math.max(p.streak.best || 0, cur) } } } });
  if (typeof Streak !== 'undefined') Streak.onStars(p.id, stars); /* дневная серия и цель */
  if (S().session) Store.dispatch({ type: 'session/entry', payload: { game: game, stars: stars, info: lines } });
  UI.refreshHeader();
  Achievements.check({ game: game, metric: metric || {} });
  var b = $('#bank'); b.classList.remove('pulse'); void b.offsetWidth; b.classList.add('pulse');
  if (S().session && typeof Cabinet !== 'undefined' && Cabinet.renderSession) Cabinet.renderSession();
}

