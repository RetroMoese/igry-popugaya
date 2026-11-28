/* js/games/math.js — механический сплит из app.js, секции: GAME: math. Контракт: глобалы в window. */
'use strict';
/* ==================== GAME: math ==================== */
var MathGame = {
  id: 'math', name: Core.GAMES.math.name, emoji: '🐛', color: Core.GAMES.math.color, skill: Core.GAMES.math.skill, desc: Core.GAMES.math.desc,
  artBg: 'linear-gradient(160deg,#9FE3C4,#38B87C 55%,#0C8A5A)', st: null, _t: null,
  art: function () { return '<span class="art-math"><span class="row"><span>🍎</span><span>🍎</span><span>🍎</span></span><b>1 2 3</b></span>'; },
  getDifficulty: function () { return S().settings.difficulty.math; },
  start: function () { this.restart(); },
  restart: function () {
    clearTimeout(this._t); KeshaVoice.stop();
    var c = cfg('math'), mode = S().settings.mathMode, base = (Adapters.now() % 100000) | 0, rounds = [];
    for (var i = 0; i < c.n; i++) rounds.push(Core.generateMathRound(mode, this.getDifficulty(), base + i * 977 + 13));
    this.st = { cfg: c, rounds: rounds, idx: 0, errors: 0, phase: 'ask', n: rounds.length, firstTry: 0, wrongThis: 0 };
    $('#mathErr').textContent = '0'; UI.praise.breakStreak(); this.syncMode(); this.renderRound();
  },
  syncMode: function () {
    var easy = this.getDifficulty() === 'easy', sel = $('#mathMode');
    Array.prototype.forEach.call(sel.options, function (o) { o.disabled = easy && (o.value === 'pattern' || o.value === 'shape'); });
    if (easy && (sel.value === 'pattern' || sel.value === 'shape')) {
      sel.value = 'mix'; Store.dispatch({ type: 'settings/patch', payload: { mathMode: 'mix' } });
    }
    sel.value = S().settings.mathMode;
  },
  pause: function () { clearTimeout(this._t); KeshaVoice.stop(); $('#mathParrot').classList.remove('speaking'); },
  resume: function () { if (this.st && this.st.phase === 'ask') this.say(); },
  cleanup: function () { clearTimeout(this._t); KeshaVoice.stop(); this.st = null; },
  dots: function () {
    var s = this.st, box = $('#mathDots'); box.innerHTML = '';
    s.rounds.forEach(function (_, i) { var d = document.createElement('i'); if (i < s.idx) d.className = 'done'; else if (i === s.idx) d.className = 'cur'; box.appendChild(d); });
    $('#mathRoundLabel').textContent = Math.min(s.idx + 1, s.n) + '/' + s.n;
  },
  renderRound: function () {
    var s = this.st, self = this, r = s.rounds[s.idx];
    s.phase = 'ask'; s.wrongThis = 0;
    $('#mathIcon').textContent = r.icon; $('#mathPrompt').textContent = r.prompt;
    $('#mathFeedback').textContent = ''; $('#mathOptions').classList.remove('locked');
    var stage = $('#mathStage'); stage.innerHTML = '';
    if (r.mode === 'count') {
      var box = document.createElement('div'); box.className = 'mathItems';
      r.items.forEach(function (e, i) { var sp = document.createElement('span'); sp.textContent = e; sp.style.animationDelay = (i * .06) + 's'; box.appendChild(sp); });
      stage.appendChild(box);
    } else if (r.mode === 'compare') {
      var wrap = document.createElement('div'); wrap.className = 'mathClouds';
      r.groups.forEach(function (g) {
        var cl = document.createElement('div'); cl.className = 'mathCloud';
        var html = '<b>' + g.label + '</b>';
        for (var i = 0; i < g.n; i++) html += '<span>' + g.emoji + '</span>';
        cl.innerHTML = html; wrap.appendChild(cl);
      });
      stage.appendChild(wrap);
    } else if (r.mode === 'pattern') {
      var row = document.createElement('div'); row.className = 'mathRow';
      r.sequence.forEach(function (e) { var sp = document.createElement('span'); sp.textContent = e; row.appendChild(sp); });
      var miss = document.createElement('div'); miss.className = 'miss'; miss.textContent = '?'; row.appendChild(miss);
      stage.appendChild(row);
    } else {
      var sm = document.createElement('div'); sm.className = 'mathSample';
      sm.innerHTML = '<small>Такой же:</small><span style="font-size:' + (r.sample.big ? 54 : 34) + 'px;line-height:1">' + r.sample.emoji + '</span>';
      stage.appendChild(sm);
    }
    var opts = $('#mathOptions'); opts.innerHTML = '';
    r.options.forEach(function (o, i) {
      var b = document.createElement('button'); b.className = 'mathOpt'; b.dataset.i = i;
      if (o.emoji) b.innerHTML = '<span class="em" style="font-size:' + (o.big === undefined ? 38 : (o.big ? 46 : 28)) + 'px">' + o.emoji + '</span><small>' + (i + 1) + '</small>';
      else b.innerHTML = esc(o.label) + (o.sub ? '<small>' + esc(o.sub) + '</small>' : '<small>' + (i + 1) + '</small>');
      b.addEventListener('click', function () { self.answer(i, b); });
      opts.appendChild(b);
    });
    this.dots();
    this._t = setTimeout(function () { self.say(); }, 400);
  },
  say: function () {
    var s = this.st; if (!s || s.phase !== 'ask') return;
    var r = s.rounds[s.idx], p = $('#mathParrot');
    if (!S().settings.voice.enabled || AudioFX.muted || !Adapters.speech()) { $('#mathFeedback').textContent = '🔇 Включи звук, чтобы услышать вопрос'; return; }
    p.classList.add('speaking');
    KeshaVoice.sayText(r.speak, { rate: s.cfg.rate, onEnd: function () { p.classList.remove('speaking'); } });
    setTimeout(function () { p.classList.remove('speaking'); }, 1600);
  },
  answer: function (i, btn) {
    var s = this.st; if (!s || s.phase !== 'ask') return;
    var self = this;
    AudioFX.click();
    btn.style.transform = 'scale(.94)'; setTimeout(function () { btn.style.transform = ''; }, 160);
    var r = s.rounds[s.idx];
    if (i === r.correctIndex) {
      s.phase = 'reveal'; $('#mathOptions').classList.add('locked'); btn.classList.add('right');
      AudioFX.collect();
      var b = btn.getBoundingClientRect(); UI.confetti.burst(b.left + b.width / 2, b.top + b.height / 2, 18);
      if (s.wrongThis === 0) s.firstTry++;
      praise(UI.praise.hit() ? 'streak' : 'round');
      $('#mathFeedback').textContent = 'Верно! ✅';
      this._t = setTimeout(function () {
        if (s.idx < s.n - 1) { s.idx++; self.renderRound(); } else self.finish();
      }, 1000);
    } else {
      s.errors++; s.wrongThis++; $('#mathErr').textContent = s.errors;
      btn.classList.remove('wrong'); void btn.offsetWidth; btn.classList.add('wrong');
      AudioFX.wrong(); UI.mascot.pose('sad'); UI.praise.breakStreak();
      $('#mathFeedback').textContent = 'Попробуй ещё 🪶';
      KeshaVoice.sayText('Попробуй ещё', { rate: s.cfg.rate });
    }
  },
  finish: function () {
    var s = this.st, metric = { errors: s.errors, rounds: s.n, firstTry: s.firstTry, diff: this.getDifficulty() };
    var stars = Core.starsFor('math', metric);
    if (s.errors === 0) praise('perfect');
    var lines = ['Раундов: ' + s.n, 'Ошибок: ' + s.errors, 'С первого раза: ' + s.firstTry + '/' + s.n, 'Уровень: ' + Core.DIFF_NAME[this.getDifficulty()]];
    award('math', stars, lines, metric);
    var self = this;
    KeshaVoice.say('math.outtro', { fallbackText: Core.OUTRO.math });
    UI.result.show({ emoji: '🐛', title: s.errors === 0 ? 'Гусеница гордится!' : 'Отличный счёт!', stars: stars, lines: lines, replay: function () { self.restart(); } });
  }
};
$('#mathRepeat').addEventListener('click', function () { AudioFX.click(); MathGame.say(); });
$('#mathRestart').addEventListener('click', function () { AudioFX.click(); MathGame.restart(); });
$('#mathMode').addEventListener('change', function (e) {
  Store.dispatch({ type: 'settings/patch', payload: { mathMode: e.target.value } });
  AudioFX.click(); MathGame.restart();
});

