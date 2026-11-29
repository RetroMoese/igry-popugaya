/* js/ui/screens.js — механический сплит из app.js, секции: UI: result/pause/tutorial/onboarding + cabinet PIN + phone/QR + Breath pacer + Screens. Контракт: глобалы в window. */
'use strict';
/* ==================== UI: result overlay ==================== */
UI.result = {
  timers: [], replayFn: null,
  show: function (o) {
    this.hide(true); this.replayFn = o.replay;
    $('#resEmoji').textContent = o.emoji; $('#resTitle').textContent = o.title;
    var slots = $$('#resStars span'); slots.forEach(function (s) { s.classList.remove('lit'); });
    var box = $('#resLines'); box.innerHTML = '';
    o.lines.forEach(function (l) { var d = document.createElement('div'); d.textContent = l; box.appendChild(d); });
    if (S().session) { var d2 = document.createElement('div'); d2.className = 'log'; d2.textContent = '✅ Записано в занятие: ' + (childById(S().session.pid) || {}).name; box.appendChild(d2); }
    $('#result').hidden = false;
    praise('gameWin');
    if (o.stars >= 2) UI.confetti.rain();
    for (var i = 0; i < o.stars; i++) {
      (function (k) {
        UI.result.timers.push(setTimeout(function () {
          slots[k].classList.add('lit');
          AudioFX.note(880 + k * 220, { d: .3, v: .3, type: 'triangle' });
          UI.confetti.burst(innerWidth / 2 + (k - 1) * 60, innerHeight * .42, 16);
        }, 420 + k * 380));
      })(i);
    }
  },
  hide: function (silent) { this.timers.forEach(clearTimeout); this.timers = []; $('#result').hidden = true; if (!silent) AudioFX.click(); },
  isOpen: function () { return !$('#result').hidden; }
};
$('#resReplay').addEventListener('click', function () { var f = UI.result.replayFn; UI.result.hide(); if (f) f(); });
$('#resHub').addEventListener('click', function () { UI.result.hide(); Screens.go('hub'); });
$('#resCab').addEventListener('click', function () { UI.result.hide(); if (typeof Cabinet !== 'undefined') Cabinet.open(); else Screens.go('cabinet'); });

/* ==================== UI: pause overlay ==================== */
UI.pause = {
  open: function () {
    var g = GameRegistry[Screens.cur];
    if (!g || Screens.paused || UI.result.isOpen()) return;
    Screens.paused = true; $('#pause').hidden = false; UI.releaseWind();
    if (g.pause) g.pause();
    AudioFX.click();
    KeshaVoice.say('nav.pause', { fallbackText: 'Пауза. Отдохни немного.' });
  },
  close: function () {
    if (!Screens.paused) return;
    Screens.paused = false; $('#pause').hidden = true;
    var g = GameRegistry[Screens.cur]; if (g && g.resume) g.resume();
    AudioFX.click();
    KeshaVoice.say('nav.resume', { fallbackText: 'Продолжаем!' });
  },
  isOpen: function () { return !$('#pause').hidden; }
};
$('#pauseResume').addEventListener('click', function () { UI.pause.close(); });
$('#pauseRestart').addEventListener('click', function () { var g = GameRegistry[Screens.cur]; UI.pause.close(); if (g) g.restart(); });
$('#pauseExit').addEventListener('click', function () { UI.pause.close(); Screens.go('hub'); });
$$('.pauseBtn').forEach(function (b) { b.addEventListener('click', function () { UI.pause.open(); }); });

/* ==================== UI: game tutorial overlay ==================== */
UI.tutorial = {
  gameId: null, shownThisRun: {}, onDone: null,
  needed: function (gameId) {
    var mode = S().settings.tutorial, p = currentChild();
    if (mode === 'never') return false;
    if (mode === 'always') return true;
    if (p && (p.tutorialCounts[gameId] || 0) < 2) return true;
    return !this.shownThisRun[gameId];
  },
  open: function (gameId, onDone) {
    var g = GameRegistry[gameId];
    this.gameId = gameId; this.onDone = onDone; this.shownThisRun[gameId] = true;
    $('#tutTitle').textContent = g.emoji + ' ' + g.name;
    $('#tutText').textContent = Core.INTRO[gameId];
    $('#tutorial').hidden = false;
    var p = currentChild();
    if (p) Store.dispatch({ type: 'child/opened', payload: { pid: p.id, game: gameId } });
    this.speak();
    Achievements.check({});
  },
  speak: function () {
    var self = this, id = this.gameId;
    if (!id) return;
    KeshaVoice.say(id + '.intro', { fallbackText: Core.INTRO[id], onEnd: function () { self.markListened(); } });
  },
  markListened: function () {
    var p = currentChild(); if (!p || !this.gameId) return;
    Store.dispatch({ type: 'child/listened', payload: { pid: p.id, game: this.gameId } });
    Achievements.check({});
  },
  finish: function (readText) {
    if ($('#tutorial').hidden) return;
    if (readText) this.markListened();
    KeshaVoice.stop();
    $('#tutorial').hidden = true;
    var f = this.onDone; this.onDone = null; this.gameId = null;
    if (f) f();
  },
  isOpen: function () { return !$('#tutorial').hidden; }
};
$('#tutPlay').addEventListener('click', function () { UI.tutorial.finish(!KeshaVoice.isPlaying()); });
$('#tutSkip').addEventListener('click', function () { UI.tutorial.finish(false); });
$('#tutRepeat').addEventListener('click', function () { AudioFX.click(); UI.tutorial.speak(); });
$$('.introBtn').forEach(function (b) {
  b.addEventListener('click', function () {
    var id = b.dataset.game; AudioFX.click();
    UI.tutorial.open(id, function () { var g = GameRegistry[id]; if (g && g.resume) g.resume(); });
  });
});

/* ==================== UI: onboarding ==================== */
UI.onboard = {
  step: 0, name: '', avatar: '🦜', age: 5, sounds: [],
  open: function () {
    this.step = 0; this.name = ''; this.avatar = '🦜'; this.age = 5; this.sounds = [];
    $('#onboard').hidden = false; this.render();
    KeshaVoice.say('onboarding.step1', { fallbackText: 'Привет! Я Кеша. Как зовут ребёнка?' });
  },
  close: function () { $('#onboard').hidden = true; },
  isOpen: function () { return !$('#onboard').hidden; },
  create: function (name, avatar, age, sounds) {
    var p = Core.normalizeProfile({
      id: uid(), name: name, avatar: avatar, birthDate: isoDay(Adapters.now() - age * YEAR_MS),
      targetSounds: sounds || [], color: '#FF7A1A', createdAt: new Date().toISOString()
    }, Adapters.now());
    Store.dispatch({ type: 'child/add', payload: p });
    this.close(); UI.refreshHeader(); UI.renderGrid();
    if (typeof Cabinet !== 'undefined' && Cabinet.renderAll) Cabinet.renderAll();
    UI.confetti.rain(50);
    praise('perfect', { text: 'Добро пожаловать, ' + name + '!' });
    KeshaVoice.say('onboarding.done', { fallbackText: 'Готово! Давай играть.' });
  },
  render: function () {
    var self = this;
    $$('#obDots i').forEach(function (d, i) { d.classList.toggle('on', i <= self.step); });
    var b = $('#obBody');
    if (this.step === 0) {
      b.innerHTML = '<div style="font-size:52px">🦜</div><h2>Привет! Я Кеша</h2><p>Как зовут ребёнка, который будет играть?</p>' +
        '<div class="field"><input class="inp" id="obName" type="text" maxlength="20" placeholder="Имя ребёнка" value="' + esc(this.name) + '" style="text-align:center;font-size:18px"></div>' +
        '<p class="err" id="obErr"></p><div class="dActions" style="justify-content:center"><button class="btnP green" id="obNext">Дальше →</button><button class="btnG" id="obSkip">Пропустить</button></div>';
      setTimeout(function () { $('#obName').focus(); }, 120);
      $('#obName').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('#obNext').click(); });
      $('#obSkip').addEventListener('click', function () { self.create('Ребёнок 1', '🦜', 5, []); });
      $('#obNext').addEventListener('click', function () {
        var v = $('#obName').value.trim();
        if (v.length < 2) { $('#obErr').textContent = 'Введите имя (минимум 2 буквы)'; return; }
        self.name = v; self.step = 1; AudioFX.click(); self.render();
        KeshaVoice.say('onboarding.step2', { fallbackText: 'Выбери друга и возраст.' });
      });
    } else if (this.step === 1) {
      b.innerHTML = '<h2>Выбери друга для ' + esc(this.name) + '</h2><p>Аватар можно поменять позже в кабинете.</p>' +
        '<div class="pickRow" id="obAva">' + Core.AVATARS.map(function (a) { return '<button class="pick' + (a === self.avatar ? ' on' : '') + '" data-a="' + a + '">' + a + '</button>'; }).join('') + '</div>' +
        '<div class="dActions" style="justify-content:center;margin-top:16px"><button class="btnP green" id="obNext2">Дальше →</button></div>';
      $('#obAva').addEventListener('click', function (e) {
        var t = e.target.closest('[data-a]'); if (!t) return;
        self.avatar = t.dataset.a; $$('#obAva .pick').forEach(function (x) { x.classList.toggle('on', x === t); }); AudioFX.click();
      });
      $('#obNext2').addEventListener('click', function () { self.step = 2; AudioFX.click(); self.render(); });
    } else {
      b.innerHTML = '<h2>Возраст и звуки</h2><p>Возраст: <b id="obAgeVal">' + this.age + '</b> ' + plural(this.age, ['год', 'года', 'лет']) + '</p>' +
        '<div class="field"><input type="range" id="obAge" min="3" max="12" step="1" value="' + this.age + '" style="width:100%"></div>' +
        '<p>Целевые звуки (можно пропустить):</p><div class="pickRow" id="obSnd">' + Core.SOUNDS.map(function (s) { return '<button class="pickS' + (self.sounds.indexOf(s) >= 0 ? ' on' : '') + '" data-s="' + s + '">[' + s + ']</button>'; }).join('') + '</div>' +
        '<div class="dActions" style="justify-content:center;margin-top:16px"><button class="btnP" id="obGo">🎮 Начать играть</button></div>';
      $('#obAge').addEventListener('input', function (e) { self.age = +e.target.value; $('#obAgeVal').textContent = self.age; });
      $('#obSnd').addEventListener('click', function (e) {
        var t = e.target.closest('[data-s]'); if (!t) return;
        var s = t.dataset.s;
        self.sounds = self.sounds.indexOf(s) >= 0 ? self.sounds.filter(function (x) { return x !== s; }) : self.sounds.concat([s]);
        t.classList.toggle('on'); AudioFX.click();
      });
      $('#obGo').addEventListener('click', function () { self.create(self.name, self.avatar, self.age, self.sounds); });
    }
  }
};

/* ==================== UI: cabinet PIN ==================== */
UI.pin = {
  hash: function (pin) {
    var sub = Adapters.subtle();
    if (sub) return sub.digest('SHA-256', new TextEncoder().encode('kesha:' + pin)).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf), function (b) { return b.toString(16).padStart(2, '0'); }).join('');
    });
    var h = 2166136261, s = 'kesha:' + pin;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return Promise.resolve('fnv' + (h >>> 0).toString(16));
  },
  open: function () { $('#pin').hidden = false; $('#pinErr').textContent = ''; $('#pinInput').value = ''; setTimeout(function () { $('#pinInput').focus(); }, 120); },
  close: function () { $('#pin').hidden = true; },
  isOpen: function () { return !$('#pin').hidden; },
  try: function () {
    var v = $('#pinInput').value.trim();
    if (!/^\d{4}$/.test(v)) { $('#pinErr').textContent = 'Нужно 4 цифры'; return; }
    UI.pin.hash(v).then(function (h) {
      if (h === S().settings.access.pinHash) {
        if (typeof Cabinet !== 'undefined') { Cabinet.unlocked = true; Cabinet.idle = 0; }
        UI.pin.close(); AudioFX.success(); Screens.go('cabinet');
      } else { $('#pinErr').textContent = 'Неверный PIN'; AudioFX.wrong(); $('#pinInput').value = ''; $('#pinInput').focus(); }
    });
  }
};
$('#pinGo').addEventListener('click', function () { UI.pin.try(); });
$('#pinCancel').addEventListener('click', function () { UI.pin.close(); Screens.go('hub'); });
$('#pinInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') UI.pin.try(); });

/* ==================== UI: phone panel + local QR ==================== */
UI.phone = {
  qrDone: false,
  env: function () {
    var p = location.protocol, h = location.hostname;
    if (p === 'file:') return 'file';
    if (p === 'https:') return 'secure';
    if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(h)) return 'local';
    return 'insecure';
  },
  url: function () { return location.href.split('#')[0]; },
  drawQR: function () {
    var cv = $('#phQr'), note = $('#phQrNote');
    if (this.env() === 'file') { cv.hidden = true; note.textContent = 'QR появится после публикации по https-ссылке.'; return; }
    if (this.qrDone) return;
    var q = Core.QR.encode(this.url());
    if (!q) { cv.hidden = true; note.textContent = 'Ссылка слишком длинная для компактного QR — скопируй её кнопкой.'; return; }
    var quiet = 4, total = q.size + quiet * 2, css = cv.clientWidth || 210, dpr = Math.min(devicePixelRatio || 1, 3);
    var scale = Math.max(2, Math.floor(css * dpr / total));
    cv.width = cv.height = total * scale;
    var x = cv.getContext('2d');
    x.fillStyle = '#FFF6E3'; x.fillRect(0, 0, cv.width, cv.height); x.fillStyle = '#071E18';
    for (var r = 0; r < q.size; r++) for (var c = 0; c < q.size; c++) if (q.M[r][c]) x.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
    cv.hidden = false; this.qrDone = true;
    note.textContent = 'Кеша построил QR прямо в браузере 🦜 Наводи камеру — и игра откроется.';
  },
  render: function () {
    if ($('#phone').hidden) return;
    var env = this.env(), st = $('#phStatus');
    var map = {
      secure: ['ok', '✅', 'Ссылка работает на телефоне', 'Адрес защищённый (https) — микрофон разрешён.'],
      local: ['info', '🧪', 'Локальный адрес компьютера', 'Мама не откроет его со своего телефона. Опубликуй папку или открой по IP в своей Wi-Fi сети.'],
      insecure: ['warn', '⚠️', 'http:// — телефон не даст микрофон', 'Игры работают кнопкой «Ветер», но для дуновения нужен https.'],
      file: ['bad', '📁', 'Файл открыт с диска', 'Так всё работает локально. Чтобы отправить маме — опубликуй папку.']
    }[env];
    st.className = 'phStatus ' + map[0];
    st.innerHTML = '<b>' + map[1] + '</b><div><strong>' + map[2] + '</strong><br>' + map[3] + '</div>';
    $('#phUrl').value = env === 'file' ? '(локальный файл)' : this.url();
    $('#phPublish').hidden = env === 'secure';
    this.drawQR();
  },
  open: function () {
    AudioFX.click(); $('#phone').hidden = false; this.render();
    var g = GameRegistry[Screens.cur]; if (g && g.pause) g.pause();
  },
  close: function () {
    if ($('#phone').hidden) return;
    $('#phone').hidden = true; AudioFX.click();
    var g = GameRegistry[Screens.cur]; if (g && g.resume && !Screens.paused) g.resume();
  },
  isOpen: function () { return !$('#phone').hidden; }
};
$('#btnPhone').addEventListener('click', function () { UI.phone.open(); });
$('#heroPhone').addEventListener('click', function () { UI.phone.open(); });
$('#cabPhone').addEventListener('click', function () { UI.phone.open(); });
$('#phClose').addEventListener('click', function () { UI.phone.close(); });
$('#phone').addEventListener('click', function (e) { if (e.target.id === 'phone') UI.phone.close(); });
$('#phCopy').addEventListener('click', function () {
  var txt = $('#phUrl').value;
  var done = function () { AudioFX.chime(); UI.toast('Ссылка скопирована 📋'); };
  var fallback = function () {
    var i = $('#phUrl'); i.removeAttribute('readonly'); i.select(); i.setSelectionRange(0, 999);
    try { document.execCommand('copy'); } catch (e) {}
    i.setAttribute('readonly', ''); done();
  };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, fallback);
  else fallback();
});
$('#phShare').addEventListener('click', function () {
  if (navigator.share && UI.phone.env() !== 'file') {
    navigator.share({ title: 'Игры Попугая', text: 'Логопедические игры — открой на телефоне 🦜', url: UI.phone.url() })
      .then(function () { UI.toast('Отправлено 📤'); })
      .catch(function (e) { if (e && e.name !== 'AbortError') $('#phCopy').click(); });
  } else $('#phCopy').click();
});

/* ==================== Breath pacer + fallback wind ==================== */
var Breath = {
  on: S().settings.pacer, t: 0, exhales: 0, blowing: 0, rest: 0,
  toggle: function () {
    this.on = !this.on;
    Store.dispatch({ type: 'settings/patch', payload: { pacer: this.on } });
    $$('.pacerBtn').forEach(function (b) { b.classList.toggle('on', Breath.on); });
    $('#shipPacer').hidden = !this.on; $('#balPacer').hidden = !this.on;
    UI.toast(this.on ? 'Подсказка дыхания включена 🫁' : 'Подсказка дыхания выключена');
  },
  reset: function () { this.exhales = 0; this.blowing = 0; this.rest = 0; this.hideRest(); },
  hideRest: function () { $$('.restBanner').forEach(function (e) { e.remove(); }); },
  update: function (dt, wind, active) {
    if (!active) return;
    this.t += dt;
    if (this.rest > 0) {
      this.rest -= dt;
      var b = $('.restBanner');
      if (b) b.querySelector('b').textContent = Math.ceil(Math.max(0, this.rest)) + ' с';
      if (this.rest <= 0) { this.hideRest(); this.exhales = 0; UI.toast('Отдохнули — продолжаем! 🪶'); }
      return;
    }
    if (wind > .32) this.blowing += dt;
    else if (this.blowing > .55) {
      this.blowing = 0; this.exhales++;
      if (this.exhales >= 6) {
        this.rest = 10;
        var stage = Screens.cur === 'ship' ? $('#shipStage') : $('#balStage');
        var d = document.createElement('div'); d.className = 'restBanner'; d.innerHTML = '🌿 Отдохни, подыши носом<b>10 с</b>';
        stage.appendChild(d); AudioFX.chime();
      }
    } else this.blowing = 0;
    if (this.on) {
      var cyc = this.t % 8.5, ph = cyc < 2.5 ? 'in' : cyc < 7 ? 'out' : 'rest';
      var k = ph === 'in' ? cyc / 2.5 : ph === 'out' ? 1 - (cyc - 2.5) / 4.5 * .75 : .25;
      $$('.pacer').forEach(function (p) {
        p.classList.toggle('in', ph === 'in'); p.classList.toggle('rest', ph === 'rest');
        p.querySelector('.core').style.transform = 'scale(' + (.55 + k * 1.05) + ')';
        p.querySelector('span').textContent = ph === 'in' ? 'Вдох носом 👃' : ph === 'out' ? 'Дуй-й-й 🌬️' : 'Пауза 🌿';
      });
    }
  }
};
var Input = { held: false, wind: 0, update: function (dt) { this.wind += ((this.held ? 1 : 0) - this.wind) * (1 - Math.exp(-dt * 8)); } };
UI.releaseWind = function () { Input.held = false; $$('.windBtn').forEach(function (b) { b.classList.remove('blowing'); }); };
$$('.windBtn').forEach(function (b) {
  b.addEventListener('pointerdown', function (e) { e.preventDefault(); Input.held = true; b.classList.add('blowing'); try { b.setPointerCapture(e.pointerId); } catch (err) {} });
  b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
});
window.addEventListener('pointerup', UI.releaseWind);
window.addEventListener('pointercancel', UI.releaseWind);
window.addEventListener('blur', UI.releaseWind);
document.addEventListener('visibilitychange', function () {
  UI.releaseWind();
  if (AudioFX.ctx) { if (document.hidden) AudioFX.ctx.suspend(); else AudioFX.ctx.resume(); }
});

/* ==================== Screens ==================== */
var Screens = {
  cur: null, paused: false, _t: null, _prev: null,
  titles: { cabinet: 'Кабинет специалиста', profile: 'Профиль ребёнка' },
  /* тема биома на body: игра наследует свой остров, не-игровые экраны сбрасывают */
  syncGameTheme: function (id) {
    var b = document.body;
    ['breath', 'sounds', 'rhythm', 'logic', 'creativity'].forEach(function (z) { b.classList.remove('theme-' + z); });
    var old = document.getElementById('gameParticles');
    if (old) old.remove();
    if (id && Core.GAMES[id] && Core.GAMES[id].zone) {
      var z = Core.GAMES[id].zone;
      b.classList.add('theme-' + z);
      /* немного частиц и в игре (css/zones.css) */
      var bgLayer = document.getElementById('bg');
      if (bgLayer && typeof UI.spawnZoneParticles !== 'undefined') {
        var pl = document.createElement('div');
        pl.className = 'bg-animation-layer game-particles';
        pl.id = 'gameParticles';
        pl.setAttribute('aria-hidden', 'true');
        bgLayer.appendChild(pl);
        UI.spawnZoneParticles(z, pl, true);
      }
    }
  },
  flush: function () {
    if (this._t) { clearTimeout(this._t); this._t = null; }
    if (this._prev) { this._prev.hidden = true; this._prev.classList.remove('leaving'); this._prev = null; }
  },
  go: function (id) {
    if (this.cur === id) return;
    this.flush();
    var prevId = this.cur, prevEl = prevId ? $('#screen-' + prevId) : null;
    var prevGame = GameRegistry[prevId];
    if (prevGame && prevGame.cleanup) prevGame.cleanup();
    KeshaVoice.stop();
    this.paused = false; $('#pause').hidden = true;
    UI.drawer.close(); UI.phone.close(); UI.tutorial.finish(false);
    Breath.hideRest(); UI.praise.hide();
    UI.result.hide(); /* оверлей результата не должен перекрывать следующий экран */
    this.cur = id;
    var hub = id === 'hub';
    $('#btnBack').hidden = hub;
    $('#hubNav').style.display = hub ? '' : 'none';
    $('#logoBtn').style.display = hub ? '' : 'none';
    $('#hdrTitle').hidden = hub;
    $('#hdrTitle').textContent = this.titles[id] || (GameRegistry[id] ? GameRegistry[id].name : '');
    $('#kidFab').style.display = id === 'cabinet' ? '' : 'none';
    var self = this;
    function showNew() {
      $$('.screen').forEach(function (s) { s.hidden = true; s.classList.remove('leaving'); });
      $('#screen-' + id).hidden = false;
      window.scrollTo(0, 0);
      self.syncGameTheme(id); /* биом острова тянется в игру (css/zones.css) */
      if (id === 'cabinet' && typeof Cabinet !== 'undefined') Cabinet.renderAll();
      if (id === 'profile' && typeof UI.profile !== 'undefined') UI.profile.render();
      if (id === 'hub') { UI.refreshHeader(); UI.renderGrid(); }
      var g = GameRegistry[id]; if (g && g.resize) g.resize();
      self._prev = null; self._t = null;
      UI.measureDock();
    }
    if (prevEl && !reducedMotion()) { prevEl.classList.add('leaving'); this._prev = prevEl; this._t = setTimeout(showNew, 140); }
    else showNew();
  },
  openGame: function (id) {
    var g = GameRegistry[id]; if (!g) return;
    var self = this;
    var begin = function () {
      self.go(id);
      setTimeout(function () { g.start(); UI.measureDock(); }, self._t ? 160 : 0);
    };
    if (UI.tutorial.needed(id)) UI.tutorial.open(id, begin);
    else {
      var p = currentChild();
      if (p) Store.dispatch({ type: 'child/opened', payload: { pid: p.id, game: id } });
      Achievements.check({});
      begin();
    }
  }
};

