/* js/ui/hub.js — механический сплит из app.js, секции: UI: drawer/download/autocal + header/shelf/hub + session helpers. Контракт: глобалы в window. */
'use strict';
/* ==================== UI: drawer, download, mic autocalibration ==================== */
UI.drawer = {
  open: function (title, html, onMount, opts) {
    var panel = $('#dPanel');
    panel.innerHTML = '<button class="xBtn" id="dClose" aria-label="Закрыть">✕</button><h2>' + esc(title) + '</h2>' + html;
    panel.classList.toggle('wide', !!(opts && opts.wide));
    $('#drawer').hidden = false; panel.scrollTop = 0;
    $('#dClose').addEventListener('click', function () { UI.drawer.close(); });
    if (onMount) onMount();
    var g = GameRegistry[Screens.cur]; if (g && g.pause) g.pause();
  },
  close: function () {
    if ($('#drawer').hidden) return;
    $('#drawer').hidden = true; $('#dPanel').innerHTML = '';
    $('#dPanel').classList.remove('wide');
    var g = GameRegistry[Screens.cur]; if (g && g.resume && !Screens.paused) g.resume();
  },
  isOpen: function () { return !$('#drawer').hidden; }
};
$('#dScrim').addEventListener('click', function () { UI.drawer.close(); });

UI.download = function (name, text, mime) {
  var b = new Blob([text], { type: mime }), u = URL.createObjectURL(b), a = document.createElement('a');
  a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(u); }, 1500);
};

UI.autoCalDone = false;
UI.autoCalibrate = function () {
  if (S().settings.mic.autoCalibrate && !UI.autoCalDone && Mic.enabled) {
    UI.autoCalDone = true;
    setTimeout(function () { Mic.calibrate(); }, 400);
  }
};

UI.measureDock = function () {
  var el = Screens.cur === 'ship' ? $('#screen-ship .dock') : Screens.cur === 'balloon' ? $('#screen-balloon .dock') : null;
  document.body.style.setProperty('--dockH', (el ? el.offsetHeight : 0) + 'px');
};

/* ==================== UI: header, shelf, hub grid ==================== */
UI.refreshHeader = function () {
  var s = S(), p = currentChild();
  $('#childAva').textContent = p ? p.avatar : '🦜';
  $('#childName').textContent = p ? p.name : '—';
  $('#gamesFor').textContent = 'Играем за: ' + (p ? p.name : '—');
  $('#bankVal').textContent = (p ? Core.bankTotal(p) : 0) + '/' + (Core.GAME_KEYS.length * 3);
  var sess = s.session;
  $('#sessChip').hidden = !sess;
  if (sess) { $('#sessTime').textContent = UI.sessionFmt(UI.sessionElapsed()); $('#sessChip').classList.toggle('paused', !!sess.pausedAt); }
  $('#appFooter').textContent = '«' + s.settings.specialist.cabinetName + '» • специалист: ' + s.settings.specialist.name + ' • Игры Попугая v' + APP.version;
  UI.renderShelf();
  $$('.best').forEach(function (el) {
    var n = p ? (p.best[el.dataset.best] || 0) : 0;
    el.innerHTML = [0, 1, 2].map(function (i) { return '<span class="' + (i < n ? 'lit' : '') + '">' + (i < n ? '★' : '☆') + '</span>'; }).join('');
  });
  if (typeof Streak !== 'undefined') Streak.render(); /* чип серии + цель дня */
};

UI.renderShelf = function () {
  var p = currentChild(), row = $('#shelfRow');
  if (!row) return; /* полка переехала в профиль ребёнка (линзы 🧒/👩) */
  row.innerHTML = '';
  if (!p) { var sc = $('#shelfCount'); if (sc) sc.textContent = '0 из ' + Achievements.catalog.length; return; }
  Achievements.catalog.forEach(function (a) {
    var on = p.achievements.indexOf(a.id) >= 0, fav = p.favoriteReward === a.id;
    var d = document.createElement('div');
    d.className = 'sticker' + (on ? ' on' : '') + (fav ? ' fav' : '');
    d.dataset.st = a.id; d.title = a.name + ' — ' + a.description;
    d.innerHTML = '<div class="disc">' + a.emoji + '</div>' + (on ? '' : '<span class="lock">🔒</span>') + '<small>' + esc(a.name) + '</small>';
    row.appendChild(d);
  });
  var sc2 = $('#shelfCount');
  if (sc2) sc2.textContent = p.achievements.length + ' из ' + Achievements.catalog.length + ' • ' + p.name;
};

/* Карта «Островов навыков»: зоны-острова; клик — переход на экран зоны с карточками игр.
   Игры группируются по Core.GAMES[g.id].zone; координаты островов — Core.ZONES. */
UI.renderMap = function () {
  var host = $('#mapNodes');
  if (!host) return;
  host.innerHTML = '';
  UI.renderSpecNote();
  Object.keys(Core.ZONES).forEach(function (zid, zi) {
    var z = Core.ZONES[zid];
    var games = GameRegistry.list().filter(function (g) { return g.id && Core.GAMES[g.id] && Core.GAMES[g.id].zone === zid; });
    if (!games.length) return;
    var cell = document.createElement('div');
    cell.className = 'zone-cell';
    cell.style.setProperty('--zx', z.x + '%');
    cell.style.setProperty('--zy', z.y + '%');
    cell.style.setProperty('--zc', z.color);
    cell.style.animationDelay = (zi * .08) + 's';
    cell.innerHTML =
      '<button class="zone-node" data-zone="' + zid + '" aria-label="Остров «' + esc(z.name) + '»: ' + games.length + ' ' + plural(games.length, ['игра', 'игры', 'игр']) + '">' +
        '<span class="znEmoji">' + z.emoji + '</span>' +
      '</button>' +
      '<span class="znName">' + esc(z.name) + '</span>';
    node_wire(cell, zid);
    host.appendChild(cell);
  });
  function node_wire(cell, zid) {
    cell.querySelector('.zone-node').addEventListener('click', function () {
      AudioFX.click();
      UI.openZone(zid);
    });
  }
};

/* Экран острова: большие карточки игр зоны (как в старой сетке) */
UI.openZone = function (zid) {
  var z = Core.ZONES[zid];
  if (!z) return;
  var games = GameRegistry.list().filter(function (g) { return g.id && Core.GAMES[g.id] && Core.GAMES[g.id].zone === zid; });
  var p = currentChild();
  var host = $('#zoneGrid');
  host.innerHTML = '';
  games.forEach(function (g, i) {
    var card = document.createElement('div');
    card.className = 'gcard'; card.setAttribute('role', 'button'); card.tabIndex = 0; card.dataset.game = g.id;
    card.style.setProperty('--ac', g.color);
    card.style.setProperty('--artbg', g.artBg);
    card.style.animationDelay = (0.06 * (i + 1)) + 's';
    var best = p ? (p.best[g.id] || 0) : 0;
    card.innerHTML = '<span class="playTag">▶ играть</span>' +
      '<button class="infoBtn" data-info="' + g.id + '" aria-label="Методика: ' + esc(g.name) + '">i</button>' +
      '<span class="gart">' + g.art() + '</span>' +
      '<span class="gbody"><h3>' + esc(g.name) + '</h3><p>' + esc(g.desc) + '</p>' +
      '<span class="gmeta"><span class="skill">' + esc(g.skill) + '</span>' +
      '<span class="best" data-best="' + g.id + '">' + [0, 1, 2].map(function (k) { return '<span class="' + (k < best ? 'lit' : '') + '">' + (k < best ? '★' : '☆') + '</span>'; }).join('') + '</span></span></span>';
    var play = function (e) { if (e.target.closest('.infoBtn')) return; AudioFX.click(); Screens.openGame(g.id); };
    card.addEventListener('click', play);
    card.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); play(e); } });
    card.querySelector('.infoBtn').addEventListener('click', function (e) {
      e.stopPropagation(); AudioFX.click();
      if (S().settings.access.pinHash && !(typeof Cabinet !== 'undefined' && Cabinet.unlocked)) { UI.pin.open(); return; }
      Screens.go('cabinet');
      setTimeout(function () { var el = $('#method-' + g.id); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 240);
    });
    host.appendChild(card);
  });
  var cover = $('#zoneCover');
  cover.style.setProperty('--zc', z.color);
  $('#zoneCoverTitle').innerHTML = z.emoji + ' Остров «' + esc(z.name) + '»';
  Screens.titles.zone = z.emoji + ' Остров «' + z.name + '»';
  /* биом острова: уникальный фон + стеклянные карточки + живые частицы (css/zones.css) */
  $('#screen-zone').className = 'screen theme-' + zid;
  UI.spawnZoneParticles(zid);
  Screens.go('zone');
};

/* частицы биома: 10–15 штук на острове, 6–7 в игре (меньше на touch) */
UI.spawnZoneParticles = function (zid, host, few) {
  var layer = host || document.querySelector('#screen-zone .bg-animation-layer');
  if (!layer) return;
  if (!few) layer.innerHTML = '';
  var coarse = matchMedia('(pointer: coarse)').matches;
  var N = few ? (coarse ? 4 : 7) : (coarse ? 8 : 13);
  var rnd = function (a, b) { return a + Adapters.random() * (b - a); };
  var span = function (cls, text) {
    var s = document.createElement('span');
    s.className = cls;
    if (text) s.textContent = text;
    s.style.left = rnd(2, 96) + '%';
    s.style.setProperty('--fs', Math.round(rnd(15, 27)) + 'px');
    s.style.setProperty('--dur', rnd(7, 14).toFixed(1) + 's');
    s.style.setProperty('--del', (-rnd(0, 12)).toFixed(1) + 's');
    s.setAttribute('aria-hidden', 'true');
    layer.appendChild(s);
    return s;
  };
  var i, s;
  if (zid === 'sounds') {
    var leaves = ['🍃', '🌿', '🪶'];
    for (i = 0; i < N; i++) span('pLeaf', leaves[i % leaves.length]);
  } else if (zid === 'rhythm') {
    var notes = ['♪', '♫', '♬'];
    for (i = 0; i < N; i++) span('pNote', notes[i % notes.length]);
  } else if (zid === 'breath') {
    for (i = 0; i < N; i++) span('pBubble');
  } else if (zid === 'logic') {
    for (i = 0; i < N; i++) {
      s = span('pStar', '✦');
      s.style.top = rnd(4, 88) + '%';
      s.style.setProperty('--dur', rnd(2.5, 5).toFixed(1) + 's');
    }
  } else if (zid === 'creativity') {
    var drops = ['🎨', '🖌️', '🌈', '✨'];
    for (i = 0; i < N; i++) {
      s = span('pStar', drops[i % drops.length]);
      s.style.top = rnd(4, 88) + '%';
      s.style.setProperty('--dur', rnd(3, 6).toFixed(1) + 's');
    }
  }
};

/* старое имя оставлено: renderGrid вызывается из boot/screens/cabinet */
UI.renderGrid = UI.renderMap;

/* «Заметка от специалиста» на главной: из профиля «Обо мне» (kesha_specialist) */
UI.renderSpecNote = function () {
  var box = $('#specNote');
  if (!box) return;
  var spec = {};
  try { spec = JSON.parse(Adapters.storage.get('kesha_specialist') || '{}') || {}; } catch (e) {}
  var s = S().settings.specialist;
  $('#specNoteAva').textContent = spec.photo || s.avatar || '👩‍⚕️';
  $('#specNoteName').textContent = spec.name || s.name || 'Специалист';
  $('#specNoteText').textContent = spec.quote || 'Привет! Я твой логопед. Занимайся понемногу каждый день — и речь зазвучит красиво!';
};

/* «О комплексе» — модальное окно из кнопки в подвале */
UI.aboutDrawer = function () {
  UI.drawer.open('ℹ️ О комплексе',
    '<p class="lead">«Игры Попугая» — логопедический комплекс: 12 мини-игр и говорящий попугай Кеша. Все данные хранятся только на этом устройстве.</p>' +
    '<div class="detailList">' +
    '<div class="detailItem"><h4>🎤 Микрофон</h4><ul><li>Ловит поток воздуха, голос отсекается гейтом. Звук не покидает устройство.</li></ul></div>' +
    '<div class="detailItem"><h4>🦜 Кеша</h4><ul><li>Говорит нейро-голосом из MP3, а без файлов — браузерным синтезом. Реплики дублируются в облачке.</li></ul></div>' +
    '<div class="detailItem"><h4>🗂 Кабинет</h4><ul><li>Расписание, журнал с печатью, графики, цели, достижения, настройки и PIN.</li></ul></div>' +
    '<div class="detailItem"><h4>🌿 Здоровье</h4><ul><li>Игра считает выдохи и напоминает отдохнуть — дыхательные упражнения только с паузами.</li></ul></div>' +
    '</div>');
};

/* ==================== UI: session helpers ==================== */
UI.sessionElapsed = function () {
  var s = S().session; if (!s) return 0;
  var paused = s.pausedMs + (s.pausedAt ? Adapters.now() - s.pausedAt : 0);
  return Math.max(0, Math.floor((Adapters.now() - s.start - paused) / 1000));
};
UI.sessionFmt = function (sec) { var m = Math.floor(sec / 60), s2 = sec % 60; return m + ':' + String(s2).padStart(2, '0'); };
UI.startSession = function (pid) {
  Store.dispatch({ type: 'session/start', payload: pid });
  UI.refreshHeader();
  if (typeof Cabinet !== 'undefined' && Cabinet.renderAll) Cabinet.renderAll();
  if (typeof Recorder !== 'undefined') Recorder.start(pid); /* запись попыток для логопеда */
  UI.toast('Занятие началось: ' + childById(pid).name + ' ▶');
  AudioFX.success();
  KeshaVoice.say('session.start', { fallbackText: 'Занятие началось!' });
  praise('round', { text: 'Начинаем занятие!' });
};
UI.finishSession = function () {
  var s = S().session; if (!s) return;
  if (!s.entries.length) { UI.toast('Сначала сыграйте хотя бы в одну игру 🎮'); return; }
  var p = childById(s.pid), stars = Core.sessionStars(s);
  var paused = s.pausedMs + (s.pausedAt ? Adapters.now() - s.pausedAt : 0);
  var mins = Math.max(1, Math.round((Adapters.now() - s.start - paused) / 60000));
  UI.drawer.open('Завершить занятие', '<p class="lead">' + esc(p.name) + ' • ' + mins + ' мин • ' + s.entries.length + ' игр • ⭐ ' + stars + '</p>' +
    '<div class="detailList">' + s.entries.map(function (e) {
      return '<div class="detailItem"><h4>' + Core.GAMES[e.game].emoji + ' ' + Core.GAMES[e.game].name + '<span>' + '★'.repeat(e.stars) + '</span></h4><ul>' + e.info.map(function (i) { return '<li>' + esc(i) + '</li>'; }).join('') + '</ul></div>';
    }).join('') + '</div>' +
    '<div class="field"><label for="sessNote2">Заметка к занятию</label><textarea class="inp" id="sessNote2" placeholder="Что получилось, над чем работаем дома…">' + esc(s.note || '') + '</textarea></div>' +
    '<div class="dActions"><button class="btnP green" id="sessSave">💾 Сохранить в журнал</button><button class="btnG" id="sessBack">Отмена</button></div>',
    function () {
      $('#sessSave').addEventListener('click', function () {
        Store.dispatch({ type: 'session/finish', payload: $('#sessNote2').value.trim() });
        if (typeof Recorder !== 'undefined') Recorder.stop(); /* клип попытки уходит в Recorder.clips */
        UI.drawer.close(); UI.refreshHeader();
        if (typeof Cabinet !== 'undefined' && Cabinet.renderAll) Cabinet.renderAll();
        praise('perfect', { text: 'Молодец! Занятие окончено!' });
        KeshaVoice.say('session.end', { fallbackText: 'Занятие завершено. Молодец!' });
        Achievements.check({});
        /* вместо тоста — праздничная механика «Подарок за занятие» */
        UI.giftBox.open();
      });

      /* ==================== Подарок за занятие ==================== */
      UI.giftBox = {
        open: function () {
          var ov = document.getElementById('giftOverlay');
          ov.hidden = false;
          ov.innerHTML =
            '<div class="giftCard">' +
              '<div class="gKesha" aria-hidden="true">🦜</div>' +
              '<h2>Молодец! Занятие окончено.</h2>' +
              '<p class="gLead">Ты заработал подарок!</p>' +
              '<button class="btnP green" id="giftOpenBtn">🎁 Открыть подарок</button>' +
              '<div class="giftStage" hidden>' +
                '<div class="giftBoxArt" aria-hidden="true"><span class="gbBow"></span><span class="gbLid"></span><span class="gbBody"><i class="gbRibbon"></i></span></div>' +
                '<div class="gCandy" hidden>🍬</div>' +
                '<p class="gNote" hidden>Покажи этот экран маме — и она даст тебе настоящую конфетку!</p>' +
                '<button class="btnP gold" id="giftDoneBtn" hidden>Ура! 🎉</button>' +
              '</div>' +
            '</div>';
          $('#giftOpenBtn').addEventListener('click', function () { UI.giftBox.reveal(); });
          $('#giftDoneBtn').addEventListener('click', function () { UI.giftBox.close(); });
          AudioFX.success();
        },
        reveal: function () {
          var ov = document.getElementById('giftOverlay');
          $('#giftOpenBtn').style.display = 'none';
          ov.querySelector('.giftStage').hidden = false;
          var box = ov.querySelector('.giftBoxArt');
          box.classList.add('shaking'); /* коробка трясётся… */
          AudioFX.chime();
          setTimeout(function () {
            box.classList.remove('shaking');
            box.classList.add('opened');   /* крышка улетает, коробка «растворяется» */
            ov.querySelector('.gCandy').hidden = false;      /* конфетка выскакивает */
            ov.querySelector('.gNote').hidden = false;
            ov.querySelector('#giftDoneBtn').hidden = false;
            UI.confetti.rain(90);          /* взрыв конфетти */
            AudioFX.fanfare();
          }, 1000);
        },
        close: function () {
          var ov = document.getElementById('giftOverlay');
          ov.hidden = true; ov.innerHTML = '';
        }
      };
      $('#sessBack').addEventListener('click', function () { UI.drawer.close(); });
    });
};

