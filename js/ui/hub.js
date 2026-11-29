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
  /* биом острова: уникальный фон + стеклянные карточки (css/zones.css) */
  $('#screen-zone').className = 'screen theme-' + zid;
  Screens.go('zone');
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
        UI.confetti.rain(60);
        praise('perfect', { text: 'Занятие сохранено!' });
        KeshaVoice.say('session.end', { fallbackText: 'Занятие завершено. Молодец!' });
        Achievements.check({});
        UI.toast('Занятие сохранено в журнал ✅');
        if (stars > 0) Toast.stars(stars, 'Звёзды за занятие');
      });
      $('#sessBack').addEventListener('click', function () { UI.drawer.close(); });
    });
};

