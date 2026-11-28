/* js/games/syll.js — механический сплит из app.js, секции: GAME: syllable paths. Контракт: глобалы в window. */
'use strict';
/* ==================== GAME: syllable paths ==================== */
var SyllGame = {
  id: 'syll', name: Core.GAMES.syll.name, emoji: '👏', color: Core.GAMES.syll.color, skill: Core.GAMES.syll.skill, desc: Core.GAMES.syll.desc,
  artBg: 'linear-gradient(160deg,#FFC99A,#FF9243 55%,#E85D04)', st: null, timers: [],
  art: function () { return '<span class="art-syll"><i></i><i></i><i></i><i></i></span>'; },
  getDifficulty: function () { return S().settings.difficulty.syll; },
  clear: function () { this.timers.forEach(clearTimeout); this.timers = []; },
  later: function (fn, ms) { this.timers.push(setTimeout(fn, ms)); },
  start: function () { this.restart(); this.micNote(); },
  restart: function () {
    this.clear();
    var c = cfg('syll');
    this.st = { cfg: c, rounds: shuffle(Core.SYLL_POOLS[c.pool]).slice(0, 6), idx: 0, phase: 'idle', taps: [], expected: [], perfect: 0, exact: 0, total: 0, tempo: c.tempo };
    $('#syllPerfect').textContent = '0'; UI.praise.breakStreak(); this.startRound(0);
  },
  pause: function () { this.clear(); $('#syllPad').classList.remove('beat'); },
  resume: function () { if (this.st && (this.st.phase === 'listen' || this.st.phase === 'repeat')) this.startRound(this.st.idx); },
  cleanup: function () { this.clear(); this.st = null; },
  micNote: function () { $('#syllMicState').textContent = Mic.enabled ? 'ловим слоги ✅' : 'микрофон выкл'; },
  dots: function () {
    var s = this.st, box = $('#syllDots'); box.innerHTML = '';
    s.rounds.forEach(function (_, i) { var d = document.createElement('i'); if (i < s.idx) d.className = 'done'; else if (i === s.idx) d.className = 'cur'; box.appendChild(d); });
    $('#syllRoundLabel').textContent = Math.min(s.idx + 1, 6) + '/6';
  },
  startRound: function (i) {
    var s = this.st, self = this;
    this.clear(); s.idx = i; s.taps = []; s.expected = []; s.phase = 'listen';
    s.tempo = Math.max(380, s.cfg.tempo - s.cfg.accel * i);
    var word = s.rounds[i], parts = word.w.split('-'); s.parts = parts;
    $('#syllWordEm').textContent = word.em; $('#syllWordText').textContent = word.w;
    var track = $('#syllTrack'); track.innerHTML = '';
    parts.forEach(function (p) { var d = document.createElement('div'); d.className = 'stone'; d.textContent = p; track.appendChild(d); });
    var ph = $('#syllPhase'); ph.textContent = 'Слушай… 👂'; ph.className = 'rPhase listen';
    $('#syllMsg').textContent = 'Кеша хлопает: ' + word.w + '. Темп ' + s.tempo + ' мс.';
    $('#syllPad').classList.add('locked'); this.dots();
    var stones = $$('#syllTrack .stone');
    parts.forEach(function (_, k) {
      self.later(function () {
        AudioFX.clap();
        var st = stones[k]; st.classList.add('clap', 'wave');
        var p = $('#syllParrot'); p.classList.add('hit');
        self.later(function () { st.classList.remove('clap', 'wave'); p.classList.remove('hit'); }, 260);
        if (k === parts.length - 1) self.later(function () { self.beginRepeat(); }, s.tempo);
      }, 600 + k * s.tempo);
    });
  },
  beginRepeat: function () {
    var s = this.st, self = this;
    s.phase = 'repeat'; s.taps = [];
    var ph = $('#syllPhase'); ph.textContent = 'Твоя очередь! 👏'; ph.className = 'rPhase go';
    $('#syllMsg').textContent = 'Хлопай в такт: пробел, кнопка или голосом 🎤';
    $('#syllPad').classList.remove('locked');
    var t0 = Adapters.perf() + s.tempo;
    s.expected = s.parts.map(function (_, k) { return t0 + k * s.tempo; });
    var pad = $('#syllPad');
    s.expected.forEach(function (tm) {
      self.later(function () {
        if (s.phase !== 'repeat') return;
        AudioFX.tick(); pad.classList.add('beat'); self.later(function () { pad.classList.remove('beat'); }, 200);
      }, Math.max(0, tm - Adapters.perf()));
    });
    this.later(function () {
      if (s.phase !== 'repeat') return;
      var stones = $$('#syllTrack .stone');
      while (s.taps.length < s.parts.length) { stones[s.taps.length].classList.add('mid', 'wave'); s.taps.push(false); }
      self.completeRound();
    }, Math.max(0, s.expected[s.parts.length - 1] - Adapters.perf()) + s.tempo * 1.6);
  },
  tap: function () {
    var s = this.st; if (!s || s.phase !== 'repeat' || s.taps.length >= s.parts.length) return;
    var self = this, k = s.taps.length, ok = Math.abs(Adapters.perf() - s.expected[k]) <= 120;
    s.taps.push(ok);
    var st = $$('#syllTrack .stone')[k]; st.classList.add(ok ? 'ok' : 'mid', 'wave');
    AudioFX.clap(); buzz(10);
    var pad = $('#syllPad'); pad.classList.add('flash'); this.later(function () { pad.classList.remove('flash'); }, 180);
    if (s.taps.length === s.parts.length) this.later(function () { self.completeRound(); }, 260);
  },
  completeRound: function () {
    var s = this.st; if (s.phase !== 'repeat') return;
    var self = this;
    s.phase = 'done'; this.clear(); $('#syllPad').classList.add('locked');
    var allOk = s.taps.every(Boolean);
    s.exact += s.taps.filter(Boolean).length; s.total += s.taps.length;
    if (allOk) {
      s.perfect++; $('#syllPerfect').textContent = s.perfect; AudioFX.collect();
      $('#syllPhase').textContent = 'Точно в такт! 🎯'; $('#syllPhase').className = 'rPhase go';
      praise(UI.praise.hit() ? 'streak' : 'round');
    } else {
      AudioFX.chime(); UI.praise.breakStreak();
      $('#syllPhase').textContent = 'Хорошо! Жёлтые — чуть мимо такта'; $('#syllPhase').className = 'rPhase listen';
      praise('round', { text: 'Хорошо! Ещё точнее 🎯' });
    }
    this.later(function () {
      if (s.idx < 5) self.startRound(s.idx + 1);
      else {
        var metric = { perfect: s.perfect, exact: s.exact, total: s.total };
        var stars = Core.starsFor('syll', metric);
        if (s.perfect === 6) praise('perfect');
        var pct = Math.round(s.exact / Math.max(1, s.total) * 100);
        var lines = ['Слов: 6/6', 'Точных хлопков: ' + s.exact + '/' + s.total + ' (' + pct + '%)', 'Идеальных слов: ' + s.perfect + '/6'];
        award('syll', stars, lines, metric);
        KeshaVoice.say('syll.outtro', { fallbackText: Core.OUTRO.syll });
        UI.result.show({ emoji: '👏', title: 'Дорожка пройдена!', stars: stars, lines: lines, replay: function () { self.restart(); } });
      }
    }, 950);
  },
  update: function () { var s = this.st; if (s && s.phase === 'repeat' && Mic.enabled && Mic.onset) this.tap(); }
};
$('#syllPad').addEventListener('pointerdown', function (e) { e.preventDefault(); SyllGame.tap(); });
$('#syllRestart').addEventListener('click', function () { AudioFX.click(); SyllGame.restart(); });

