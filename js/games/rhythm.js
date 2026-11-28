/* js/games/rhythm.js — механический сплит из app.js, секции: GAME: rhythm. Контракт: глобалы в window. */
'use strict';
/* ==================== GAME: rhythm ==================== */
var RhythmGame = {
  id: 'rhythm', name: Core.GAMES.rhythm.name, emoji: '🥁', color: Core.GAMES.rhythm.color, skill: Core.GAMES.rhythm.skill, desc: Core.GAMES.rhythm.desc,
  artBg: 'linear-gradient(160deg,#FFE9A8,#FFC53D 55%,#F5A623)', st: null, timers: [],
  art: function () { return '<span class="art-rhy"><i class="d1"></i><i class="d2"></i></span>'; },
  getDifficulty: function () { return S().settings.difficulty.rhythm; },
  clear: function () { this.timers.forEach(clearTimeout); this.timers = []; },
  later: function (fn, ms) { this.timers.push(setTimeout(fn, ms)); },
  start: function () { this.restart(); },
  restart: function () {
    this.clear();
    var c = cfg('rhythm');
    this.st = { cfg: c, pats: Core.RHY_PATTERNS.slice(0, c.count), lvl: 0, phase: 'idle', input: [], attempts: 0, first: 0 };
    $('#rFirst').textContent = '0'; UI.praise.breakStreak(); this.play();
  },
  pause: function () { this.clear(); },
  resume: function () { if (this.st && this.st.phase === 'listen') this.play(); },
  cleanup: function () { this.clear(); this.st = null; },
  levelUI: function () {
    var s = this.st;
    $('#rLevel').textContent = (s.lvl + 1) + '/' + s.cfg.count;
    var box = $('#rDotsLevel'); box.innerHTML = '';
    s.pats.forEach(function (_, i) { var d = document.createElement('i'); if (i < s.lvl) d.className = 'done'; else if (i === s.lvl) d.className = 'cur'; box.appendChild(d); });
    var dots = $('#rDots'); dots.innerHTML = '';
    s.pats[s.lvl].forEach(function (v) { var d = document.createElement('i'); d.className = v ? 'high' : 'low'; dots.appendChild(d); });
  },
  flash: function (v) {
    var pad = v ? $('#padHigh') : $('#padLow'), self = this;
    pad.classList.remove('flash'); void pad.offsetWidth; pad.classList.add('flash');
    this.later(function () { pad.classList.remove('flash'); }, 280);
    if (v) AudioFX.drumHigh(); else AudioFX.drumLow();
    var tg = $('#rParrot'); tg.classList.add('hit'); this.later(function () { tg.classList.remove('hit'); }, 140);
  },
  play: function () {
    var s = this.st, self = this;
    this.clear(); s.phase = 'listen'; s.input = [];
    $('#rPads').classList.add('locked');
    var ph = $('#rPhase'); ph.textContent = 'Слушай… 👂'; ph.className = 'rPhase listen';
    $('#rMsg').textContent = s.attempts ? 'Слушай ещё раз внимательно' : 'Кеша стучит — запоминай!';
    this.levelUI();
    var pat = s.pats[s.lvl], dots = $$('#rDots i');
    pat.forEach(function (v, i) {
      self.later(function () {
        self.flash(v); dots[i].classList.add('played');
        if (i === pat.length - 1) self.later(function () {
          s.phase = 'input'; $('#rPads').classList.remove('locked');
          ph.textContent = 'Твоя очередь! 🥁'; ph.className = 'rPhase go';
          $('#rMsg').textContent = 'Повтори ритм на барабанах';
          dots.forEach(function (d) { d.classList.remove('played'); });
          dots[0].classList.add('now'); AudioFX.chime();
        }, s.cfg.step);
      }, 600 + i * s.cfg.step);
    });
  },
  tap: function (v) {
    var s = this.st; if (!s || s.phase !== 'input') return;
    var self = this;
    this.flash(v);
    var pat = s.pats[s.lvl], idx = s.input.length, dots = $$('#rDots i');
    if (pat[idx] === v) {
      s.input.push(v); dots[idx].classList.remove('now'); dots[idx].classList.add('played');
      if (s.input.length < pat.length) dots[s.input.length].classList.add('now');
      if (s.input.length === pat.length) {
        s.phase = 'wait'; $('#rPads').classList.add('locked');
        var first = s.attempts === 0;
        if (first) { s.first++; $('#rFirst').textContent = s.first; }
        AudioFX.collect(); praise(first && UI.praise.hit() ? 'streak' : 'round');
        var ph = $('#rPhase'); ph.textContent = 'Верно! 🎉'; ph.className = 'rPhase go';
        this.later(function () {
          if (s.lvl < s.cfg.count - 1) { s.lvl++; s.attempts = 0; self.play(); }
          else {
            var metric = { first: s.first, count: s.cfg.count };
            var stars = Core.starsFor('rhythm', metric);
            if (s.first === s.cfg.count) praise('perfect');
            var lines = ['Узоры: ' + s.cfg.count + '/' + s.cfg.count, 'С первого раза: ' + s.first + '/' + s.cfg.count, 'Режим: ' + Core.DIFF_NAME[self.getDifficulty()]];
            award('rhythm', stars, lines, metric);
            KeshaVoice.say('rhythm.outtro', { fallbackText: Core.OUTRO.rhythm });
            UI.result.show({ emoji: '🥁', title: 'Ты — мастер ритма!', stars: stars, lines: lines, replay: function () { self.restart(); } });
          }
        }, 950);
      }
    } else {
      s.phase = 'wait'; s.attempts++; $('#rPads').classList.add('locked');
      AudioFX.wrong(); UI.mascot.pose('sad'); UI.praise.breakStreak();
      var ph2 = $('#rPhase'); ph2.textContent = 'Ой, не так 😅'; ph2.className = 'rPhase bad';
      $('#rMsg').textContent = 'Ничего! Послушай ещё раз';
      this.later(function () { self.play(); }, 1100);
    }
  }
};
$('#padLow').addEventListener('pointerdown', function (e) { e.preventDefault(); RhythmGame.tap(0); });
$('#padHigh').addEventListener('pointerdown', function (e) { e.preventDefault(); RhythmGame.tap(1); });
$('#rRestart').addEventListener('click', function () { AudioFX.click(); RhythmGame.restart(); });

