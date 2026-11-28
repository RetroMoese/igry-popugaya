/* js/games/odd.js — механический сплит из app.js, секции: GAME: odd one out. Контракт: глобалы в window. */
'use strict';
/* ==================== GAME: odd one out ==================== */
var OddGame = {
  id: 'odd', name: Core.GAMES.odd.name, emoji: '🧩', color: Core.GAMES.odd.color, skill: Core.GAMES.odd.skill, desc: Core.GAMES.odd.desc,
  artBg: 'linear-gradient(160deg,#C4E86B,#7ED321 55%,#4CA818)', st: null,
  art: function () { return '<span class="art-odd"><span>🍎</span><span>🍐</span><span>🍌</span><span>🥕</span></span>'; },
  getDifficulty: function () { return S().settings.difficulty.odd; },
  start: function () { $('#oddSound').value = S().settings.oddSound; this.restart(); },
  restart: function () {
    var c = cfg('odd'), snd = S().settings.oddSound;
    var pool = snd === 'all' ? Core.ODD_DATA : Core.ODD_DATA.filter(function (r) { return r.snd === snd; });
    if (!pool.length) pool = Core.ODD_DATA;
    var n = Math.min(c.rounds, pool.length);
    var rounds = shuffle(pool).slice(0, n).map(function (r) {
      var o = shuffle([0, 1, 2, 3]);
      return Object.assign({}, r, { items: o.map(function (i) { return r.it[i]; }), oddPos: o.indexOf(3) });
    });
    this.st = { cfg: c, rounds: rounds, idx: 0, phase: 'pick', wrong: 0, hint: false, total: 0, firstTry: 0, n: n };
    UI.praise.breakStreak();
    $('#oddSub').textContent = c.words ? 'Нажми на картинку, которая не подходит к трём другим' : 'Слова спрятаны: назови картинки сам, потом выбери лишнюю';
    this.renderRound();
  },
  pause: function () { KeshaVoice.stop(); },
  resume: function () {},
  cleanup: function () { KeshaVoice.stop(); this.st = null; },
  dots: function () {
    var s = this.st, box = $('#oddDots'); box.innerHTML = '';
    s.rounds.forEach(function (_, i) { var d = document.createElement('i'); if (i < s.idx) d.className = 'done'; else if (i === s.idx) d.className = 'cur'; box.appendChild(d); });
    $('#oddRoundLabel').textContent = Math.min(s.idx + 1, s.n) + '/' + s.n;
    $('#oddStars').textContent = s.total;
  },
  renderRound: function () {
    var self = this, s = this.st, r = s.rounds[s.idx];
    s.phase = 'pick'; s.wrong = 0; s.hint = false;
    var grid = $('#oddGrid'); grid.classList.remove('revealed'); grid.innerHTML = '';
    var colors = ['#FF7A1A', '#29B6E8', '#7ED321', '#E84393'];
    r.items.forEach(function (item, i) {
      var d = document.createElement('div');
      d.className = 'ocard'; d.setAttribute('role', 'button'); d.tabIndex = 0;
      d.style.setProperty('--cc', colors[i]);
      d.innerHTML = '<span class="key">' + (i + 1) + '</span><span class="em">' + item[0] + '</span>' +
        '<span class="wd' + (s.cfg.words ? '' : ' hidden') + '">' + (s.cfg.words ? esc(item[1]) : 'назови сам') + '</span>' +
        '<button class="say" aria-label="Послушать слово">🔊</button>';
      d.querySelector('.say').addEventListener('click', function (e) { e.stopPropagation(); KeshaVoice.sayText(item[1], {}); });
      d.addEventListener('click', function () { self.pick(i, d); });
      d.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); self.pick(i, d); } });
      grid.appendChild(d);
    });
    $('#oddBanner').hidden = true; $('#oddHintText').textContent = ''; $('#oddHintBtn').disabled = false;
    this.dots();
  },
  pick: function (i, el) {
    var s = this.st; if (!s || s.phase !== 'pick') return;
    var r = s.rounds[s.idx];
    if (i === r.oddPos) {
      s.phase = 'reveal';
      var stars = s.hint ? (s.cfg.freeHint ? 2 : 1) : Math.max(1, 3 - s.wrong);
      s.total += stars;
      var first = s.wrong === 0 && !s.hint;
      if (first) s.firstTry++;
      $('#oddGrid').classList.add('revealed'); el.classList.add('hit'); AudioFX.collect();
      var b = el.getBoundingClientRect(); UI.confetti.burst(b.left + b.width / 2, b.top + b.height / 2, 22);
      praise(first && UI.praise.hit() ? 'streak' : 'round');
      $('#oddCat').textContent = r.cat + ' • звук [' + r.snd + ']';
      $('#oddWhy').textContent = r.why; $('#oddSay').textContent = r.say;
      $('#oddBanner').hidden = false; $('#oddHintBtn').disabled = true;
      $('#oddNext').textContent = s.idx < s.n - 1 ? 'Дальше →' : 'Результаты 🏆';
      this.dots(); $('#oddBanner').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } else {
      s.wrong++; AudioFX.wrong(); UI.mascot.pose('sad'); UI.praise.breakStreak();
      el.classList.remove('wrong'); void el.offsetWidth; el.classList.add('wrong');
      $('#oddHintText').textContent = s.wrong >= 2 ? 'Возьми подсказку 💡' : 'Не то! Попробуй ещё 🪶';
    }
  },
  next: function () {
    var s = this.st; if (!s || s.phase !== 'reveal') return;
    AudioFX.click();
    if (s.idx < s.n - 1) { s.idx++; this.renderRound(); return; }
    var max = s.n * 3, metric = { total: s.total, max: max, firstTry: s.firstTry, rounds: s.n };
    var stars = Core.starsFor('odd', metric);
    if (s.firstTry === s.n) praise('perfect');
    var lines = ['Звёзды: ' + s.total + '/' + max, 'С первого раза: ' + s.firstTry + '/' + s.n, 'Режим: ' + Core.DIFF_NAME[this.getDifficulty()]];
    award('odd', stars, lines, metric);
    var self = this;
    KeshaVoice.say('odd.outtro', { fallbackText: Core.OUTRO.odd });
    UI.result.show({ emoji: '🧠', title: 'Отличная работа!', stars: stars, lines: lines, replay: function () { self.restart(); } });
  }
};
$('#oddNext').addEventListener('click', function () { OddGame.next(); });
$('#oddRestart').addEventListener('click', function () { AudioFX.click(); OddGame.restart(); });
$('#oddHintBtn').addEventListener('click', function () {
  var s = OddGame.st; if (!s || s.phase !== 'pick' || s.hint) return;
  s.hint = true; AudioFX.click(); $('#oddHintText').textContent = '💡 ' + s.rounds[s.idx].hint; $('#oddHintBtn').disabled = true;
});
$('#oddSayBtn').addEventListener('click', function () { var s = OddGame.st; if (s) KeshaVoice.sayText(s.rounds[s.idx].say, {}); });
$('#oddSound').addEventListener('change', function (e) {
  Store.dispatch({ type: 'settings/patch', payload: { oddSound: e.target.value } });
  AudioFX.click(); OddGame.restart();
});

