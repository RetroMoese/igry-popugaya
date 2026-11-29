/* js/ui/cabinet.js — механический сплит из app.js, секции: Cabinet: 9 tabs + settings application + mic UI. Контракт: глобалы в window. */
'use strict';
/* ==================== Cabinet: 9 tabs ==================== */
var Cabinet = {
  unlocked: false, idle: 0, weekOffset: 0, reminderShown: false,
  filters: { q: '', pid: 'all', sort: 'date-desc', games: [], from: '', to: '', stars: 0 },
  prog: { pid: 'all', metric: 'stars', period: '30' },

  open: function () {
    if (S().settings.access.pinHash && !this.unlocked) { UI.pin.open(); return; }
    Screens.go('cabinet');
    KeshaVoice.say('nav.cabinet', { fallbackText: 'Открываю кабинет специалиста.' });
  },
  renderAll: function () {
    this.renderSession(); this.renderRecent(); this.renderSchedule(); this.renderKids();
    this.renderJournal(); this.renderProgress(); this.renderGoals(); this.renderAchievements();
    this.renderSettings(); this.renderMethod(); this.renderAboutMe(); this.reminder();
  },
  /* вкладка «Обо мне»: профиль специалиста (отдельный ключ localStorage, не в БД детей) */
  renderAboutMe: function () {
    var host = $('#aboutMeForm');
    if (!host) return;
    var data = {};
    try { data = JSON.parse(Adapters.storage.get('kesha_specialist') || '{}') || {}; } catch (e) {}
    host.innerHTML =
      '<div class="formSection" style="background:#fff;">' +
        '<label>ФИО</label><input class="inp" id="specName" value="' + esc(data.name || '') + '" placeholder="Иванова Мария">' +
        '<label style="margin-top:12px">Образование</label><input class="inp" id="specEdu" value="' + esc(data.edu || '') + '" placeholder="МГПУ, дефектолог">' +
        '<label style="margin-top:12px">Стаж (лет)</label><input class="inp" id="specExp" type="number" min="0" value="' + esc(data.exp || '') + '" placeholder="10">' +
        '<label style="margin-top:12px">О себе</label><textarea class="inp" id="specQuote" rows="3" placeholder="Помогаю детям говорить красиво!">' + esc(data.quote || '') + '</textarea>' +
        '<button class="btnP green" style="margin-top:14px" id="saveSpec">💾 Сохранить</button>' +
      '</div>';
    $('#saveSpec').addEventListener('click', function () {
      Adapters.storage.set('kesha_specialist', JSON.stringify({
        name: $('#specName').value.trim(), edu: $('#specEdu').value.trim(),
        exp: $('#specExp').value.trim(), quote: $('#specQuote').value.trim()
      }));
      Toast.reward('Профиль специалиста сохранён', '👩‍⚕️'); AudioFX.success();
    });
  },
  reminder: function () {
    if (this.reminderShown) return;
    var today = isoDay(Adapters.now()), self = this;
    var ap = S().schedule.filter(function (a) { return a.date === today && !a.done; })
      .sort(function (a, b) { return a.start.localeCompare(b.start); })[0];
    if (!ap) return;
    this.reminderShown = true;
    var p = childById(ap.pid) || { name: 'ребёнка' };
    UI.toast('Сегодня занятие у ' + p.name + ' в ' + ap.start, {
      label: 'Открыть', fn: function () { self.weekOffset = 0; self.renderSchedule(); $('#cab-schedule').scrollIntoView({ behavior: 'smooth' }); }
    });
  },

  /* ---- tab 1: session ---- */
  renderSession: function () {
    var host = $('#sessionPanel'), st = S(), s = st.session, self = this;
    if (!st.profiles.length) { host.innerHTML = '<div class="sessMeta">Сначала добавьте ребёнка во вкладке «Дети» 👧</div>'; return; }
    if (!s) {
      host.innerHTML = '<div class="sessGrid"><div style="flex:1 1 250px"><div style="font-family:var(--disp);font-size:19px;margin-bottom:6px">Занятие не идёт</div>' +
        '<div class="sessMeta">Выберите ребёнка — результаты игр попадут в журнал автоматически.</div></div>' +
        '<select class="inp" id="sessPick" aria-label="Ребёнок">' + st.profiles.map(function (p) {
          return '<option value="' + p.id + '"' + (p.id === st.currentPid ? ' selected' : '') + '>' + esc(p.avatar + ' ' + p.name) + '</option>';
        }).join('') + '</select><button class="btnP green" id="sessStart">▶ Новая сессия</button></div>';
      $('#sessStart').addEventListener('click', function () { UI.startSession($('#sessPick').value); });
      return;
    }
    var p = childById(s.pid), stars = Core.sessionStars(s), age = Core.ageFromBirth(p.birthDate, 5, Adapters.now());
    host.innerHTML = '<div class="sessGrid"><div><div class="sessTimer" id="sessTimerLive">' + UI.sessionFmt(UI.sessionElapsed()) + '</div>' +
      '<div class="sessMeta">' + (s.pausedAt ? 'на паузе ⏸' : 'идёт занятие') + '</div></div>' +
      '<div style="flex:1 1 220px"><div style="font-family:var(--disp);font-size:19px">' + esc(p.avatar + ' ' + p.name) + ', ' + age + ' ' + plural(age, ['год', 'года', 'лет']) + '</div>' +
      '<div class="sessMeta">Игр: ' + s.entries.length + ' • ⭐ ' + stars + ' • похвал: ' + (p.praises || 0) + '</div>' +
      '<div class="sessEntries">' + (s.entries.length ? s.entries.map(function (e) {
        return '<span class="entryPill">' + Core.GAMES[e.game].emoji + ' ' + Core.GAMES[e.game].name + ' <b>' + '★'.repeat(e.stars) + '</b></span>';
      }).join('') : '<span class="sessMeta">Пока пусто — сыграйте в игру 🎮</span>') + '</div></div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
      '<button class="btnG small" id="sessPause">' + (s.pausedAt ? '▶ Продолжить' : '⏸ Пауза занятия') + '</button>' +
      '<button class="btnP green small" id="sessFinish">✅ Завершить</button>' +
      '<button class="btnG danger small" id="sessCancel">Отменить</button></div>' +
      '<div class="field sessNote"><label for="sessNote">📝 Заметка к сессии</label><textarea class="inp" id="sessNote" placeholder="Наблюдения по ходу занятия…">' + esc(s.note || '') + '</textarea></div></div>';
    $('#sessPause').addEventListener('click', function () {
      Store.dispatch({ type: 'session/pause' });
      UI.refreshHeader(); self.renderSession();
      UI.toast(S().session.pausedAt ? 'Занятие на паузе ⏸' : 'Занятие продолжается ▶');
    });
    $('#sessFinish').addEventListener('click', function () { UI.finishSession(); });
    $('#sessNote').addEventListener('input', function (e) { Store.dispatch({ type: 'session/note', payload: e.target.value }); });
    var armed = false;
    $('#sessCancel').addEventListener('click', function (e) {
      if (!armed) { armed = true; e.target.textContent = 'Точно отменить?'; setTimeout(function () { armed = false; var b = $('#sessCancel'); if (b) b.textContent = 'Отменить'; }, 3000); }
      else { Store.dispatch({ type: 'session/cancel' }); UI.refreshHeader(); self.renderAll(); UI.toast('Занятие отменено'); }
    });
  },
  renderRecent: function () {
    var host = $('#recentSessions'), self = this;
    var list = S().sessions.slice().sort(function (a, b) { return new Date(b.date) - new Date(a.date); }).slice(0, 3);
    if (!list.length) { host.innerHTML = ''; return; }
    host.innerHTML = '<div style="width:100%;font-family:var(--disp);font-size:15px;color:var(--text)">Последние 3 занятия</div>' +
      list.map(function (s) {
        var p = childById(s.pid) || { name: '—', avatar: '❔' };
        return '<div class="recentCard"><h4>' + p.avatar + ' ' + esc(p.name) + ' • ' + new Date(s.date).toLocaleDateString('ru-RU') + '</h4>' +
          '<p>' + s.minutes + ' мин • ⭐ ' + Core.sessionStars(s) + ' • ' + s.entries.length + ' игр<br>' + esc((s.note || '').slice(0, 70) || 'Без заметки') + '</p>' +
          '<button class="btnG small" data-open="' + s.id + '">Открыть</button></div>';
      }).join('');
    host.querySelectorAll('[data-open]').forEach(function (b) {
      b.addEventListener('click', function () { self.sessionDetail(S().sessions.filter(function (x) { return x.id === b.dataset.open; })[0]); });
    });
  },

  /* ---- tab 2: schedule ---- */
  weekStart: function (offset) {
    var d = new Date(); d.setHours(0, 0, 0, 0);
    var wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd + offset * 7);
    return d;
  },
  schedView: null, /* 'grid' | 'list'; определяется автоматически при первом рендере */
  schedViewIs: function () {
    if (!this.schedView) this.schedView = matchMedia('(max-width: 900px)').matches ? 'list' : 'grid';
    return this.schedView;
  },
  setSchedView: function (v) { this.schedView = v; this.renderSchedule(); },
  renderSchedule: function () {
    var ws = this.weekStart(this.weekOffset), days = [], i, self = this;
    for (i = 0; i < 7; i++) { var d = new Date(ws); d.setDate(ws.getDate() + i); days.push(d); }
    $('#schedLabel').textContent = days[0].toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' }) + ' — ' + days[6].toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' });
    var view = this.schedViewIs();
    var grid = $('#schedGrid'), list = $('#schedList');
    grid.style.display = view === 'grid' ? '' : 'none';
    list.style.display = view === 'list' ? '' : 'none';
    $$('.schedViewBtn').forEach(function (b) {
      var on = b.dataset.view === view;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    if (view === 'grid') { this.renderScheduleGrid(ws, days); } else { this.renderScheduleList(ws, days); }
  },
  renderScheduleGrid: function (ws, days) {
    var today = isoDay(Adapters.now()), grid = $('#schedGrid'), self = this;
    grid.innerHTML = '<div class="hh"></div>' + days.map(function (d) {
      return '<div class="hh' + (isoDay(d) === today ? ' today' : '') + '">' + d.toLocaleDateString('ru-RU', { weekday: 'short' }) + '<br>' + d.getDate() + '</div>';
    }).join('');
    for (var h = 9; h < 18; h++) {
      for (var m = 0; m < 60; m += 30) {
        var start = String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
        grid.insertAdjacentHTML('beforeend', '<div class="tt">' + start + '</div>');
        days.forEach(function (d) {
          var iso = isoDay(d);
          var ap = S().schedule.filter(function (a) { return a.date === iso && a.start === start; })[0];
          var b = document.createElement('button');
          b.className = 'slot' + (ap ? ' busy' : '') + (ap && ap.done ? ' done' : '');
          if (ap) {
            var p = childById(ap.pid) || { name: '?', avatar: '❔', color: '#0E7DC2' };
            b.style.setProperty('--kc', p.color);
            b.innerHTML = '<span>' + p.avatar + ' ' + esc(p.name) + '</span><span>' + ap.duration + 'м' + (ap.done ? ' ✅' : '') + '</span>';
            b.addEventListener('click', function () { self.appointmentDrawer(ap); });
          } else {
            b.textContent = '＋';
            b.addEventListener('click', function () { self.appointmentDrawer(null, iso, start); });
          }
          grid.appendChild(b);
        });
      }
    }
  },
  /* список: только дни с записями — пустые не показываем вовсе */
  renderScheduleList: function (ws, days) {
    var today = isoDay(Adapters.now()), self = this;
    var list = $('#schedList'); list.innerHTML = '';
    var any = false;
    days.forEach(function (d) {
      var iso = isoDay(d), items = S().schedule.filter(function (a) { return a.date === iso; }).sort(function (a, b) { return a.start.localeCompare(b.start); });
      if (!items.length) return; /* пустой день — пропускаем */
      any = true;
      var card = document.createElement('div'); card.className = 'schedDay';
      card.innerHTML = '<h4>' + d.toLocaleDateString('ru-RU', { weekday: 'long', day: '2-digit', month: 'long' }) + (iso === today ? ' • сегодня' : '') + '</h4>' +
        items.map(function (a) {
          var p = childById(a.pid) || { name: '?', avatar: '❔', color: '#0E7DC2' };
          return '<div class="schedItem" style="--kc:' + p.color + '"><b>' + a.start + '</b> ' + p.avatar + ' ' + esc(p.name) + ' • ' + a.duration + ' мин ' + (a.done ? '✅' : '') +
            '<button class="btnG small" data-ap="' + a.id + '" style="margin-left:auto">Открыть</button></div>';
        }).join('') +
        '<button class="btnG small" data-add="' + iso + '" style="margin-top:8px">＋ Записать</button>';
      list.appendChild(card);
    });
    if (!any) {
      var card = document.createElement('div'); card.className = 'schedDay';
      card.innerHTML = '<h4>На этой неделе записей нет</h4><button class="btnG small" data-add="' + isoDay(Adapters.now()) + '" style="margin-top:8px">＋ Записать</button>';
      list.appendChild(card);
    }
    list.querySelectorAll('[data-ap]').forEach(function (b) {
      b.addEventListener('click', function () { self.appointmentDrawer(S().schedule.filter(function (a) { return a.id === b.dataset.ap; })[0]); });
    });
    list.querySelectorAll('[data-add]').forEach(function (b) {
      b.addEventListener('click', function () { self.appointmentDrawer(null, b.dataset.add, '10:00'); });
    });
  },
  appointmentDrawer: function (ap, date, start) {
    var st = S(), self = this;
    if (!st.profiles.length) { UI.toast('Сначала добавьте ребёнка 👧'); return; }
    var isNew = !ap;
    var data = ap ? Object.assign({}, ap) : { pid: st.currentPid || st.profiles[0].id, date: date || isoDay(Adapters.now()), start: start || '10:00', duration: 30, note: '', done: false };
    var times = '';
    for (var h = 9; h < 18; h++) for (var m = 0; m < 60; m += 30) {
      var t = String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
      times += '<option' + (t === data.start ? ' selected' : '') + '>' + t + '</option>';
    }
    UI.drawer.open(isNew ? 'Записать ребёнка' : 'Запись занятия',
      '<p class="lead">Расписание хранится локально. Отметка «проведено» создаёт запись в журнале.</p>' +
      '<div class="field"><label for="apPid">Ребёнок</label><select class="inp" id="apPid">' + st.profiles.map(function (p) {
        return '<option value="' + p.id + '"' + (p.id === data.pid ? ' selected' : '') + '>' + esc(p.avatar + ' ' + p.name) + '</option>';
      }).join('') + '</select></div>' +
      '<div class="field"><label for="apDate">Дата</label><input class="inp" id="apDate" type="date" value="' + data.date + '"></div>' +
      '<div class="field"><label for="apStart">Время</label><select class="inp" id="apStart">' + times + '</select></div>' +
      '<div class="field"><label for="apDur">Длительность: <span id="apDurVal">' + data.duration + '</span> мин</label><input type="range" id="apDur" min="15" max="90" step="15" value="' + data.duration + '" style="width:100%"></div>' +
      '<div class="field"><label for="apNote">Заметка</label><textarea class="inp" id="apNote" placeholder="Тема занятия…">' + esc(data.note) + '</textarea></div>' +
      '<div class="dActions"><button class="btnP green" id="apSave">💾 Сохранить</button>' +
      (isNew ? '' : '<button class="btnP sky" id="apDone">✅ Проведено</button><button class="btnG danger" id="apDel">🗑 Удалить</button>') +
      '<button class="btnG" id="apCancel">Отмена</button></div>',
      function () {
        $('#apDur').addEventListener('input', function (e) { $('#apDurVal').textContent = e.target.value; });
        $('#apCancel').addEventListener('click', function () { UI.drawer.close(); });
        $('#apSave').addEventListener('click', function () {
          var rec = { pid: $('#apPid').value, date: $('#apDate').value, start: $('#apStart').value, duration: +$('#apDur').value, note: $('#apNote').value.trim(), done: data.done };
          if (isNew) Store.dispatch({ type: 'schedule/add', payload: Object.assign({ id: uid() }, rec) });
          else Store.dispatch({ type: 'schedule/update', payload: { id: ap.id, patch: rec } });
          UI.drawer.close(); self.renderSchedule(); AudioFX.success(); UI.toast('Запись сохранена 🗓');
        });
        if (!isNew) {
          $('#apDone').addEventListener('click', function () {
            Store.dispatch({ type: 'schedule/update', payload: { id: ap.id, patch: { done: true } } });
            Store.dispatch({ type: 'sessions/add', payload: { id: uid(), pid: ap.pid, date: new Date(ap.date + 'T' + ap.start + ':00').toISOString(), minutes: ap.duration, entries: [], note: ap.note || 'Занятие по расписанию' } });
            UI.drawer.close(); self.renderAll();
            UI.toast('Отмечено проведённым ✅ Запись добавлена в журнал');
            praise('round', { text: 'Занятие проведено!' });
          });
          $('#apDel').addEventListener('click', function () {
            var i = S().schedule.indexOf(ap);
            Store.dispatch({ type: 'schedule/remove', payload: ap.id });
            UI.drawer.close(); self.renderSchedule();
            UI.toast('Запись удалена', { label: 'Отменить', fn: function () { Store.dispatch({ type: 'schedule/restore', payload: { index: i, item: ap } }); self.renderSchedule(); UI.toast('Восстановлено ✅'); } });
          });
        }
      });
  },

  /* ---- tab 3: kids ---- */
  renderKids: function () {
    var grid = $('#kidGrid'), st = S(), self = this, now = Adapters.now();
    grid.innerHTML = '';
    st.profiles.forEach(function (p, idx) {
      var age = Core.ageFromBirth(p.birthDate, 5, now);
      var days = Core.lastVisitDays(st, p.id, now);
      var last = days === null ? 'ещё не занимался(ась)' : days === 1 ? 'был(а) вчера' : 'был(а) ' + days + ' ' + plural(days, ['день', 'дня', 'дней']) + ' назад';
      var d = document.createElement('div');
      d.className = 'kidCard' + (p.id === st.currentPid ? ' current' : '');
      d.style.setProperty('--kc', p.color); d.style.animationDelay = (idx * .04) + 's';
      d.innerHTML =
        '<div class="kidTop">' +
          '<div class="kidAva">' + p.avatar + '</div>' +
          '<div class="kidInfo">' +
            '<h3>' + esc(p.name) + '</h3>' +
            '<span>' + age + ' ' + plural(age, ['год', 'года', 'лет']) + '</span>' +
            '<div class="kidStatus">' + (days === 0 ? '🟢 Был(а) сегодня' : '🕐 ' + last) + '</div>' +
          '</div>' +
          '<button class="iconSm" data-act="edit" aria-label="Редактировать">✏️</button>' +
        '</div>' +
        '<div class="kidStatsRow">' +
          '<div class="statBlock"><b>⭐ ' + Core.bankTotal(p) + '</b><small>звёзд</small></div>' +
          '<div class="statBlock"><b>🔥 ' + ((p.daily && p.daily.current) || 0) + '</b><small>серия</small></div>' +
        '</div>' +
        '<div class="kidTags">' +
          (p.targetSounds.length ? p.targetSounds.map(function (s) { return '<span class="tag">[' + esc(s) + ']</span>'; }).join('') : '<span class="tag muted">Звуки не выбраны</span>') +
        '</div>' +
        '<div class="kidActions">' +
          '<button class="btnP green full" data-act="session">▶ Начать занятие</button>' +
        '</div>';
      d.querySelector('[data-act=session]').addEventListener('click', function () {
        if (S().session) { UI.toast('Сначала завершите текущее занятие ⏱'); return; }
        self.switchChild(p, function () { UI.startSession(p.id); });
      });
      d.querySelector('[data-act=edit]').addEventListener('click', function () { self.profileForm(p); });
      grid.appendChild(d);
    });
    var add = document.createElement('button'); add.className = 'addCard'; add.innerHTML = '<b>＋</b>Добавить ребёнка';
    add.addEventListener('click', function () { self.profileForm(null); });
    grid.appendChild(add);
  },
  switchChild: function (p, after) {
    if (S().currentPid === p.id) { if (after) after(); return; }
    var targets = [$('#gameGrid'), $('#kidGrid'), $('#shelfRow'), $('#childChip')], self = this;
    targets.forEach(function (t) { if (t) t.classList.add('switching'); });
    setTimeout(function () {
      Store.dispatch({ type: 'child/select', payload: p.id });
      UI.refreshHeader(); UI.renderGrid(); self.renderAll();
      targets.forEach(function (t) { if (t) t.classList.remove('switching'); });
      AudioFX.chime(); UI.toast('Играем за ' + p.name);
      KeshaVoice.say('welcome.back', { fallbackText: 'Привет, ' + p.name + '!' });
      praise('round', { text: 'Привет, ' + p.name + '!' });
      if (after) after();
    }, 200);
  },
  profileForm: function (p) {
    var isNew = !p, self = this, now = Adapters.now();
    var data = p ? Object.assign({}, p, { targetSounds: p.targetSounds.slice() })
      : { name: '', birthDate: '', avatar: '🦜', targetSounds: [], specialistNote: '', homework: '', favoriteReward: null, color: '#FF7A1A' };
    if (!data.birthDate && p) data.birthDate = isoDay(now - Core.ageFromBirth(null, 5, now) * YEAR_MS);
    UI.drawer.open(isNew ? 'Новый ребёнок' : 'Профиль: ' + p.name,
      '<p class="lead">Данные хранятся только в этом браузере.</p>' +
      '<div class="field"><label for="pName">Имя *</label><input class="inp" id="pName" type="text" maxlength="20" value="' + esc(data.name) + '" placeholder="Например, Мила"></div>' +
      '<div class="field"><label for="pBirth">Дата рождения → возраст: <span id="pAgeVal">' + (data.birthDate ? Core.ageFromBirth(data.birthDate, 5, now) : '—') + '</span></label><input class="inp" id="pBirth" type="date" max="' + isoDay(now) + '" value="' + esc(data.birthDate || '') + '"></div>' +
      '<div class="field"><label>Аватар (16 вариантов)</label><div class="pickRow" id="pAva">' + Core.AVATARS.map(function (a) { return '<button class="pick' + (a === data.avatar ? ' on' : '') + '" data-a="' + a + '">' + a + '</button>'; }).join('') + '</div></div>' +
      '<div class="field"><label>Цвет карточки</label><div class="pickRow" id="pColor">' + Core.COLORS.map(function (c) { return '<button class="pick' + (c === data.color ? ' on' : '') + '" data-c="' + c + '" style="background:' + c + '" aria-label="цвет ' + c + '"></button>'; }).join('') + '</div></div>' +
      '<div class="field"><label>Целевые звуки</label><div class="pickRow" id="pSnd"></div>' +
      '<div id="pCustomWrap" hidden style="margin-top:8px;display:flex;gap:8px"><input class="inp" id="pCustom" type="text" maxlength="3" placeholder="свой звук" style="flex:1"><button class="btnP small" id="pCustomAdd">＋</button></div></div>' +
      '<div class="field"><label for="pHw">📝 Домашнее задание</label><textarea class="inp" id="pHw" maxlength="240" placeholder="Что делать дома между занятиями…">' + esc(data.homework || '') + '</textarea></div>' +
      '<div class="field"><label>Любимая награда 👑</label><div class="pickRow" id="pFav">' + Achievements.catalog.map(function (a) { return '<button class="pick' + (a.id === data.favoriteReward ? ' on' : '') + '" data-f="' + a.id + '" title="' + esc(a.name) + '">' + a.emoji + '</button>'; }).join('') + '</div></div>' +
      '<div class="field"><label for="pNote">Заметка специалиста</label><textarea class="inp" id="pNote" maxlength="240" placeholder="Над чем работаем, что хвалить…">' + esc(data.specialistNote) + '</textarea></div>' +
      '<p class="err" id="pErr"></p>' +
      '<div class="dActions"><button class="btnP" id="pSave">💾 Сохранить</button>' +
      (isNew ? '' : '<button class="btnP berry" id="pGift">🎁 Подарить достижение</button><button class="btnG" id="pExport">📦 Экспорт профиля</button><button class="btnG danger" id="pDel">🗑 Удалить</button>') +
      '<button class="btnG" id="pCancel">Отмена</button></div>',
      function () {
        var avatar = data.avatar, color = data.color, fav = data.favoriteReward, sounds = data.targetSounds.slice();
        function renderSnd() {
          var box = $('#pSnd'); box.innerHTML = '';
          Core.SOUNDS.concat(sounds.filter(function (s) { return Core.SOUNDS.indexOf(s) < 0; })).forEach(function (s) {
            var b = document.createElement('button');
            b.className = 'pickS' + (sounds.indexOf(s) >= 0 ? ' on' : ''); b.textContent = '[' + s + ']';
            b.addEventListener('click', function () {
              sounds = sounds.indexOf(s) >= 0 ? sounds.filter(function (x) { return x !== s; }) : sounds.concat([s]);
              AudioFX.click(); renderSnd();
            });
            box.appendChild(b);
          });
          var add = document.createElement('button'); add.className = 'pickS add'; add.textContent = '＋ свой';
          add.addEventListener('click', function () { $('#pCustomWrap').hidden = false; $('#pCustom').focus(); });
          box.appendChild(add);
        }
        renderSnd();
        $('#pCustomAdd').addEventListener('click', function () {
          var v = $('#pCustom').value.trim().toUpperCase().slice(0, 3);
          if (v && sounds.indexOf(v) < 0) { sounds.push(v); renderSnd(); AudioFX.click(); }
          $('#pCustom').value = ''; $('#pCustomWrap').hidden = true;
        });
        $('#pCustom').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); $('#pCustomAdd').click(); } });
        $('#pBirth').addEventListener('change', function (e) { $('#pAgeVal').textContent = e.target.value ? Core.ageFromBirth(e.target.value, 5, Adapters.now()) : '—'; });
        $('#pAva').addEventListener('click', function (e) { var b = e.target.closest('[data-a]'); if (!b) return; avatar = b.dataset.a; $$('#pAva .pick').forEach(function (x) { x.classList.toggle('on', x === b); }); AudioFX.click(); });
        $('#pColor').addEventListener('click', function (e) { var b = e.target.closest('[data-c]'); if (!b) return; color = b.dataset.c; $$('#pColor .pick').forEach(function (x) { x.classList.toggle('on', x === b); }); AudioFX.click(); });
        $('#pFav').addEventListener('click', function (e) { var b = e.target.closest('[data-f]'); if (!b) return; fav = fav === b.dataset.f ? null : b.dataset.f; $$('#pFav .pick').forEach(function (x) { x.classList.toggle('on', x.dataset.f === fav); }); AudioFX.click(); });
        $('#pCancel').addEventListener('click', function () { UI.drawer.close(); });
        $('#pSave').addEventListener('click', function () {
          var name = $('#pName').value.trim();
          if (name.length < 2) { $('#pErr').textContent = 'Введите имя (минимум 2 буквы)'; $('#pName').focus(); return; }
          var patch = {
            name: name, birthDate: $('#pBirth').value || null, avatar: avatar, targetSounds: sounds,
            specialistNote: $('#pNote').value.trim(), homework: $('#pHw').value.trim(), favoriteReward: fav, color: color
          };
          if (isNew) {
            var np = Core.normalizeProfile(Object.assign({ id: uid(), createdAt: new Date().toISOString() }, patch), Adapters.now());
            Store.dispatch({ type: 'child/add', payload: np });
          } else Store.dispatch({ type: 'child/update', payload: { id: p.id, patch: patch } });
          UI.drawer.close(); UI.refreshHeader(); UI.renderGrid(); self.renderAll(); AudioFX.success();
          UI.toast(isNew ? 'Профиль создан: ' + name + ' ' + avatar : 'Профиль обновлён ✅');
        });
        if (!isNew) {
          $('#pGift').addEventListener('click', function () { UI.drawer.close(); self.giftDrawer(p); });
          $('#pExport').addEventListener('click', function () {
            var payload = { profile: p, sessions: S().sessions.filter(function (s) { return s.pid === p.id; }), goals: S().goals.filter(function (g) { return g.pid === p.id; }) };
            UI.download('kesha-' + p.name + '-' + isoDay(Adapters.now()) + '.json', JSON.stringify(payload, null, 2), 'application/json');
            UI.toast('Профиль выгружен 📦');
          });
          $('#pDel').addEventListener('click', function () { UI.drawer.close(); self.deleteProfile(p); });
        }
      }, { wide: true }); /* панель добавления/редактирования ребёнка — шире остальных */
  },
  giftDrawer: function (p) {
    var self = this;
    UI.drawer.open('Подарить достижение: ' + p.name,
      '<p class="lead">Ручная выдача награды специалистом — с комментарием в истории.</p>' +
      '<div class="field"><label>Достижение</label><div class="pickRow" id="gPick">' + Achievements.catalog.map(function (a) {
        return '<button class="pick' + (p.achievements.indexOf(a.id) >= 0 ? ' on' : '') + '" data-g="' + a.id + '" title="' + esc(a.name) + '">' + a.emoji + '</button>';
      }).join('') + '</div></div>' +
      '<div class="field"><label for="gComment">Комментарий</label><textarea class="inp" id="gComment" placeholder="За старание на занятии…"></textarea></div>' +
      '<div class="dActions"><button class="btnP berry" id="gGive">🎁 Подарить</button><button class="btnG" id="gCancel">Отмена</button></div>',
      function () {
        var sel = null;
        $('#gPick').addEventListener('click', function (e) {
          var b = e.target.closest('[data-g]'); if (!b) return;
          sel = b.dataset.g; $$('#gPick .pick').forEach(function (x) { x.classList.toggle('on', x === b); }); AudioFX.click();
        });
        $('#gCancel').addEventListener('click', function () { UI.drawer.close(); });
        $('#gGive').addEventListener('click', function () {
          if (!sel) { UI.toast('Выберите достижение 🏆'); return; }
          Achievements.grantManual(p.id, sel, $('#gComment').value.trim());
          UI.drawer.close(); UI.refreshHeader(); self.renderAll();
          UI.confetti.feathers(12);
          praise('perfect', { text: p.name + ', награда твоя!' });
        });
      });
  },
  deleteProfile: function (p) {
    var self = this;
    UI.drawer.open('Удалить профиль?',
      '<p class="lead">Профиль «' + esc(p.name) + '», его занятия, цели и записи расписания будут удалены. Можно отменить сразу после удаления.</p>' +
      '<div class="field"><label for="delName">Введи имя «' + esc(p.name) + '» для подтверждения</label><input class="inp" id="delName" type="text" autocomplete="off" placeholder="' + esc(p.name) + '"></div>' +
      '<div class="dActions"><button class="btnP red" id="delGo" disabled>🗑 Удалить</button><button class="btnG" id="delCancel">Отмена</button></div>',
      function () {
        var inp = $('#delName'), go = $('#delGo');
        inp.addEventListener('input', function () { go.disabled = inp.value.trim() !== p.name; });
        $('#delCancel').addEventListener('click', function () { UI.drawer.close(); });
        go.addEventListener('click', function () {
          if (inp.value.trim() !== p.name) return;
          UI.drawer.close();
          var st = S(), idx = st.profiles.indexOf(p);
          var backup = {
            index: idx, profile: p,
            sessions: st.sessions.filter(function (s) { return s.pid === p.id; }),
            goals: st.goals.filter(function (g) { return g.pid === p.id; }),
            schedule: st.schedule.filter(function (a) { return a.pid === p.id; })
          };
          Store.dispatch({ type: 'child/remove', payload: p.id });
          UI.refreshHeader(); UI.renderGrid(); self.renderAll(); AudioFX.wrong(); UI.mascot.pose('sad');
          if (!S().profiles.length) UI.onboard.open();
          UI.toast('Профиль «' + p.name + '» удалён', {
            label: 'Отменить', fn: function () {
              Store.dispatch({ type: 'child/restore', payload: backup });
              UI.onboard.close(); UI.refreshHeader(); UI.renderGrid(); self.renderAll(); UI.toast('Восстановлено ✅');
            }
          });
        });
      });
  },

  /* ---- tab 4: journal ---- */
  renderJournal: function () {
    var st = S(), self = this, f = this.filters;
    var sel = $('#jFilter');
    sel.innerHTML = '<option value="all">Все дети</option>' + st.profiles.map(function (p) { return '<option value="' + p.id + '">' + esc(p.avatar + ' ' + p.name) + '</option>'; }).join('');
    sel.value = st.profiles.some(function (p) { return p.id === f.pid; }) ? f.pid : 'all'; f.pid = sel.value;
    var chips = $('#jGames'); chips.innerHTML = '';
    Core.GAME_KEYS.forEach(function (k) {
      var b = document.createElement('button');
      b.className = 'fchip' + (f.games.indexOf(k) >= 0 ? ' on' : '');
      b.textContent = Core.GAMES[k].emoji + ' ' + Core.GAMES[k].name;
      b.addEventListener('click', function () {
        f.games = f.games.indexOf(k) >= 0 ? f.games.filter(function (x) { return x !== k; }) : f.games.concat([k]);
        AudioFX.click(); self.renderJournal();
      });
      chips.appendChild(b);
    });
    var cols = st.settings.journalCols, list = Core.filterSessions(st, f, Adapters.now()), host = $('#jList');
    host.innerHTML = '';
    $('#jCount').textContent = list.length + ' из ' + st.sessions.length + ' записей';
    $('#printTitle').textContent = 'Журнал занятий — ' + st.settings.specialist.cabinetName;
    $('#printMeta').textContent = 'Специалист: ' + st.settings.specialist.name + ' • распечатано ' + new Date().toLocaleString('ru-RU') + ' • записей: ' + list.length;
    if (!list.length) { host.innerHTML = '<div class="empty"><b>📒</b>Записей не найдено. Измените фильтры или проведите занятие.</div>'; return; }
    list.forEach(function (s) {
      var p = childById(s.pid) || { name: 'Удалённый профиль', avatar: '❔' }, stars = Core.sessionStars(s), dt = new Date(s.date);
      var row = document.createElement('div'); row.className = 'jRow';
      row.innerHTML = (cols.date ? '<div class="jDate">' + dt.toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' }) + '<small>' + dt.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) + ' • ' + s.minutes + ' мин</small></div>' : '') +
        (cols.kid ? '<div class="jKid">' + p.avatar + ' ' + esc(p.name) + '</div>' : '') +
        (cols.games ? '<div class="jGames">' + (s.entries.map(function (e) { return '<span>' + Core.GAMES[e.game].emoji + ' ' + '★'.repeat(e.stars) + '</span>'; }).join('') || '<span>без игр</span>') + '</div>' : '') +
        (cols.stars ? '<div class="jStars">⭐ ' + stars + '</div>' : '') +
        (cols.note ? '<div class="jNote">' + esc(s.note || '') + '</div>' : '') +
        '<div class="jBtns"><button class="iconSm" data-a="open" aria-label="Открыть">👁</button><button class="iconSm del" data-a="del" aria-label="Удалить">🗑</button></div>';
      row.addEventListener('click', function (e) { if (e.target.closest('.jBtns')) return; self.sessionDetail(s); });
      row.querySelector('[data-a=open]').addEventListener('click', function () { self.sessionDetail(s); });
      row.querySelector('[data-a=del]').addEventListener('click', function () {
        var i = S().sessions.indexOf(s);
        Store.dispatch({ type: 'sessions/remove', payload: s.id });
        self.renderAll(); AudioFX.wrong();
        UI.toast('Запись удалена', { label: 'Отменить', fn: function () { Store.dispatch({ type: 'sessions/restore', payload: { index: i, session: s } }); self.renderAll(); UI.toast('Восстановлено ✅'); } });
      });
      host.appendChild(row);
    });
  },
  sessionDetail: function (s) {
    if (!s) return;
    var self = this, p = childById(s.pid) || { name: 'Профиль удалён', avatar: '❔' }, stars = Core.sessionStars(s);
    UI.drawer.open('Занятие • ' + new Date(s.date).toLocaleDateString('ru-RU'),
      '<p class="lead">' + esc(p.avatar + ' ' + p.name) + ' • ' + s.minutes + ' мин • ⭐ ' + stars + '</p>' +
      '<div class="detailList">' + (s.entries.map(function (e, i) {
        return '<div class="detailItem"><h4>' + Core.GAMES[e.game].emoji + ' ' + Core.GAMES[e.game].name +
          '<span><select class="inp" data-star="' + i + '" style="min-height:40px;padding:6px 10px;font-size:13px">' +
          [1, 2, 3].map(function (v) { return '<option value="' + v + '"' + (v === e.stars ? ' selected' : '') + '>' + '★'.repeat(v) + '</option>'; }).join('') +
          '</select></span></h4><ul>' + e.info.map(function (x) { return '<li>• ' + esc(x) + '</li>'; }).join('') + '</ul></div>';
      }).join('') || '<div class="detailItem"><h4>Игр не было</h4></div>') + '</div>' +
      '<div class="field"><label for="edMin">Длительность: <span id="edMinVal">' + s.minutes + '</span> мин</label><input type="range" id="edMin" min="1" max="120" step="1" value="' + s.minutes + '" style="width:100%"></div>' +
      '<div class="field"><label for="edNote">Заметка</label><textarea class="inp" id="edNote">' + esc(s.note || '') + '</textarea></div>' +
      '<div class="dActions"><button class="btnP green" id="edSave">💾 Сохранить</button><button class="btnP sky" id="edRepeat">▶ Повторить игры</button><button class="btnG" id="edClose">Закрыть</button></div>',
      function () {
        $('#edMin').addEventListener('input', function (e) { $('#edMinVal').textContent = e.target.value; });
        $('#edClose').addEventListener('click', function () { UI.drawer.close(); });
        $('#edSave').addEventListener('click', function () {
          var entries = s.entries.map(function (e, i) {
            var sel2 = document.querySelector('#dPanel [data-star="' + i + '"]');
            return Object.assign({}, e, { stars: sel2 ? +sel2.value : e.stars });
          });
          Store.dispatch({ type: 'sessions/update', payload: { id: s.id, patch: { minutes: +$('#edMin').value, note: $('#edNote').value.trim(), entries: entries } } });
          UI.drawer.close(); self.renderAll(); AudioFX.success(); UI.toast('Запись обновлена ✅');
        });
        $('#edRepeat').addEventListener('click', function () {
          if (childById(s.pid)) {
            Store.dispatch({ type: 'child/select', payload: s.pid }); UI.refreshHeader();
            if (!S().session) UI.startSession(s.pid);
          }
          UI.drawer.close(); Screens.openGame(s.entries[0] ? s.entries[0].game : 'ship');
        });
      });
  },

  /* ---- tab 5: progress ---- */
  renderProgress: function () {
    var st = S(), self = this, sel = $('#progChild');
    sel.innerHTML = '<option value="all">Все дети</option>' + st.profiles.map(function (p) { return '<option value="' + p.id + '">' + esc(p.avatar + ' ' + p.name) + '</option>'; }).join('');
    sel.value = st.profiles.some(function (p) { return p.id === self.prog.pid; }) ? self.prog.pid : 'all';
    this.prog.pid = sel.value;
    $('#progMetric').value = this.prog.metric; $('#progPeriod').value = this.prog.period;
    var list = Core.filterSessions(st, { pid: this.prog.pid, period: this.prog.period }, Adapters.now())
      .sort(function (a, b) { return new Date(a.date) - new Date(b.date); });
    var mName = { stars: 'звёзды', minutes: 'минуты', games: 'число игр' }[this.prog.metric];
    var whoName = this.prog.pid === 'all' ? 'Все дети' : (childById(this.prog.pid) || {}).name;
    $('#chartWho').textContent = whoName + ' • ' + mName + ' • ' + (this.prog.period === 'all' ? 'всё время' : this.prog.period + ' дней');
    var host = $('#chartHost');
    if (!list.length) {
      /* живая заглушка вместо пустого SVG: Кеша зовёт на первое занятие */
      host.innerHTML =
        '<div class="empty kesaEmpty"><span class="kesaEmptyAva" aria-hidden="true">🦜</span>' +
        '<b>Кеша ждет твоего первого занятия!</b>' +
        '<p>Проведи занятие — и здесь появится график прогресса.</p>' +
        '<button class="btnP green" id="progStartBtn">▶ Начать занятие</button></div>';
      $('#heatHost').innerHTML = '';
      var btn = document.getElementById('progStartBtn');
      if (btn) btn.addEventListener('click', function () {
        if (self.prog.pid !== 'all') { UI.startSession(self.prog.pid); return; }
        if (st.profiles.length === 1) { UI.startSession(st.profiles[0].id); return; }
        UI.toast('Выберите ребёнка во вкладке «Дети» 👧');
      });
      return;
    }
    var W = 780, H = 290, L = 46, R = 16, T = 22, B = 52, pw = W - L - R, ph = H - T - B;
    var pats = ['<path d="M0 8 L8 0" stroke="rgba(255,255,255,.55)" stroke-width="3"/>', '<circle cx="4" cy="4" r="1.7" fill="rgba(255,255,255,.6)"/>', '<path d="M0 0 L8 8 M8 0 L0 8" stroke="rgba(255,255,255,.45)" stroke-width="1.6"/>', '<path d="M0 4 H8" stroke="rgba(255,255,255,.5)" stroke-width="2.4"/>', '<path d="M4 0 V8" stroke="rgba(255,255,255,.5)" stroke-width="2.4"/>', '<circle cx="2" cy="2" r="1.2" fill="rgba(255,255,255,.7)"/><circle cx="6" cy="6" r="1.2" fill="rgba(255,255,255,.7)"/>', '<path d="M0 2 H8 M0 6 H8" stroke="rgba(255,255,255,.4)" stroke-width="1.4"/>'];
    var series, groups, metric = this.prog.metric;
    if (this.prog.pid === 'all') {
      series = st.profiles.map(function (p) { return { key: p.id, label: p.avatar + ' ' + p.name, color: p.color }; });
      groups = list.slice(-8).map(function (s) {
        return { label: new Date(s.date).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' }), sub: s.minutes + 'м',
          values: series.map(function (se) { return s.pid === se.key ? Core.metricValue(s, metric) : 0; }) };
      });
    } else if (metric === 'stars') {
      series = Core.GAME_KEYS.map(function (k) { return { key: k, label: Core.GAMES[k].emoji + ' ' + Core.GAMES[k].name, color: Core.GAMES[k].color }; });
      groups = list.slice(-8).map(function (s) {
        return { label: new Date(s.date).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' }), sub: s.minutes + 'м',
          values: series.map(function (se) {
            var e = s.entries.filter(function (x) { return x.game === se.key; });
            return e.length ? Math.max.apply(null, e.map(function (x) { return x.stars; })) : 0;
          }) };
      });
    } else {
      var pp = childById(this.prog.pid);
      series = [{ key: 'v', label: mName, color: pp ? pp.color : '#0E7DC2' }];
      groups = list.slice(-8).map(function (s) { return { label: new Date(s.date).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' }), sub: '', values: [Core.metricValue(s, metric)] }; });
    }
    var maxV = 3;
    groups.forEach(function (g) { g.values.forEach(function (v) { if (v > maxV) maxV = v; }); });
    var gw = pw / groups.length, bw = Math.min(20, (gw - 12) / series.length);
    var defs = '', bars = '', labels = '', grid = '';
    series.forEach(function (se, i) { defs += '<pattern id="pt-' + i + '" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="' + se.color + '"/>' + pats[i % 7] + '</pattern>'; });
    for (var v = 0; v <= 4; v++) {
      var val = Math.round(maxV * v / 4), y = T + ph - (v / 4) * ph;
      grid += '<line x1="' + L + '" y1="' + y + '" x2="' + (W - R) + '" y2="' + y + '" stroke="currentColor" stroke-opacity=".18" stroke-width="1.5"/>' +
        '<text x="' + (L - 8) + '" y="' + (y + 4) + '" text-anchor="end" font-size="12" font-weight="900" fill="currentColor" opacity=".7" font-family="Nunito,sans-serif">' + val + '</text>';
    }
    groups.forEach(function (g, gi) {
      var gx = L + gi * gw;
      g.values.forEach(function (v2, si) {
        var x = gx + (gw - (bw * series.length + (series.length - 1) * 2)) / 2 + si * (bw + 2), h = (v2 / maxV) * ph, y = T + ph - h;
        if (v2 > 0) {
          bars += '<rect x="' + x + '" y="' + y + '" width="' + bw + '" height="' + h + '" rx="4" fill="url(#pt-' + si + ')" stroke="rgba(0,0,0,.18)" stroke-width="1"><title>' + esc(series[si].label) + ': ' + v2 + '</title></rect>';
          labels += '<text x="' + (x + bw / 2) + '" y="' + (y - 5) + '" text-anchor="middle" font-size="10.5" font-weight="900" fill="currentColor" font-family="Nunito,sans-serif">' + v2 + '</text>';
        } else bars += '<rect x="' + x + '" y="' + (T + ph - 4) + '" width="' + bw + '" height="4" rx="2" fill="currentColor" opacity=".2"><title>' + esc(series[si].label) + ': нет данных</title></rect>';
      });
      labels += '<text x="' + (gx + gw / 2) + '" y="' + (T + ph + 20) + '" text-anchor="middle" font-size="12" font-weight="900" fill="currentColor" opacity=".8" font-family="Nunito,sans-serif">' + g.label + '</text>';
      if (g.sub) labels += '<text x="' + (gx + gw / 2) + '" y="' + (T + ph + 36) + '" text-anchor="middle" font-size="10.5" font-weight="800" fill="currentColor" opacity=".55" font-family="Nunito,sans-serif">' + g.sub + '</text>';
    });
    var totalMin = list.reduce(function (a, s) { return a + s.minutes; }, 0);
    var totalStars = list.reduce(function (a, s) { return a + Core.sessionStars(s); }, 0);
    var avg = Core.gameAverages(list);
    var praises = this.prog.pid === 'all' ? st.profiles.reduce(function (a, p) { return a + (p.praises || 0); }, 0) : ((childById(this.prog.pid) || {}).praises || 0);
    host.innerHTML = '<div class="chartBox"><svg id="progSvgEl" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="График прогресса" style="color:var(--ink)"><defs>' + defs + '</defs>' + grid + bars + labels + '</svg>' +
      '<div class="legend">' + series.map(function (se) { return '<div><i style="background:' + se.color + '"></i>' + esc(se.label) + '</div>'; }).join('') + '</div>' +
      '<div class="statRow"><div><b>' + list.length + '</b><small>занятий</small></div><div><b>' + totalMin + '</b><small>минут</small></div><div><b>' + totalStars + '</b><small>звёзд</small></div>' +
      '<div><b>' + (avg[0] ? avg[0].avg.toFixed(1) : '—') + '★</b><small>' + (avg[0] ? Core.GAMES[avg[0].key].name : 'лучшая игра') + '</small></div>' +
      '<div><b>' + praises + '</b><small>похвал</small></div></div></div>';
    this.renderHeat(list);
  },
  renderHeat: function (list) {
    var weeks = 8, now = new Date(); now.setHours(0, 0, 0, 0);
    var wd = (now.getDay() + 6) % 7, monday = new Date(now); monday.setDate(now.getDate() - wd);
    var cols = [], i;
    for (i = weeks - 1; i >= 0; i--) { var d = new Date(monday); d.setDate(monday.getDate() - i * 7); cols.push(d); }
    var counts = Core.GAME_KEYS.map(function (k) {
      return cols.map(function (ws) {
        var we = new Date(ws); we.setDate(ws.getDate() + 7);
        return list.filter(function (s) { var d2 = new Date(s.date); return d2 >= ws && d2 < we; })
          .reduce(function (a, s) { return a + s.entries.filter(function (e) { return e.game === k; }).length; }, 0);
      });
    });
    var max = 1; counts.forEach(function (row) { row.forEach(function (v) { if (v > max) max = v; }); });
    $('#heatHost').innerHTML = '<div class="chartBox" style="border-color:var(--math)"><h3 style="font-family:var(--disp);font-size:16px;margin-bottom:10px">Тепловая карта: игры × недели</h3>' +
      '<table><thead><tr><th>Игра</th>' + cols.map(function (d) { return '<th>' + d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' }) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      Core.GAME_KEYS.map(function (k, ri) {
        return '<tr><td>' + Core.GAMES[k].emoji + ' ' + Core.GAMES[k].name + '</td>' + counts[ri].map(function (v) {
          /* шкала по числу игр: 0 — серый, 1 — светло-зелёный, 2–3 — зелёный, 4+ — тёмно-зелёный */
          var bg;
          if (!v) bg = 'rgba(150,150,150,.1)';
          else if (v === 1) bg = 'rgba(76,168,24,.35)';
          else if (v <= 3) bg = 'rgba(76,168,24,.65)';
          else bg = '#4CA818';
          return '<td><i style="background:' + bg + '" title="' + Core.GAMES[k].name + ': ' + v + ' игр"></i></td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table>' +
      '<div class="legend"><div><i style="background:rgba(150,150,150,.1)"></i>не играли</div><div><i style="background:rgba(76,168,24,.35)"></i>1 игра</div><div><i style="background:rgba(76,168,24,.65)"></i>2–3 игры</div><div><i style="background:#4CA818"></i>4+ игр</div></div></div>';
  },

  /* ---- tab 6: goals ---- */
  renderGoals: function () {
    var st = S(), sel = $('#goalChild'), self = this;
    sel.innerHTML = st.profiles.map(function (p) { return '<option value="' + p.id + '">' + esc(p.avatar + ' ' + p.name) + '</option>'; }).join('') || '<option value="">нет детей</option>';
    if (!st.profiles.some(function (p) { return p.id === sel.value; })) sel.value = st.currentPid || '';
    var list = st.goals.filter(function (g) { return g.pid === sel.value; }), host = $('#goalList');
    if (!list.length) { host.innerHTML = '<div class="empty"><b>🎯</b>Целей пока нет. Добавьте первую — например, «Автоматизировать [Р] в слогах, 10 повторов».</div>'; return; }
    host.innerHTML = '';
    list.forEach(function (g) {
      var done = g.progress >= g.target, pct = clamp(g.progress / g.target * 100, 0, 100);
      var late = !done && g.deadline && new Date(g.deadline) < new Date();
      var d = document.createElement('div'); d.className = 'goalCard' + (done ? ' done' : '');
      d.innerHTML = '<div class="goalTop"><h4>' + (done ? '✅ ' : '') + esc(g.text) + '</h4>' +
        (g.sound ? '<span class="snd">[' + esc(g.sound) + ']</span>' : '') +
        '<span class="dl">' + (g.deadline ? 'до ' + new Date(g.deadline).toLocaleDateString('ru-RU') : '') + (late ? ' ⚠️ просрочено' : '') + '</span></div>' +
        '<div class="gbarWrap"><div class="gbarFill" style="width:' + pct + '%"></div></div>' +
        '<div class="goalBtns"><button class="btnG small" data-m="-1">−1</button><b>' + g.progress + ' / ' + g.target + '</b><button class="btnG small" data-m="1">+1</button>' +
        '<button class="btnG small danger" data-del="1" style="margin-left:auto">🗑</button></div>';
      d.querySelectorAll('[data-m]').forEach(function (b) {
        b.addEventListener('click', function () {
          var before = g.progress >= g.target, next = clamp(g.progress + Number(b.dataset.m), 0, g.target);
          Store.dispatch({ type: 'goals/update', payload: { id: g.id, patch: { progress: next } } });
          AudioFX.click();
          if (!before && next >= g.target) {
            UI.toast('🎯 Цель достигнута!');
            praise('perfect', { text: 'Цель достигнута!' });
            UI.confetti.feathers(12);
            Achievements.check({});
          }
          self.renderGoals();
        });
      });
      d.querySelector('[data-del]').addEventListener('click', function () {
        var i = S().goals.indexOf(g);
        Store.dispatch({ type: 'goals/remove', payload: g.id }); self.renderGoals();
        UI.toast('Цель удалена', { label: 'Отменить', fn: function () { Store.dispatch({ type: 'goals/restore', payload: { index: i, item: g } }); self.renderGoals(); } });
      });
      host.appendChild(d);
    });
  },
  goalDrawer: function () {
    var pid = $('#goalChild').value, self = this;
    if (!pid) { UI.toast('Сначала добавьте ребёнка 👧'); return; }
    UI.drawer.open('Новая цель',
      '<p class="lead">Цель на месяц. Прогресс отмечается кнопками +1 / −1.</p>' +
      '<div class="field"><label for="glText">Формулировка</label><input class="inp" id="glText" type="text" placeholder="Автоматизировать [Р] в слогах" maxlength="80"></div>' +
      '<div class="field"><label for="glSound">Звук (необязательно)</label><select class="inp" id="glSound"><option value="">—</option>' + Core.SOUNDS.map(function (s) { return '<option>' + s + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label for="glTarget">Целевое количество: <span id="glTargetVal">10</span></label><input type="range" id="glTarget" min="3" max="30" step="1" value="10" style="width:100%"></div>' +
      '<div class="field"><label for="glDeadline">Дедлайн</label><input class="inp" id="glDeadline" type="date" value="' + isoDay(Adapters.now() + 30 * DAY_MS) + '"></div>' +
      '<p class="err" id="glErr"></p><div class="dActions"><button class="btnP green" id="glSave">💾 Создать цель</button><button class="btnG" id="glCancel">Отмена</button></div>',
      function () {
        $('#glTarget').addEventListener('input', function (e) { $('#glTargetVal').textContent = e.target.value; });
        $('#glCancel').addEventListener('click', function () { UI.drawer.close(); });
        $('#glSave').addEventListener('click', function () {
          var text = $('#glText').value.trim();
          if (text.length < 3) { $('#glErr').textContent = 'Введите формулировку цели'; return; }
          Store.dispatch({ type: 'goals/add', payload: { id: uid(), pid: pid, text: text, sound: $('#glSound').value, target: +$('#glTarget').value, progress: 0, deadline: $('#glDeadline').value, done: false } });
          UI.drawer.close(); self.renderGoals(); AudioFX.success(); UI.toast('Цель создана 🎯');
        });
      });
  },

  /* ---- tab 7: achievements ---- */
  renderAchievements: function () {
    var st = S(), sel = $('#achChild'), self = this;
    sel.innerHTML = st.profiles.map(function (p) { return '<option value="' + p.id + '">' + esc(p.avatar + ' ' + p.name) + '</option>'; }).join('') || '<option value="">нет детей</option>';
    if (!st.profiles.some(function (p) { return p.id === sel.value; })) sel.value = st.currentPid || '';
    var p = childById(sel.value), grid = $('#achGrid');
    grid.innerHTML = '';
    if (!p) { $('#achStats').textContent = ''; grid.innerHTML = '<div class="empty"><b>🏆</b>Добавьте ребёнка, чтобы видеть достижения.</div>'; return; }
    $('#achStats').textContent = 'Открыто ' + p.achievements.length + ' из ' + Achievements.catalog.length + ' • ' + p.name;
    Achievements.catalog.forEach(function (a, i) {
      var on = p.achievements.indexOf(a.id) >= 0;
      var log = p.achievementLog.filter(function (l) { return l.id === a.id; })[0];
      /* свежая ачивка (получена минуту назад): блик ×3 по иконке */
      var fresh = on && log && (Adapters.now() - new Date(log.date).getTime() < 10000);
      var b = document.createElement('button');
      b.className = 'achCard' + (on ? ' on' : ' off') + (fresh ? ' fresh' : ''); b.style.animationDelay = (i * .03) + 's';
      b.innerHTML = '<span class="em">' + a.emoji + '</span><span><h4>' + esc(a.name) + '</h4><p>' + esc(a.description) + '</p>' +
        (on && log ? '<span class="dateTag">' + new Date(log.date).toLocaleDateString('ru-RU') + (log.game ? ' • ' + Core.GAMES[log.game].name : '') + (log.manual ? ' • 🎁 вручено' : '') + '</span>' : '') +
        '</span>' + (on ? '' : '<span class="lockTag">🔒</span>');
      b.addEventListener('click', function () { self.achievementDrawer(p, a); });
      grid.appendChild(b);
    });
  },
  achievementDrawer: function (p, a) {
    var logs = p.achievementLog.filter(function (l) { return l.id === a.id; });
    var on = p.achievements.indexOf(a.id) >= 0, self = this;
    UI.drawer.open(a.emoji + ' ' + a.name,
      '<p class="lead">' + esc(a.description) + '</p>' +
      '<div class="detailList">' + (logs.length ? logs.map(function (l) {
        return '<div class="detailItem"><h4>' + (l.manual ? '🎁 Вручено специалистом' : '🏅 Получено автоматически') + '</h4><ul>' +
          '<li>Дата: ' + new Date(l.date).toLocaleString('ru-RU') + '</li>' +
          (l.game ? '<li>Игра: ' + Core.GAMES[l.game].name + '</li>' : '') +
          (l.comment ? '<li>Комментарий: ' + esc(l.comment) + '</li>' : '') + '</ul></div>';
      }).join('') : '<div class="detailItem"><h4>Пока не получено</h4><ul><li>Выполните условие — Кеша вручит награду сам.</li></ul></div>') + '</div>' +
      '<div class="dActions">' + (on ? '' : '<button class="btnP berry" id="achGive">🎁 Подарить вручную</button>') + '<button class="btnG" id="achClose">Закрыть</button></div>',
      function () {
        $('#achClose').addEventListener('click', function () { UI.drawer.close(); });
        if (!on) $('#achGive').addEventListener('click', function () {
          Achievements.grantManual(p.id, a.id, 'Вручено из вкладки достижений');
          UI.drawer.close(); UI.refreshHeader(); self.renderAchievements(); self.renderKids();
          praise('perfect', { text: p.name + ', награда твоя!' });
        });
      });
  },

  /* ---- tab 8: settings ---- */
  renderSettings: function () {
    var st = S(), s = st.settings, host = $('#settingsHost'), self = this;
    var voices = Adapters.speech() ? Adapters.speech().getVoices() : [];
    var neuralNote = KeshaVoice.neuralReady === false
      ? '<div class="setHint">Нейро-файлы не найдены. Запустите <span class="codeTag">node tools/generate-audio.mjs</span> — озвучка автоматически вернётся к MP3. Сейчас работает браузерный синтез.</div>'
      : KeshaVoice.neuralReady === true ? '<div class="setHint">Нейро-озвучка готова: ' + Object.keys(KeshaVoice.manifest).length + ' фраз в манифесте, проиграно ' + KeshaVoice.played + '.</div>' : '';
    host.innerHTML =
      '<div class="setSec"><h3>👤 Аккаунт</h3>' +
      '<div class="setRow"><label for="setName">Имя специалиста</label><input class="inp" id="setName" type="text" value="' + esc(s.specialist.name) + '" maxlength="40"></div>' +
      '<div class="setRow"><label for="setCab">Название кабинета (футер и печать)</label><input class="inp" id="setCab" type="text" value="' + esc(s.specialist.cabinetName) + '" maxlength="40"></div>' +
      '<div class="setRow"><label>Аватар специалиста</label><div class="pickRow" id="setAva">' + ['👩‍⚕️', '🧑‍⚕️', '👩‍🏫', '🦜', '🌿', '⭐'].map(function (a) { return '<button class="pick' + (a === s.specialist.avatar ? ' on' : '') + '" data-a="' + a + '">' + a + '</button>'; }).join('') + '</div></div></div>' +
      '<div class="setSec"><h3>🎨 Интерфейс</h3>' +
      '<div class="setRow"><label for="setTheme">Тема</label><select class="inp" id="setTheme"><option value="jungle">Джунгли</option><option value="light">Светлая</option><option value="dark">Тёмная</option></select></div>' +
      '<div class="setRow"><label for="setCursor">Размер курсора</label><select class="inp" id="setCursor"><option value="normal">Обычный 36px</option><option value="large">Крупный 48px</option></select></div>' +
      '<div class="setRow"><label for="setMotion">Анимации</label><select class="inp" id="setMotion"><option value="full">Полные</option><option value="reduced">Уменьшенные</option></select></div>' +
      '<div class="setRow"><label>Звук</label><label class="switch"><input type="checkbox" id="setSound"' + (s.sound ? ' checked' : '') + '> включён</label></div>' +
      '<div class="setRow"><label>🎵 Фоновая музыка</label><label class="switch"><input type="checkbox" id="setMusic"' + (s.music ? ' checked' : '') + '> включена</label></div>' +
      '<div class="setRow"><label for="setVol">Громкость</label><input type="range" id="setVol" min="0" max="1" step="0.05" value="' + s.volume + '"><span class="val" id="setVolVal">' + Math.round(s.volume * 100) + '%</span></div></div>' +
      '<div class="setSec"><h3>🦜 Голос Кеши</h3>' +
      '<div class="setRow"><label>Озвучка</label><label class="switch"><input type="checkbox" id="setVoice"' + (s.voice.enabled ? ' checked' : '') + '> включена</label></div>' +
      '<div class="setRow"><label for="setEngine">Движок</label><select class="inp" id="setEngine"><option value="neural">Нейро (MP3)</option><option value="speech-synthesis">Браузерный (SpeechSynthesis)</option></select></div>' +
      '<div class="setRow"><label for="setVoiceId">Голос браузера</label><select class="inp" id="setVoiceId"><option value="">Авто (русский)</option>' + voices.map(function (v) { return '<option value="' + esc(v.voiceURI) + '"' + (v.voiceURI === s.voice.voiceId ? ' selected' : '') + '>' + esc(v.name) + ' (' + esc(v.lang) + ')</option>'; }).join('') + '</select></div>' +
      '<div class="setRow"><label for="setRate">Скорость речи</label><input type="range" id="setRate" min="0.6" max="1.2" step="0.05" value="' + s.voice.rate + '"><span class="val" id="setRateVal">' + s.voice.rate.toFixed(2) + '</span></div>' +
      '<div class="setRow"><label>Проверить голос</label><button class="btnG small" id="setVoiceTest">🔊 «Привет! Я Кеша»</button></div>' + neuralNote + '</div>' +
      '<div class="setSec"><h3>🎤 Микрофон</h3>' +
      '<div class="setRow"><label for="setSens">Чувствительность по умолчанию</label><input type="range" id="setSens" min="0.5" max="3" step="0.1" value="' + s.mic.defaultSens + '"><span class="val" id="setSensVal">' + s.mic.defaultSens.toFixed(1) + '</span></div>' +
      '<div class="setRow"><label>Калибровка при первом входе в игру</label><label class="switch"><input type="checkbox" id="setAutoCal"' + (s.mic.autoCalibrate ? ' checked' : '') + '> включена</label></div>' +
      '<div class="setRow"><label>Ветровой гейт (голос отсекается)</label><span class="val">всегда включён · полоса 2–8 кГц</span></div>' +
      '<div class="setRow"><label>Состояние</label><span class="val" id="setMicState">' + (Mic.enabled ? 'включён' : 'выключен') + '</span><button class="btnG small" id="setMicToggle">' + (Mic.enabled ? 'Выключить' : 'Включить') + '</button></div></div>' +
      '<div class="setSec"><h3>🎚 Сложность по умолчанию</h3>' +
      Core.GAME_KEYS.map(function (k) {
        return '<div class="setRow"><label for="df-' + k + '">' + Core.GAMES[k].emoji + ' ' + Core.GAMES[k].name + '</label><select class="inp setDiff" id="df-' + k + '" data-game="' + k + '"><option value="easy">Легко</option><option value="norm">Норма</option><option value="hard">Сложно</option></select></div>';
      }).join('') + '</div>' +
      '<div class="setSec"><h3>🦜 Обучение</h3>' +
      '<div class="setRow"><label for="setTut">Показывать инструкции Кеши</label><select class="inp" id="setTut"><option value="always">Всегда</option><option value="once">Один раз</option><option value="never">Никогда</option></select></div>' +
      '<div class="setRow"><label>Сбросить счётчики инструкций</label><button class="btnG small" id="setTutReset">↻ Показывать снова</button></div></div>' +
      '<div class="setSec"><h3>💾 Данные</h3>' +
      '<div class="setRow"><label>Размер базы</label><span class="val">' + DB.sizeKB(st) + ' KB</span><span class="sessMeta">' + st.profiles.length + ' детей • ' + st.sessions.length + ' занятий • ' + st.schedule.length + ' записей • ' + st.goals.length + ' целей</span></div>' +
      '<div class="setRow"><label>Резервная копия</label><button class="btnP small sky" id="dbExport">📦 Экспорт БД</button></div>' +
      '<div class="setRow"><label for="dbImport">Восстановление</label><input class="inp" id="dbImport" type="file" accept="application/json"></div>' +
      '<div class="setRow"><label>Миграция старых версий</label><button class="btnG small" id="dbMigrate">🔄 Перенести v2/v3 → v4</button></div>' +
      '<div class="setRow"><label>Полный сброс</label><button class="btnG small danger" id="dbReset">🗑 Сбросить всё</button></div></div>' +
      '<div class="setSec"><h3>🔒 Доступ</h3>' +
      '<div class="setRow"><label>PIN на кабинет</label><span class="val">' + (s.access.pinHash ? 'задан' : 'нет') + '</span><button class="btnG small" id="pinSet">' + (s.access.pinHash ? 'Изменить PIN' : 'Установить PIN') + '</button>' + (s.access.pinHash ? '<button class="btnG small danger" id="pinClear">Снять PIN</button>' : '') + '</div>' +
      '<div class="setRow"><label for="setLock">Автоблокировка через <span id="setLockVal">' + s.access.autoLockMin + '</span> мин</label><input type="range" id="setLock" min="1" max="30" step="1" value="' + s.access.autoLockMin + '"></div></div>' +
      '<div class="setSec"><h3>ℹ️ О приложении</h3>' +
      '<div class="setRow"><label>Версия</label><span class="val">' + APP.version + '</span></div>' +
      '<div class="setRow"><label>Дата сборки</label><span class="val">' + APP.build + '</span></div>' +
      '<div class="setRow"><label>Формат базы</label><span class="val">tigra-v4</span></div>' +
      '<div class="setRow"><label>Методика</label><button class="btnG small" id="aboutMethod">👩‍⚕️ Открыть методику</button></div></div>';
    $('#setTheme').value = s.theme; $('#setCursor').value = s.cursorSize; $('#setMotion').value = s.motion;
    $('#setEngine').value = s.voice.engine; $('#setTut').value = s.tutorial;
    $$('.setDiff').forEach(function (sel2) { sel2.value = s.difficulty[sel2.dataset.game]; });
    function save() { applySettings(); }
    $('#setName').addEventListener('input', function (e) { Store.dispatch({ type: 'settings/patch', payload: { specialist: { name: e.target.value } } }); save(); });
    $('#setCab').addEventListener('input', function (e) { Store.dispatch({ type: 'settings/patch', payload: { specialist: { cabinetName: e.target.value } } }); save(); });
    $('#setAva').addEventListener('click', function (e) {
      var b = e.target.closest('[data-a]'); if (!b) return;
      Store.dispatch({ type: 'settings/patch', payload: { specialist: { avatar: b.dataset.a } } });
      $$('#setAva .pick').forEach(function (x) { x.classList.toggle('on', x === b); }); save(); AudioFX.click();
    });
    $('#setTheme').addEventListener('change', function (e) { Store.dispatch({ type: 'settings/patch', payload: { theme: e.target.value } }); save(); AudioFX.click(); });
    $('#setCursor').addEventListener('change', function (e) { Store.dispatch({ type: 'settings/patch', payload: { cursorSize: e.target.value } }); save(); });
    $('#setMotion').addEventListener('change', function (e) { Store.dispatch({ type: 'settings/patch', payload: { motion: e.target.value } }); save(); });
    $('#setSound').addEventListener('change', function (e) { Store.dispatch({ type: 'settings/patch', payload: { sound: e.target.checked } }); save(); });
    $('#setMusic').addEventListener('change', function (e) { if (typeof Music !== 'undefined') Music.setOn(e.target.checked); });
    $('#setVol').addEventListener('input', function (e) {
      Store.dispatch({ type: 'settings/patch', payload: { volume: +e.target.value } });
      $('#setVolVal').textContent = Math.round(+e.target.value * 100) + '%'; save();
    });
    $('#setVoice').addEventListener('change', function (e) { Store.dispatch({ type: 'settings/patch', payload: { voice: { enabled: e.target.checked } } }); save(); });
    $('#setEngine').addEventListener('change', function (e) { Store.dispatch({ type: 'settings/patch', payload: { voice: { engine: e.target.value } } }); save(); self.renderSettings(); });
    $('#setVoiceId').addEventListener('change', function (e) { Store.dispatch({ type: 'settings/patch', payload: { voice: { voiceId: e.target.value } } }); save(); });
    $('#setRate').addEventListener('input', function (e) {
      Store.dispatch({ type: 'settings/patch', payload: { voice: { rate: +e.target.value } } });
      $('#setRateVal').textContent = (+e.target.value).toFixed(2); save();
    });
    $('#setVoiceTest').addEventListener('click', function () { KeshaVoice.say('game.welcome', { fallbackText: 'Привет! Я Кеша. Давай играть!' }); });
    $('#setSens').addEventListener('input', function (e) {
      Store.dispatch({ type: 'settings/patch', payload: { mic: { defaultSens: +e.target.value } } });
      $('#setSensVal').textContent = (+e.target.value).toFixed(1); save();
    });
    $('#setAutoCal').addEventListener('change', function (e) { Store.dispatch({ type: 'settings/patch', payload: { mic: { autoCalibrate: e.target.checked } } }); save(); });
    /* ветровой гейт теперь постоянный (js/mic.js) — переключателя нет */
    $('#setMicToggle').addEventListener('click', function () { Mic.toggle(); });
    $$('.setDiff').forEach(function (sel2) {
      sel2.addEventListener('change', function (e) {
        var patch = {}; patch[e.target.dataset.game] = e.target.value;
        Store.dispatch({ type: 'settings/patch', payload: { difficulty: patch } }); save();
        var g = GameRegistry[e.target.dataset.game];
        if (g && Screens.cur === g.id) g.restart();
      });
    });
    $('#setTut').addEventListener('change', function (e) { Store.dispatch({ type: 'settings/patch', payload: { tutorial: e.target.value } }); save(); });
    $('#setTutReset').addEventListener('click', function () {
      S().profiles.forEach(function (p) { Store.dispatch({ type: 'child/update', payload: { id: p.id, patch: { tutorialCounts: {}, listened: [] } } }); });
      UI.tutorial.shownThisRun = {}; UI.toast('Инструкции будут показаны снова 🦜');
    });
    $('#dbExport').addEventListener('click', function () {
      UI.download('tigra-backup-' + isoDay(Adapters.now()) + '.json', JSON.stringify({ v: 4, data: S() }, null, 2), 'application/json');
      AudioFX.chime(); UI.toast('Резервная копия сохранена 📦');
    });
    $('#dbImport').addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0]; if (!file) return;
      var fr = new FileReader();
      fr.onload = function () {
        var data = null;
        try { data = JSON.parse(String(fr.result)); } catch (err) { UI.toast('Файл повреждён — не JSON'); return; }
        var payload = data && data.data ? data.data : data;
        if (!payload || !payload.profiles) { UI.toast('В файле нет профилей'); return; }
        UI.drawer.open('Заменить все данные?',
          '<p class="lead">В файле: ' + payload.profiles.length + ' детей, ' + ((payload.sessions || []).length) + ' занятий. Текущие данные будут заменены полностью.</p>' +
          '<div class="dActions"><button class="btnP red" id="impGo">📥 Заменить</button><button class="btnG" id="impNo">Отмена</button></div>',
          function () {
            $('#impNo').addEventListener('click', function () { UI.drawer.close(); });
            $('#impGo').addEventListener('click', function () {
              Store.dispatch({ type: 'db/replace', payload: payload });
              UI.drawer.close(); applySettings(); UI.renderGrid(); self.renderAll();
              AudioFX.success(); UI.toast('Данные восстановлены 📥');
            });
          });
      };
      fr.readAsText(file); e.target.value = '';
    });
    $('#dbMigrate').addEventListener('click', function () {
      var res = DB.migrateLegacyNow(S());
      Store.dispatch({ type: 'db/replace', payload: res.state });
      applySettings(); UI.renderGrid(); self.renderAll();
      UI.toast('Миграция: +' + res.added.profiles + ' детей, +' + res.added.sessions + ' занятий'); AudioFX.chime();
    });
    $('#dbReset').addEventListener('click', function () {
      UI.drawer.open('Полный сброс',
        '<p class="lead">Будут удалены все дети, занятия, расписание, цели и настройки. Введите слово <b>УДАЛИТЬ</b> для подтверждения.</p>' +
        '<div class="field"><input class="inp" id="rsWord" type="text" placeholder="УДАЛИТЬ" autocomplete="off"></div>' +
        '<div class="dActions"><button class="btnP red" id="rsGo" disabled>🗑 Сбросить</button><button class="btnG" id="rsNo">Отмена</button></div>',
        function () {
          var i = $('#rsWord'), g = $('#rsGo');
          i.addEventListener('input', function () { g.disabled = i.value.trim().toUpperCase() !== 'УДАЛИТЬ'; });
          $('#rsNo').addEventListener('click', function () { UI.drawer.close(); });
          g.addEventListener('click', function () {
            Store.dispatch({ type: 'db/replace', payload: Core.seed(Adapters.now()) });
            self.unlocked = false; UI.drawer.close(); applySettings(); UI.refreshHeader(); UI.renderGrid(); self.renderAll();
            AudioFX.wrong(); UI.toast('Данные сброшены к демо-набору');
          });
        });
    });
    $('#pinSet').addEventListener('click', function () {
      UI.drawer.open('PIN кабинета',
        '<p class="lead">4 цифры. PIN хранится как SHA-256 хеш, а не открытым текстом.</p>' +
        '<div class="field"><label for="pn1">Новый PIN</label><input class="inp" id="pn1" type="password" inputmode="numeric" maxlength="4"></div>' +
        '<div class="field"><label for="pn2">Повторите PIN</label><input class="inp" id="pn2" type="password" inputmode="numeric" maxlength="4"></div>' +
        '<p class="err" id="pnErr"></p><div class="dActions"><button class="btnP" id="pnSave">💾 Сохранить PIN</button><button class="btnG" id="pnNo">Отмена</button></div>',
        function () {
          $('#pnNo').addEventListener('click', function () { UI.drawer.close(); });
          $('#pnSave').addEventListener('click', function () {
            var a = $('#pn1').value.trim(), b = $('#pn2').value.trim();
            if (!/^\d{4}$/.test(a)) { $('#pnErr').textContent = 'PIN — ровно 4 цифры'; return; }
            if (a !== b) { $('#pnErr').textContent = 'PIN не совпадает'; return; }
            UI.pin.hash(a).then(function (h) {
              Store.dispatch({ type: 'settings/patch', payload: { access: { pinHash: h } } });
              self.unlocked = true; UI.drawer.close(); self.renderSettings(); UI.toast('PIN установлен 🔒');
            });
          });
        });
    });
    if ($('#pinClear')) $('#pinClear').addEventListener('click', function () {
      Store.dispatch({ type: 'settings/patch', payload: { access: { pinHash: null } } });
      self.renderSettings(); UI.toast('PIN снят 🔓');
    });
    $('#setLock').addEventListener('input', function (e) {
      Store.dispatch({ type: 'settings/patch', payload: { access: { autoLockMin: +e.target.value } } });
      $('#setLockVal').textContent = e.target.value; save();
    });
    $('#aboutMethod').addEventListener('click', function () { $('#cab-method').scrollIntoView({ behavior: 'smooth' }); });
  },

  /* ---- tab 9: method ---- */
  renderMethod: function () {
    $('#methodGrid').innerHTML = Core.GAME_KEYS.map(function (k) {
      var i = Core.METHOD[k], g = Core.GAMES[k];
      return '<div class="infoSec" data-cursor="eye" id="method-' + k + '" style="--sec:' + g.color + '">' +
        '<h3>' + g.emoji + ' ' + g.name + ' <span class="tag">' + i.tag + '</span></h3>' +
        '<p><b>Цель:</b> ' + i.goal + '</p><p><b>Как играть:</b> ' + i.how + '</p><p><b>Совет:</b> ' + i.tip + '</p></div>';
    }).join('');
  }
};

/* ==================== settings application + mic UI ==================== */
function applySettings() {
  var s = S().settings;
  document.documentElement.dataset.theme = s.theme;
  document.documentElement.dataset.cursorSize = s.cursorSize;
  document.documentElement.dataset.motion = s.motion;
  AudioFX.muted = !s.sound; AudioFX.volume = s.volume; AudioFX.apply();
  if (typeof Music !== 'undefined') Music.apply(); /* фоновая тема по настройке */
  Mic.sens = s.mic.defaultSens;
  $$('.sensInput').forEach(function (i) { i.value = s.mic.defaultSens; });
  $$('.diffSelect').forEach(function (sel) { sel.value = s.difficulty[sel.dataset.game]; });
  Breath.on = s.pacer;
  $$('.pacerBtn').forEach(function (b) { b.classList.toggle('on', Breath.on); });
  $('#shipPacer').hidden = !Breath.on; $('#balPacer').hidden = !Breath.on;
  updateSoundUI(); updateMicUI(); UI.refreshHeader();
}
function updateSoundUI() { var b = $('#btnSound'); b.textContent = AudioFX.muted ? '🔇' : '🔊'; b.classList.toggle('off', AudioFX.muted); }
function updateMicUI() {
  var chip = $('#micChip');
  chip.classList.remove('on', 'req', 'err');
  if (Mic.enabled) chip.classList.add('on'); else if (Mic.requesting) chip.classList.add('req'); else if (Mic.denied) chip.classList.add('err');
  $$('.micToggle').forEach(function (b) {
    b.classList.remove('on', 'req', 'err');
    var L = b.querySelector('.micLong'), Sh = b.querySelector('.micShort');
    if (Mic.enabled) { b.classList.add('on'); L.textContent = '🎤 Микрофон включён'; Sh.textContent = '🎤 ВКЛ'; }
    else if (Mic.requesting) { b.classList.add('req'); L.textContent = '⏳ Разреши доступ…'; Sh.textContent = '🎤 ЗАПРОС…'; }
    else if (Mic.denied) { b.classList.add('err'); L.textContent = '🎤 Нет доступа — жми «Ветер»'; Sh.textContent = '🎤 НЕТ ДОСТУПА'; }
    else { L.textContent = '🎤 Включить микрофон'; Sh.textContent = '🎤 ВЫКЛ'; }
  });
  $$('.calBtn').forEach(function (b) { b.classList.toggle('on', Mic.cal > 0); });
  if (Screens.cur === 'syll') SyllGame.micNote();
  var ms = $('#setMicState'); if (ms) ms.textContent = Mic.enabled ? 'включён' : 'выключен';
  var mt = $('#setMicToggle'); if (mt) mt.textContent = Mic.enabled ? 'Выключить' : 'Включить';
}

