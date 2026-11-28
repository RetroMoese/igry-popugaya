/* js/games/hard.js — механический сплит из app.js, секции: GAME: hard / soft. Контракт: глобалы в window. */
'use strict';
/* ==================== GAME: hard / soft ==================== */
var HardGame = {
  id: 'hard', name: Core.GAMES.hard.name, emoji: '🪨', color: Core.GAMES.hard.color, skill: Core.GAMES.hard.skill, desc: Core.GAMES.hard.desc,
  artBg: 'linear-gradient(160deg,#D9A8C9,#B0568C 55%,#7A2E5E)', st: null, _t: null,
  art: function () { return '<span class="art-hard"><span class="h1">🪨</span><span class="h2">🌿</span></span>'; },
  getDifficulty: function () { return S().settings.difficulty.hard; },
  start: function () { this.restart(); },
  restart: function () {
    clearTimeout(this._t); KeshaVoice.stop();
    var c = cfg('hard'), rounds = shuffle(Core.HARD_POOLS[c.pool]).slice(0, c.n);
    this.st = { cfg: c, rounds: rounds, idx: 0, phase: 'ask', errors: 0, n: rounds.length };
    $('#hardErr').textContent = '0'; UI.praise.breakStreak(); this.renderRound();
  },
  pause: function () { clearTimeout(this._t); KeshaVoice.stop(); $('#hardParrot').classList.remove('speaking'); },
  resume: function () { if (this.st && this.st.phase === 'ask') this.say(); },
  cleanup: function () { clearTimeout(this._t); KeshaVoice.stop(); this.st = null; },
  dots: function () {
    var s = this.st, box = $('#hardDots'); box.innerHTML = '';
    s.rounds.forEach(function (_, i) { var d = document.createElement('i'); if (i < s.idx) d.className = 'done'; else if (i === s.idx) d.className = 'cur'; box.appendChild(d); });
    $('#hardRoundLabel').textContent = Math.min(s.idx + 1, s.n) + '/' + s.n;
  },
  notice: function () {
    var n = $('#hardNotice'), tx = $('#hardNoticeText'), b = $('#hardNoticeBtn'), st = S().settings;
    if (!Adapters.speech()) { n.hidden = false; tx.textContent = 'Озвучка недоступна — читаем слово глазами.'; b.hidden = true; return; }
    if (AudioFX.muted || !st.voice.enabled) { n.hidden = false; tx.textContent = 'Звук или озвучка выключены — игра про слух!'; b.hidden = false; return; }
    n.hidden = true;
  },
  renderRound: function () {
    var s = this.st, self = this;
    s.phase = 'ask';
    $('#hardWord').innerHTML = '<span class="mystery">? ? ?</span>';
    $('#hardBanner').hidden = true; $('#hardBtns').classList.remove('locked');
    $('#hmHard').classList.remove('right', 'wrongPick'); $('#hmSoft').classList.remove('right', 'wrongPick');
    this.notice(); this.dots();
    this._t = setTimeout(function () { self.say(); }, 450);
  },
  say: function () {
    var s = this.st; if (!s || s.phase !== 'ask') return;
    this.notice();
    var item = s.rounds[s.idx];
    if (!Adapters.speech() || AudioFX.muted || !S().settings.voice.enabled) { $('#hardWord').innerHTML = this.markup(item); return; }
    var p = $('#hardParrot'); p.classList.add('speaking');
    KeshaVoice.sayText(item.t, { rate: s.cfg.rate, onEnd: function () { p.classList.remove('speaking'); } });
    setTimeout(function () { p.classList.remove('speaking'); }, 1200);
    if (s.cfg.noise) AudioFX.noise({ d: 1.1, v: .05, f: 900 });
  },
  markup: function (item) {
    var i = item.t.indexOf(item.c);
    return i < 0 ? esc(item.t) : esc(item.t.slice(0, i)) + '<b>' + esc(item.c) + '</b>' + esc(item.t.slice(i + 1));
  },
  answer: function (softPick) {
    var s = this.st; if (!s || s.phase !== 'ask') return;
    s.phase = 'reveal'; clearTimeout(this._t); KeshaVoice.stop(); $('#hardParrot').classList.remove('speaking');
    var item = s.rounds[s.idx], correct = item.soft === softPick;
    var picked = softPick ? $('#hmSoft') : $('#hmHard'), other = softPick ? $('#hmHard') : $('#hmSoft');
    $('#hardBtns').classList.add('locked'); $('#hardWord').innerHTML = this.markup(item);
    if (correct) {
      picked.classList.add('right'); AudioFX.collect();
      var b = picked.getBoundingClientRect(); UI.confetti.burst(b.left + b.width / 2, b.top + b.height / 2, 20);
      praise(UI.praise.hit() ? 'streak' : 'round');
    } else {
      s.errors++; $('#hardErr').textContent = s.errors;
      picked.classList.add('wrongPick'); other.classList.add('right');
      AudioFX.wrong(); UI.mascot.pose('sad'); UI.praise.breakStreak();
    }
    $('#hardCat').textContent = (item.soft ? 'Мягкий согласный' : 'Твёрдый согласный') + (correct ? ' • верно ✅' : ' • запомни 👇');
    $('#hardCat').style.background = item.soft ? 'var(--leaf-deep)' : 'var(--sea)';
    $('#hardExplain').textContent = item.soft
      ? 'Слышишь [' + item.c + "'] — язык поднимается к нёбу, звук мягкий. «" + item.t + '» — как травка 🌿'
      : 'Слышишь [' + item.c + '] — язык у верхних зубов, звук твёрдый. «' + item.t + '» — как камень 🪨';
    $('#hardBanner').hidden = false;
    $('#hardNext').textContent = s.idx < s.n - 1 ? 'Дальше →' : 'Результаты 🏆';
    $('#hardBanner').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  },
  next: function () {
    var s = this.st; if (!s || s.phase !== 'reveal') return;
    AudioFX.click();
    if (s.idx < s.n - 1) { s.idx++; this.renderRound(); return; }
    var metric = { errors: s.errors, rounds: s.n, diff: this.getDifficulty() };
    var stars = Core.starsFor('hard', metric);
    if (s.errors === 0) praise('perfect');
    var lines = ['Ошибки: ' + s.errors + '/' + s.n, 'Режим: ' + Core.DIFF_NAME[this.getDifficulty()]];
    award('hard', stars, lines, metric);
    var self = this;
    KeshaVoice.say('hard.outtro', { fallbackText: Core.OUTRO.hard });
    UI.result.show({ emoji: '🪨', title: s.errors === 0 ? 'Слух как у орла!' : 'Хорошая тренировка!', stars: stars, lines: lines, replay: function () { self.restart(); } });
  }
};
$('#hmHard').addEventListener('click', function () { HardGame.answer(false); });
$('#hmSoft').addEventListener('click', function () { HardGame.answer(true); });
$('#hardRepeat').addEventListener('click', function () { AudioFX.click(); HardGame.say(); });
$('#hardNext').addEventListener('click', function () { HardGame.next(); });
$('#hardRestart').addEventListener('click', function () { AudioFX.click(); HardGame.restart(); });
$('#hardNoticeBtn').addEventListener('click', function () {
  if (AudioFX.muted) AudioFX.toggle();
  if (!S().settings.voice.enabled) Store.dispatch({ type: 'settings/patch', payload: { voice: { enabled: true } } });
  HardGame.notice(); HardGame.say();
});

