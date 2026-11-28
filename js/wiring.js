/* js/wiring.js — механический сплит из app.js, секции: static wiring + keyboard + cursor/feathers/ambience + single animation loop. Контракт: глобалы в window. */
'use strict';
/* ==================== static wiring ==================== */
$('#btnBack').addEventListener('click', function () { AudioFX.click(); KeshaVoice.say('nav.backToGames', { fallbackText: 'Возвращаемся к играм.' }); Screens.go('hub'); });
$('#logoBtn').addEventListener('click', function () { AudioFX.click(); Screens.go('hub'); });
$('#heroStart').addEventListener('click', function () { AudioFX.click(); Cabinet.open(); });
$('#btnCabinet').addEventListener('click', function () { AudioFX.click(); Cabinet.open(); });
$('#sessChip').addEventListener('click', function () { AudioFX.click(); Cabinet.open(); });
$('#kidFab').addEventListener('click', function () { AudioFX.click(); Cabinet.profileForm(null); });
$('#childChip').addEventListener('click', function () {
  AudioFX.click();
  var st = S();
  if (!st.profiles.length) { UI.onboard.open(); return; }
  UI.drawer.open('Кто играет?', '<p class="lead">Быстрое переключение профиля.</p>' +
    '<div id="quickList">' + st.profiles.map(function (p) {
      var age = Core.ageFromBirth(p.birthDate, 5, Adapters.now());
      return '<button class="kidPickRow' + (p.id === st.currentPid ? ' on' : '') + '" data-q="' + p.id + '"><span class="av">' + p.avatar + '</span> ' + esc(p.name) +
        '<small>' + age + ' ' + plural(age, ['год', 'года', 'лет']) + ' • ⭐ ' + Core.bankTotal(p) + '</small></button>';
    }).join('') + '</div>' +
    '<div class="dActions"><button class="btnP" id="qManage">🗂 Управление</button><button class="btnG" id="qAdd">＋ Добавить</button></div>',
    function () {
      $('#quickList').addEventListener('click', function (e) {
        var b = e.target.closest('[data-q]'); if (!b) return;
        var p = childById(b.dataset.q); UI.drawer.close(); Cabinet.switchChild(p);
      });
      $('#qManage').addEventListener('click', function () { UI.drawer.close(); Cabinet.open(); setTimeout(function () { $('#cab-kids').scrollIntoView({ behavior: 'smooth' }); }, 240); });
      $('#qAdd').addEventListener('click', function () { UI.drawer.close(); Cabinet.profileForm(null); });
    });
});
$('#schedPrev').addEventListener('click', function () { Cabinet.weekOffset--; Cabinet.renderSchedule(); AudioFX.click(); });
$('#schedNext').addEventListener('click', function () { Cabinet.weekOffset++; Cabinet.renderSchedule(); AudioFX.click(); });
$('#schedToday').addEventListener('click', function () { Cabinet.weekOffset = 0; Cabinet.renderSchedule(); AudioFX.click(); $('#cab-schedule').scrollIntoView({ behavior: 'smooth' }); });
$('#jSearch').addEventListener('input', function (e) { Cabinet.filters.q = e.target.value; Cabinet.renderJournal(); });
$('#jFilter').addEventListener('change', function (e) { Cabinet.filters.pid = e.target.value; Cabinet.renderJournal(); });
$('#jSort').addEventListener('change', function (e) { Cabinet.filters.sort = e.target.value; Cabinet.renderJournal(); });
$('#jFrom').addEventListener('change', function (e) { Cabinet.filters.from = e.target.value; Cabinet.renderJournal(); });
$('#jTo').addEventListener('change', function (e) { Cabinet.filters.to = e.target.value; Cabinet.renderJournal(); });
$('#jStars').addEventListener('change', function (e) { Cabinet.filters.stars = +e.target.value; Cabinet.renderJournal(); });
$('#jPrint').addEventListener('click', function () { window.print(); });
$('#jCols').addEventListener('click', function () {
  var cols = S().settings.journalCols, names = { date: 'Дата и время', kid: 'Ребёнок', games: 'Игры', stars: 'Звёзды', note: 'Заметка' };
  UI.drawer.open('Колонки журнала', '<p class="lead">Выберите, что показывать в списке и на печати.</p>' +
    Object.keys(names).map(function (k) { return '<div class="setRow"><label class="switch"><input type="checkbox" data-col="' + k + '"' + (cols[k] ? ' checked' : '') + '> ' + names[k] + '</label></div>'; }).join('') +
    '<div class="dActions"><button class="btnP" id="colsSave">Готово</button></div>',
    function () {
      $('#colsSave').addEventListener('click', function () {
        var patch = {};
        $$('#dPanel [data-col]').forEach(function (c) { patch[c.dataset.col] = c.checked; });
        Store.dispatch({ type: 'settings/patch', payload: { journalCols: patch } });
        UI.drawer.close(); Cabinet.renderJournal(); UI.toast('Колонки обновлены ⚙️');
      });
    });
});
$('#jCsv').addEventListener('click', function () {
  var rows = [['Дата', 'Ребёнок', 'Возраст', 'Минуты', 'Игры', 'Звёзды', 'Заметка']];
  Core.filterSessions(S(), Cabinet.filters, Adapters.now()).forEach(function (s) {
    var p = childById(s.pid) || { name: '—', birthDate: null };
    rows.push([new Date(s.date).toLocaleString('ru-RU'), p.name, Core.ageFromBirth(p.birthDate, 5, Adapters.now()), s.minutes,
      s.entries.map(function (e) { return Core.GAMES[e.game].name + ' ' + e.stars + '★'; }).join('; '),
      Core.sessionStars(s), (s.note || '').replace(/\s+/g, ' ')]);
  });
  var csv = '\uFEFF' + rows.map(function (r) { return r.map(function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; }).join(';'); }).join('\r\n');
  UI.download('kesha-zhurnal.csv', csv, 'text/csv;charset=utf-8'); AudioFX.chime(); UI.toast('CSV выгружен ⬇');
});
$('#jJson').addEventListener('click', function () {
  UI.download('kesha-journal.json', JSON.stringify(Core.filterSessions(S(), Cabinet.filters, Adapters.now()), null, 2), 'application/json');
  AudioFX.chime(); UI.toast('JSON выгружен ⬇');
});
$('#progChild').addEventListener('change', function (e) { Cabinet.prog.pid = e.target.value; Cabinet.renderProgress(); });
$('#progMetric').addEventListener('change', function (e) { Cabinet.prog.metric = e.target.value; Cabinet.renderProgress(); });
$('#progPeriod').addEventListener('change', function (e) { Cabinet.prog.period = e.target.value; Cabinet.renderProgress(); });
$('#progSvg').addEventListener('click', function () {
  var svg = $('#progSvgEl'); if (!svg) { UI.toast('График пуст — нечего выгружать'); return; }
  var clone = svg.cloneNode(true);
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.querySelectorAll('[fill="currentColor"]').forEach(function (n) { n.setAttribute('fill', '#33200F'); });
  clone.querySelectorAll('[stroke="currentColor"]').forEach(function (n) { n.setAttribute('stroke', '#999999'); });
  UI.download('kesha-progress.svg', '<?xml version="1.0" encoding="UTF-8"?>\n' + clone.outerHTML, 'image/svg+xml');
  UI.toast('График сохранён ⬇');
});
$('#progReport').addEventListener('click', function () {
  var text = Core.buildReport(S(), Cabinet.prog, Adapters.now());
  UI.drawer.open('📄 Отчёт для родителей', '<p class="lead">Готовое текстовое резюме по выбранным фильтрам.</p>' +
    '<div class="field"><textarea class="inp" id="repText" style="min-height:280px;font-family:ui-monospace,monospace;font-size:12.5px">' + esc(text) + '</textarea></div>' +
    '<div class="dActions"><button class="btnP sky" id="repCopy">📋 Копировать</button><button class="btnP green" id="repDl">⬇ Скачать .txt</button><button class="btnG" id="repClose">Закрыть</button></div>',
    function () {
      $('#repClose').addEventListener('click', function () { UI.drawer.close(); });
      $('#repCopy').addEventListener('click', function () {
        var v = $('#repText').value;
        var ok = function () { UI.toast('Отчёт скопирован 📋'); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(v).then(ok, function () { $('#repText').select(); try { document.execCommand('copy'); ok(); } catch (e) { UI.toast('Скопируйте текст вручную'); } });
        else { $('#repText').select(); try { document.execCommand('copy'); ok(); } catch (e) { UI.toast('Скопируйте текст вручную'); } }
      });
      $('#repDl').addEventListener('click', function () { UI.download('kesha-report-' + isoDay(Adapters.now()) + '.txt', $('#repText').value, 'text/plain;charset=utf-8'); UI.toast('Отчёт сохранён ⬇'); });
    });
});
$('#goalChild').addEventListener('change', function () { Cabinet.renderGoals(); });
$('#goalAdd').addEventListener('click', function () { Cabinet.goalDrawer(); });
$('#achChild').addEventListener('change', function () { Cabinet.renderAchievements(); });
$('#achGift').addEventListener('click', function () {
  var p = childById($('#achChild').value);
  if (!p) { UI.toast('Сначала добавьте ребёнка 👧'); return; }
  Cabinet.giftDrawer(p);
});
AudioFX.onchange = function () {
  updateSoundUI();
  UI.toast(AudioFX.muted ? 'Звук выключен 🔇' : 'Звук включён 🔊');
  if (Screens.cur === 'hard') HardGame.notice();
  if (Screens.cur === 'cabinet') Cabinet.renderSettings();
};
$('#btnSound').addEventListener('click', function () { AudioFX.toggle(); });
var lastVoiceToast = 0;
Mic.onstate = function (r) {
  updateMicUI();
  if (r === 'on') { UI.toast('Микрофон включён — дуй! 🌬️🎤'); AudioFX.chirp(); KeshaVoice.say('mic.ready', { fallbackText: 'Микрофон готов. Дуй!' }); }
  else if (r === 'off') UI.toast('Микрофон выключен');
  else if (r === 'req') KeshaVoice.say('mic.requested', { fallbackText: 'Разреши доступ к микрофону.' });
  else if (r === 'denied') { UI.toast(UI.phone.env() === 'secure' ? 'Нет доступа к микрофону — играй кнопкой «Ветер» 🌬️' : 'Микрофон работает только по https 📲'); KeshaVoice.say('mic.denied', { fallbackText: 'Микрофон недоступен. Держи кнопку Ветер.' }); }
  else if (r === 'cal-start') UI.toast('Тс-с… слушаю тишину 1 секунду 🤫');
  else if (r === 'cal-done') { UI.toast('Калибровка готова — дуй 🌬️'); AudioFX.chime(); }
  else if (r === 'cal-no-mic') UI.toast('Сначала включи микрофон 🎤');
};
$('#micChip').addEventListener('click', function () { Mic.toggle(); });
$$('.micToggle').forEach(function (b) { b.addEventListener('click', function () { Mic.toggle(); }); });
$$('.calBtn').forEach(function (b) { b.addEventListener('click', function () { Mic.calibrate(); }); });
$$('.pacerBtn').forEach(function (b) { b.addEventListener('click', function () { Breath.toggle(); }); });
$$('.sensInput').forEach(function (inp) {
  inp.value = S().settings.mic.defaultSens;
  inp.addEventListener('input', function () {
    Store.dispatch({ type: 'settings/patch', payload: { mic: { defaultSens: parseFloat(inp.value) } } });
    Mic.sens = parseFloat(inp.value);
    $$('.sensInput').forEach(function (o) { if (o !== inp) o.value = inp.value; });
  });
});
$$('.diffSelect').forEach(function (sel) {
  var g = sel.dataset.game;
  sel.value = S().settings.difficulty[g];
  sel.addEventListener('change', function () {
    var patch = {}; patch[g] = sel.value;
    Store.dispatch({ type: 'settings/patch', payload: { difficulty: patch } });
    AudioFX.click(); GameRegistry[g].restart();
    UI.toast(Core.GAMES[g].name + ': режим «' + Core.DIFF_NAME[sel.value] + '»');
  });
});

/* ==================== keyboard ==================== */
document.addEventListener('keydown', function (e) {
  if (e.target.matches('input,textarea,select')) return;
  if (UI.onboard.isOpen() || UI.pin.isOpen()) return;
  if (UI.tutorial.isOpen()) {
    if (e.key === 'Enter') { e.preventDefault(); UI.tutorial.finish(!KeshaVoice.isPlaying()); }
    if (e.key === 'Escape') { e.preventDefault(); UI.tutorial.finish(false); }
    return;
  }
  if (e.key === 'Escape') {
    if (UI.drawer.isOpen()) { UI.drawer.close(); return; }
    if (UI.phone.isOpen()) { UI.phone.close(); return; }
    if (UI.result.isOpen()) return;
    if (GameRegistry[Screens.cur]) { if (Screens.paused) UI.pause.close(); else UI.pause.open(); }
    return;
  }
  if (UI.drawer.isOpen() || UI.result.isOpen() || Screens.paused || UI.phone.isOpen()) return;
  var cur = Screens.cur;
  if ((cur === 'ship' || cur === 'balloon') && e.code === 'Space') { e.preventDefault(); Input.held = true; $$('.windBtn').forEach(function (b) { b.classList.add('blowing'); }); return; }
  if (cur === 'syll' && e.code === 'Space') { e.preventDefault(); if (!e.repeat) SyllGame.tap(); return; }
  if (cur === 'rhythm') {
    if (e.key === '1' || e.key === 'ArrowLeft') { e.preventDefault(); RhythmGame.tap(0); }
    if (e.key === '2' || e.key === 'ArrowRight') { e.preventDefault(); RhythmGame.tap(1); }
  }
  if (cur === 'hard' && HardGame.st && HardGame.st.phase === 'ask') {
    if (e.key === '1') { e.preventDefault(); HardGame.answer(false); }
    if (e.key === '2') { e.preventDefault(); HardGame.answer(true); }
  }
  if (cur === 'math' && MathGame.st && MathGame.st.phase === 'ask' && /^[1-7]$/.test(e.key)) {
    var i = Number(e.key) - 1, btn = $$('#mathOptions .mathOpt')[i];
    if (btn) { e.preventDefault(); MathGame.answer(i, btn); }
  }
  if (cur === 'odd' && OddGame.st && OddGame.st.phase === 'pick' && ['1', '2', '3', '4'].indexOf(e.key) >= 0) {
    var cards = $$('#oddGrid .ocard'), k = Number(e.key) - 1;
    if (cards[k]) OddGame.pick(k, cards[k]);
  }
});
document.addEventListener('keyup', function (e) { if (e.code === 'Space') UI.releaseWind(); });

/* ==================== cursor, feathers, ambience, scrollspy ==================== */
var FEATHER_SVG = '<svg viewBox="0 0 28 28" width="28" height="28"><path d="M5 5C14 6.5 21 13 23 23 13 21 6.5 14 5 5Z" fill="#FF7A1A" stroke="#33200F" stroke-width="1.8"/><path d="M8 8L20 20" stroke="#FFF6E3" stroke-width="1.5" stroke-linecap="round"/></svg>';
var lastMove = Adapters.perf(), mmPending = false, mmX = 0, mmY = 0;
document.addEventListener('mousemove', function (e) {
  mmX = e.clientX; mmY = e.clientY; lastMove = Adapters.perf();
  document.body.classList.remove('cursor-idle');
  document.body.style.setProperty('--mx', (e.clientX - 6) + 'px');
  document.body.style.setProperty('--my', (e.clientY - 6) + 'px');
  if (!mmPending) { mmPending = true; Adapters.raf(function () { mmPending = false; UI.mascot.track(mmX, mmY); }); }
}, { passive: true });
document.addEventListener('pointerdown', function (e) {
  UI.mascot.wake(); Cabinet.idle = 0;
  if (!finePointer || reducedMotion() || coarse) return;
  if (!e.target.closest('button,a,[role=button],.gcard,.ocard,.mathOpt,.pick,.pickS,.slot,.achCard,input,select,label')) return;
  if (document.querySelectorAll('.featherFx').length > 10) return;
  var f = document.createElement('span'); f.className = 'featherFx'; f.innerHTML = FEATHER_SVG;
  f.style.left = (e.clientX - 6) + 'px'; f.style.top = (e.clientY - 6) + 'px';
  f.style.rotate = (Adapters.random() * 40 - 20) + 'deg';
  document.body.appendChild(f);
  f.addEventListener('animationend', function () { f.remove(); });
  setTimeout(function () { f.remove(); }, 1400);
}, { capture: true });
document.addEventListener('keydown', function () { Cabinet.idle = 0; UI.mascot.wake(); }, { capture: true });

var hubPhrases = ['Привет! Я Кеша 🦜', 'Чик-чирик! Во что поиграем?', 'Дуй сильнее — кораблик плывёт! ⛵', 'Найди лишнюю картинку! 🧩', 'Ла — твёрдо, ля — мягко! 🪨🌿', 'Хлопай: со-ба-ка! 👏', 'Посчитаем яблоки? 🍎', 'Собери все награды! 🏆'];
var phIdx = 0;
setInterval(function () {
  if (Screens.cur !== 'hub' || document.hidden || UI.mascot.sleep) return;
  var b = $('#bubble'); b.style.opacity = 0;
  setTimeout(function () { phIdx = (phIdx + 1) % hubPhrases.length; b.textContent = hubPhrases[phIdx]; b.style.opacity = 1; }, 320);
}, 5200);
setInterval(function () {
  if (Screens.cur !== 'hub' || document.hidden || AudioFX.muted) return;
  if (Adapters.random() < .5) AudioFX.pad();
  if (!reducedMotion() && Adapters.random() < .6) {
    var bird = document.createElement('div'); bird.className = 'bird';
    bird.style.top = (10 + Adapters.random() * 22) + 'vh'; bird.innerHTML = '<span>🦜</span>';
    $('#birdLayer').appendChild(bird); AudioFX.bird();
    bird.addEventListener('animationend', function () { bird.remove(); });
    setTimeout(function () { bird.remove(); }, 10000);
  }
}, 11000);
if (!reducedMotion()) {
  for (var li = 0; li < 6; li++) {
    var leaf = document.createElement('div'); leaf.className = 'leafP'; leaf.textContent = ['🍃', '🌿', '🪶'][li % 3];
    leaf.style.left = (4 + Adapters.random() * 88) + 'vw';
    leaf.style.animationDuration = (14 + Adapters.random() * 12) + 's';
    leaf.style.animationDelay = (-Adapters.random() * 20) + 's';
    leaf.style.fontSize = (15 + Adapters.random() * 11) + 'px';
    $('#bg').appendChild(leaf);
  }
}
var scrollTick = false;
window.addEventListener('scroll', function () {
  if (scrollTick) return;
  scrollTick = true;
  Adapters.raf(function () {
    var y = scrollY;
    if (Screens.cur === 'hub') {
      $('#sun').style.transform = 'translateY(' + y * .12 + 'px)';
      $('#leavesBack').style.transform = 'translateY(' + y * .06 + 'px)';
      $('#leavesFront').style.transform = 'translateY(' + y * .025 + 'px)';
    }
    var links = Screens.cur === 'cabinet' ? $$('.tabsIn a') : Screens.cur === 'hub' ? $$('#hubNav a') : [];
    if (links.length) {
      var best = null, bestTop = -1e9;
      links.forEach(function (a) {
        var el = document.getElementById(a.dataset.spy); if (!el) return;
        var top = el.getBoundingClientRect().top - (Screens.cur === 'cabinet' ? 140 : 100);
        if (top <= 0 && top > bestTop) { bestTop = top; best = a; }
      });
      links.forEach(function (a) { a.classList.toggle('active', a === best || (best === null && a === links[0])); });
    }
    scrollTick = false;
  });
}, { passive: true });

/* ==================== single animation loop ==================== */
window.addEventListener('resize', function () {
  UI.confetti.resize(); UI.measureDock();
  var g = GameRegistry[Screens.cur]; if (g && g.resize) g.resize();
});
if (window.visualViewport) visualViewport.addEventListener('resize', function () {
  var g = GameRegistry[Screens.cur]; if (g && g.resize) g.resize();
});
var meterFills = $$('.micMeterFill'), voiceWarns = $$('.voiceWarn');
var rafId = 0, last = Adapters.perf(), sessionAcc = 0;
function tick(now) {
  var dt = Math.min((now - last) / 1000, .05); last = now;
  var t = now / 1000;
  Mic.update(dt, t); Input.update(dt); UI.mascot.tick(dt);
  var g = GameRegistry[Screens.cur];
  var wind = Math.max(Mic.enabled ? Mic.level : 0, Input.wind);
  var blocked = Screens.paused || UI.drawer.isOpen() || UI.phone.isOpen() || UI.onboard.isOpen() || UI.pin.isOpen() || UI.tutorial.isOpen() || document.hidden;
  if (g && g.update && !blocked) g.update(dt, t, wind);
  AudioFX.setWind(g && g.windSound && !blocked ? wind : 0);
  UI.confetti.update(dt);
  if (S().session) {
    sessionAcc += dt;
    if (sessionAcc > .5) {
      sessionAcc = 0;
      var txt = UI.sessionFmt(UI.sessionElapsed());
      $('#sessTime').textContent = txt;
      var live = $('#sessTimerLive'); if (live) live.textContent = txt;
    }
  }
  var lv = Mic.level;
  meterFills.forEach(function (m) { m.style.transform = 'scaleX(' + lv + ')'; });
  voiceWarns.forEach(function (w) { w.classList.toggle('show', Mic.enabled && Mic.voiceOnly); });
  if (Mic.voiceOnly && t - lastVoiceToast > 7) { lastVoiceToast = t; UI.toast('Это голос 🗣️ А нужен выдох — подуй 🌬️'); }
  if (finePointer && !coarse && Adapters.perf() - lastMove > 6000) document.body.classList.add('cursor-idle');
  if (Screens.cur === 'cabinet') {
    Cabinet.idle += dt;
    var acc = S().settings.access;
    if (acc.pinHash && Cabinet.unlocked && Cabinet.idle > acc.autoLockMin * 60) {
      Cabinet.unlocked = false; Screens.go('hub'); UI.pin.open(); UI.toast('Кабинет заблокирован 🔒');
    }
  }
  rafId = Adapters.raf(tick);
}
function startLoop() { if (rafId) Adapters.caf(rafId); last = Adapters.perf(); rafId = Adapters.raf(tick); }

