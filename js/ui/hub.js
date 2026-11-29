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
  row.innerHTML = '';
  if (!p) { $('#shelfCount').textContent = '0 из ' + Achievements.catalog.length; return; }
  Achievements.catalog.forEach(function (a) {
    var on = p.achievements.indexOf(a.id) >= 0, fav = p.favoriteReward === a.id;
    var d = document.createElement('div');
    d.className = 'sticker' + (on ? ' on' : '') + (fav ? ' fav' : '');
    d.dataset.st = a.id; d.title = a.name + ' — ' + a.description;
    d.innerHTML = '<div class="disc">' + a.emoji + '</div>' + (on ? '' : '<span class="lock">🔒</span>') + '<small>' + esc(a.name) + '</small>';
    row.appendChild(d);
  });
  $('#shelfCount').textContent = p.achievements.length + ' из ' + Achievements.catalog.length + ' • ' + p.name;
};

/* Карта «Островов навыков»: зоны-острова с балунами карточек игр.
   Игры группируются по Core.GAMES[g.id].zone; координаты островов — Core.ZONES. */
UI.renderMap = function () {
  var host = $('#mapNodes');
  if (!host) return;
  var p = currentChild();
  host.innerHTML = '';
  var starRow = function (best) {
    return [0, 1, 2].map(function (k) { return '<span class="' + (k < best ? 'lit' : '') + '">' + (k < best ? '★' : '☆') + '</span>'; }).join('');
  };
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
      '<button class="zone-node" data-zone="' + zid + '" aria-expanded="false" aria-haspopup="true" aria-label="Остров «' + esc(z.name) + '»: ' + games.length + ' ' + plural(games.length, ['игра', 'игры', 'игр']) + '">' +
        '<span class="znEmoji">' + z.emoji + '</span>' +
      '</button>' +
      '<span class="znName">' + esc(z.name) + '</span>' +
      '<div class="zone-balloon" data-balloon="' + zid + '" hidden>' +
        '<div class="zbTitle">' + z.emoji + ' Остров «' + esc(z.name) + '»</div>' +
        '<div class="zbCards">' + games.map(function (g) {
          var best = p ? (p.best[g.id] || 0) : 0;
          return '<div class="mapGameCard" style="--ac:' + g.color + '" role="button" tabindex="0" data-play="' + g.id + '" aria-label="Играть: ' + esc(g.name) + '">' +
            '<span class="mgArt">' + g.emoji + '</span>' +
            '<span class="mgBody"><b>' + esc(g.name) + '</b>' +
            '<span class="mgStars best" data-best="' + g.id + '">' + starRow(best) + '</span></span>' +
            '<button class="mgInfo" data-info="' + g.id + '" aria-label="Методика: ' + esc(g.name) + '">i</button>' +
            '<span class="mgPlay" aria-hidden="true">▶</span>' +
          '</div>';
        }).join('') + '</div>' +
      '</div>';
    host.appendChild(cell);
  });

  /* тумблер балуна: клик по острову открывает/закрывает его карточки */
  $$('.zone-node', host).forEach(function (node) {
    node.addEventListener('click', function (e) {
      e.stopPropagation();
      var cell = node.parentElement;
      var balloon = cell.querySelector('.zone-balloon');
      var willOpen = balloon.hidden;
      UI.closeBalloons();
      if (willOpen) {
        balloon.hidden = false;
        node.setAttribute('aria-expanded', 'true');
        AudioFX.click();
      }
    });
  });

  /* карточка игры: клик — запуск (кнопка i — методика, как было в сетке) */
  $$('.mapGameCard', host).forEach(function (card) {
    var play = function () {
      AudioFX.click();
      Screens.openGame(card.dataset.play);
    };
    card.addEventListener('click', function (e) {
      if (e.target.closest('.mgInfo')) return;
      play();
    });
    card.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); play(); }
    });
    card.querySelector('.mgInfo').addEventListener('click', function (e) {
      e.stopPropagation(); AudioFX.click();
      if (S().settings.access.pinHash && !(typeof Cabinet !== 'undefined' && Cabinet.unlocked)) { UI.pin.open(); return; }
      Screens.go('cabinet');
      setTimeout(function () { var el = $('#method-' + card.dataset.info); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 240);
    });
  });

  /* клик мимо островов закрывает балуны (один обработчик на страницу) */
  if (!UI._mapOutsideBound) {
    document.addEventListener('click', function (e) {
      if (e.target.closest('.zone-cell') || e.target.closest('.zone-node')) return;
      UI.closeBalloons();
    });
    UI._mapOutsideBound = true;
  }
};

/* закрыть все балуны карты */
UI.closeBalloons = function () {
  $$('#mapNodes .zone-balloon').forEach(function (b) { b.hidden = true; });
  $$('#mapNodes .zone-node').forEach(function (n) { n.setAttribute('aria-expanded', 'false'); });
};

/* старое имя оставлено: renderGrid вызывается из boot/screens/cabinet */
UI.renderGrid = UI.renderMap;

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

