/* js/ui/profile.js — экран «Профиль ребёнка» (в стиле ВК): обложка, аватар-эволюция,
   три линзы (🧒 ребёнок / 👩 родитель / 👩‍⚕️ специалист с PIN), тепловая карта игр,
   лента «Мой путь», дневник, кнопка «Сохранить в PDF» (window.print + css/print.css).
   Создаёт глобалы: UI.profile. Читает: Screens, Store/Core, Streak, Recorder,
   Achievements, childById/currentChild, Cabinet (PIN-хеш), Adapters, utils. */
'use strict';
UI.profile = {
  lens: 'child',        // активная линза; специалист — в памяти сессии
  unlocked: false,      // PIN специалиста вводится раз за сессию страницы

  open: function () { Screens.go('profile'); },

  /* ---------- данные ---------- */
  ages: function (p) {
    var age = Core.ageFromBirth(p.birthDate, 5, Adapters.now());
    return age + ' ' + plural(age, ['год', 'года', 'лет']);
  },
  levelInfo: function (p) {
    var lv = Core.levelOf(p.totalStars || Core.bankTotal(p));
    var next = null;
    for (var i = 0; i < Core.LEVELS.length; i++) { if (Core.LEVELS[i].min > (p.totalStars || 0)) { next = Core.LEVELS[i]; break; } }
    return { lv: lv, next: next, stars: p.totalStars || 0 };
  },
  diary: function (pid) {
    return S().sessions.filter(function (s) { return s.pid === pid; })
      .slice().sort(function (a, b) { return b.date - a.date; });
  },
  heat: function (pid) {
    var mine = S().sessions.filter(function (s) { return s.pid === pid; });
    var map = {};
    Core.gameAverages(mine).forEach(function (x) { map[x.key] = x.avg; });
    return Core.GAME_KEYS.map(function (k) {
      return { key: k, game: Core.GAMES[k], avg: map[k] == null ? null : map[k] };
    });
  },

  /* ---------- рендер ---------- */
  render: function () {
    var p = currentChild();
    if (!p) { UI.onboard.open(); return; }
    var root = $('#profRoot'), self = this;
    var lv = this.levelInfo(p);
    var lens = this.lens;

    root.innerHTML =
      '<div class="profCover" style="--pc:' + p.color + '">' +
        '<button class="profPrint" id="profPdf" title="Сохранить в PDF">🖨 PDF</button>' +
        '<div class="profAvaRow">' +
          '<div class="pAvaRing' + (lv.next ? '' : ' ringMaster') + '" style="--pct:' + Math.round(this.levelProgress(lv) * 100) + '%;--ring:' + lv.lv.ring + '">' +
            '<span class="profAva">' + p.avatar + '<span class="profLvBadge">' + lv.lv.emoji + '</span></span>' +
          '</div>' +
          '<div class="profAvaSide">' +
            '<div class="profKids' + (this.lens === 'child' ? ' hide-for-kid' : '') + '">' + S().profiles.map(function (k) {
              return '<button class="profKid' + (k.id === p.id ? ' on' : '') + '" data-pk="' + k.id + '" title="' + esc(k.name) + '">' + k.avatar + '</button>';
            }).join('') + '</div>' +
            '<div class="profLevelName">' + lv.lv.name + ' · ⭐ ' + lv.stars + '</div>' +
          '</div>' +
        '</div>' +
        '<h2 class="profName">' + esc(p.name) + ' <small>' + this.ages(p) + '</small></h2>' +
      '</div>' +
      '<div class="profTabs" role="tablist" aria-label="Линзы профиля">' +
        '<button role="tab" aria-selected="' + (lens === 'child') + '" data-lens="child">🧒 Ребёнок</button>' +
        '<button role="tab" aria-selected="' + (lens === 'parent') + '" data-lens="parent">👩 Родитель</button>' +
        '<button role="tab" aria-selected="' + (lens === 'spec') + '" data-lens="spec">👩‍⚕️ Специалист</button>' +
      '</div>' +
      '<div class="profBody" id="profBody"></div>';

    var body = $('#profBody');
    if (lens === 'child') body.innerHTML = this.childLens(p, lv);
    else if (lens === 'parent') body.innerHTML = this.parentLens(p);
    else body.innerHTML = this.specLens(p);

    /* общие обработчики */
    $$('#profRoot .profTabs [data-lens]').forEach(function (b) {
      b.addEventListener('click', function () {
        AudioFX.click();
        self.lens = b.dataset.lens;
        self.render();
      });
    });
    $$('#profRoot [data-pk]').forEach(function (b) {
      b.addEventListener('click', function () {
        AudioFX.click();
        Store.dispatch({ type: 'child/select', payload: b.dataset.pk });
        UI.refreshHeader(); self.render();
      });
    });
    $('#profPdf').addEventListener('click', function () {
      AudioFX.click();
      /* печатаем только профиль: режим включается классом на body (css/print.css) */
      document.body.classList.add('print-profile');
      var done = function () { document.body.classList.remove('print-profile'); window.removeEventListener('afterprint', done); };
      window.addEventListener('afterprint', done);
      window.print();
      setTimeout(done, 60000); /* на случай браузеров без afterprint */
    });

    if (lens === 'child') this.wireChild(p);
    if (lens === 'parent') this.wireParent(p);
    if (lens === 'spec') this.wireSpec(p);

    if (typeof Streak !== 'undefined') Streak.render();
  },

  /* ---------- линза: ребёнок ---------- */
  childLens: function (p, lv) {
    var info = typeof Streak !== 'undefined' ? Streak.info(p.id) : { current: 0, todayStars: 0, goal: 5, done: false };
    var out = '';

    /* --- 1. Статус: огонь серии + мини-календарь 7 дней + банка цели --- */
    var week = this.last7(p);
    var weekHtml = week.map(function (d) {
      return '<div class="wkDay' + (d.stars > 0 ? ' lit' : '') + (d.today ? ' today' : '') + '" title="' + d.label + ': ' + d.stars + ' ⭐">' +
        '<span class="wkDot">' + (d.stars > 0 ? '★' : '') + '</span><small>' + d.label + '</small></div>';
    }).join('');
    var pct = Math.min(100, Math.round(info.todayStars / info.goal * 100));
    out += '<div class="kidStatusCard">' +
        '<div class="kscFlameWrap"><span class="kscFlame" aria-hidden="true">🔥</span><small>Серия: <b>' + info.current + '</b></small></div>' +
        '<div class="kscWeek" role="group" aria-label="Последние 7 дней">' + weekHtml + '</div>' +
        '<div class="kscJar" role="img" aria-label="Банка цели: ' + info.todayStars + ' из ' + info.goal + ' звёзд">' +
          '<span class="jarLid" aria-hidden="true"></span>' +
          '<span class="jarGlass"><span class="jarFill" style="height:' + pct + '%"></span><span class="jarShine" aria-hidden="true"></span></span>' +
          '<span class="jarLabel">' + info.todayStars + '/' + info.goal + ' ⭐</span>' +
        '</div>' +
      '</div>';

    /* --- 2. Карточки игр по зонам (карты настольной игры) --- */
    var self = this;
    Object.keys(Core.ZONES).forEach(function (zid) {
      var z = Core.ZONES[zid];
      var games = GameRegistry.list().filter(function (g) { return g.id && Core.GAMES[g.id] && Core.GAMES[g.id].zone === zid; });
      if (!games.length) return;
      out += '<h3 class="profH3 zoneHead" style="--zc:' + z.color + '">' + z.emoji + ' ' + esc(z.name) + '</h3>';
      out += '<div class="advRow">' + games.map(function (g) {
        var best = p.best[g.id] || 0;
        return '<button class="advCard' + (best === 3 ? ' perfect' : '') + '" data-play="' + g.id + '" style="--ac:' + g.color + '" aria-label="Играть: ' + esc(g.name) + ', рекорд ' + best + ' из 3 звёзд">' +
          '<span class="acStars best" data-best="' + g.id + '" aria-label="Рекорд: ' + best + ' из 3">' +
            [0, 1, 2].map(function (i) { return '<span class="' + (i < best ? 'lit' : '') + '">' + (i < best ? '★' : '☆') + '</span>'; }).join('') +
          '</span>' +
          '<span class="acArt" aria-hidden="true">' + g.emoji + '</span>' +
          '<b>' + esc(g.name) + '</b>' +
          '<small>' + esc(g.skill) + '</small>' +
        '</button>';
      }).join('') + '</div>';
    });

    /* --- 3. Лента «Мой путь» — таймлайн карточек-поляроидов --- */
    var feed = this.shortFeed(p);
    out += '<h3 class="profH3">🛤 Мой путь</h3>' +
      '<div class="tlWrap"><i class="tlLine" aria-hidden="true"></i>' +
      (feed.length ? feed.map(function (f, i) {
        return '<div class="tlCard ' + (i % 2 ? 'r' : 'l') + '">' +
          '<span class="tlIcon" aria-hidden="true">' + f.icon + '</span>' +
          '<span class="tlText">' + esc(f.text) + '</span>' +
          '<small>' + self.formatDate(f.date) + '</small></div>';
      }).join('') : '<div class="profEmpty">Здесь появятся твои приключения! 🗺</div>') + '</div>';

    /* --- 4. Медали на деревянной полке --- */
    out += this.childRewards(p);

    /* --- 5. Галерея рисунков на стене --- */
    out += this.drawingGallery(p);
    return out;
  },

  /* «Сегодня, ЧЧ:ММ» / «Вчера, ЧЧ:ММ» / «ДД Месяца, ЧЧ:ММ» */
  formatDate: function (iso) {
    var d = new Date(iso), now = new Date();
    var hm = d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    var day = isoDay(d), today = isoDay(now);
    if (day === today) return 'Сегодня, ' + hm;
    if (day === isoDay(new Date(now.getTime() - 86400000))) return 'Вчера, ' + hm;
    return d.toLocaleDateString('ru-RU', { day: '2-digit', month: 'long' }) + ', ' + hm;
  },

  /* последние 7 дней: звёзды из daily.days + занятий (история) */
  last7: function (p) {
    var d = Object.assign({}, (p.daily && p.daily.days) || {});
    this.diary(p.id).forEach(function (s) {
      var k = isoDay(new Date(s.date));
      d[k] = Math.max(d[k] || 0, Core.sessionStars(s));
    });
    var out = [], now = new Date();
    for (var i = 6; i >= 0; i--) {
      var dt = new Date(now.getTime() - i * 86400000);
      var k = isoDay(dt);
      out.push({ key: k, label: ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'][dt.getDay()], stars: d[k] || 0, today: i === 0 });
    }
    return out;
  },

  /* короткие записи ленты: только суть — эмодзи, суть, звёзды (без системного текста) */
  shortFeed: function (p) {
    var feed = [];
    this.diary(p.id).slice(0, 8).forEach(function (s) {
      s.entries.forEach(function (e) {
        var g = Core.GAMES[e.game];
        feed.push({ date: s.date, icon: g.emoji, text: g.name + ' +' + e.stars + ' ⭐' });
      });
    });
    (p.achievementLog || []).slice(-10).forEach(function (a) {
      var cat = Achievements.byId(a.id);
      if (cat) feed.push({ date: a.date, icon: '🏅', text: 'Награда: ' + cat.name });
    });
    feed.sort(function (a, b) { return new Date(b.date) - new Date(a.date); });
    return feed.slice(0, 12);
  },

  /* 🏆 Мои медали: ТОЛЬКО полученные — на деревянной полке с бликом;
     незаработанные ребёнок не видит (они — в линзе родителя) */
  childRewards: function (p) {
    var log = p.achievementLog || [];
    var items = (p.achievements || []).map(function (id) {
      var a = Achievements.byId(id);
      if (!a) return '';
      var l = log.filter(function (x) { return x.id === id; })[0];
      var when = l ? new Date(l.date).toLocaleDateString('ru-RU') : '';
      var today = l && isoDay(new Date(l.date)) === isoDay(new Date());
      /* детерминированный наклон ±5° по хешу id: полка выглядит живой,
         но медали не прыгают при каждой перерисовке */
      var h = 0, i;
      for (i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 997;
      var tilt = (h % 1000 / 1000 * 10 - 5).toFixed(1);
      return '<div class="medal on' + (today ? ' today' : '') + '" style="transform:rotate(' + tilt + 'deg)"><span class="mdRibbon" aria-hidden="true"></span>' +
        '<div class="mdDisc" aria-hidden="true">' + a.emoji + '</div>' +
        '<small>' + esc(a.name) + '</small>' + (when ? '<em>' + when + '</em>' : '') + '</div>';
    }).join('');
    return '<h3 class="profH3">🏆 Мои медали <small class="profHint">' + (p.achievements || []).length + ' из ' + Achievements.catalog.length + '</small></h3>' +
      '<div class="medalBoard">' +
        '<div class="medalRow">' + (items || '<div class="profEmpty">Медали появятся, когда ты заработаешь их в играх! 🌟</div>') + '</div>' +
        '<div class="woodBoard" aria-hidden="true"></div>' +
      '</div>';
  },

  /* 🎨 Мои рисунки: галерея из PaintStore (kesha_drawings_<pid>) */
  drawingGallery: function (p) {
    var list = (typeof PaintStore !== 'undefined') ? PaintStore.list(p.id) : [];
    var body = list.length
      ? list.slice().reverse().map(function (d) {
          var dt = new Date(d.date);
          return '<div class="drawingCard" data-draw="' + d.id + '" role="button" tabindex="0" aria-label="Открыть рисунок ' + esc(d.title) + '">' +
            '<img src="' + d.dataUrl + '" alt="Мой рисунок: ' + esc(d.title) + '" loading="lazy">' +
            '<span>' + esc(d.title) + ' • ' + dt.toLocaleDateString('ru-RU') + '</span>' +
          '</div>';
        }).join('')
      : '<div class="profEmpty">Пока пусто. Сыграй в «Мастерскую» и нарисуй шедевр! 🎨</div>';
    return '<h3 class="profH3">🎨 Мои рисунки</h3><div class="profGallery">' + body + '</div>';
  },
  levelProgress: function (lv) {
    if (!lv.next) return 1;
    var from = lv.lv.min, to = lv.next.min;
    return Math.max(0.04, Math.min(1, (lv.stars - from) / (to - from)));
  },
  wireChild: function (p) {
    var self = this;
    $$('#profBody [data-play]').forEach(function (b) {
      b.addEventListener('click', function () { AudioFX.click(); Screens.openGame(b.dataset.play); });
    });
    /* lightbox рисунка: просмотр на весь экран + удаление */
    $$('#profBody [data-draw]').forEach(function (card) {
      var open = function () {
        var list = PaintStore.list(p.id);
        var d = list.filter(function (x) { return x.id === card.dataset.draw; })[0];
        if (!d) return;
        var dt = new Date(d.date);
        AudioFX.click();
        UI.drawer.open('🎨 ' + d.title,
          '<img src="' + d.dataUrl + '" alt="Мой рисунок: ' + esc(d.title) + '" style="width:100%;border-radius:14px;background:#fff;border:2px solid var(--line)">' +
          '<p class="lead" style="margin-top:10px;">' + esc(d.title) + ' • ' + dt.toLocaleDateString('ru-RU') + ' ' + dt.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) + '</p>' +
          '<div class="dActions"><button class="btnG danger" id="drawDel">🗑 Удалить</button><button class="btnG" id="drawClose">Закрыть</button></div>',
          function () {
            $('#drawClose').addEventListener('click', function () { UI.drawer.close(); });
            $('#drawDel').addEventListener('click', function () {
              PaintStore.remove(p.id, d.id);
              UI.drawer.close();
              Toast.info('Рисунок удалён 🗑');
              self.render();
            });
          }, { wide: true });
      };
      card.addEventListener('click', open);
      card.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    });
  },

  /* ---------- линза: родитель ---------- */
  parentLens: function (p) {
    var spec = {};
    try { spec = JSON.parse(Adapters.storage.get('kesha_specialist') || '{}') || {}; } catch (e) {}
    var specBlock = spec.name
      ? '<div class="profCard" style="border-color:var(--sky);"><h3>👩‍⚕️ Ваш специалист</h3>' +
        '<div style="display:flex;gap:12px;margin-top:10px;"><div style="font-size:30px;">👩‍⚕️</div><div>' +
        '<b style="font-size:16px;">' + esc(spec.name) + '</b>' +
        '<p style="font-size:12px;color:var(--ink-soft);margin:2px 0;">' + esc(spec.edu || '') + (spec.exp ? ' • Стаж: ' + esc(spec.exp) + ' лет' : '') + '</p>' +
        (spec.quote ? '<p style="font-size:13px;font-style:italic;">«' + esc(spec.quote) + '»</p>' : '') +
        '</div></div></div>'
      : '';
    var rows = this.diary(p.id).map(function (s) {
      var d = new Date(s.date);
      return '<div class="profDiaryRow">' +
        '<div class="pdrDate">' + d.toLocaleDateString('ru-RU', { day: '2-digit', month: 'long' }) + '<small>' + d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) + ' · ' + s.minutes + ' мин</small></div>' +
        '<div class="pdrGames">' + (s.entries.map(function (e) {
          return '<span>' + (e.stars > 2 ? '<span class="parrotTag" title="Кеша в восторге!">🦜</span>' : '') + Core.GAMES[e.game].emoji + ' ' + Core.GAMES[e.game].name + ' ' + '★'.repeat(e.stars) + '</span>';
        }).join('') || '<span>без игр</span>') + '</div>' +
        (s.note ? '<div class="pdrNote">' + esc(s.note) + '</div>' : '') +
      '</div>';
    }).join('');
    return specBlock +
      '<div class="profCard"><h3>📝 Домашнее задание</h3>' +
      '<textarea class="inp profHw" id="profHw" rows="3" placeholder="Например: автоматизировать [Р] в слогах по 5 минут в день">' + esc(p.homework || '') + '</textarea>' +
      '<button class="btnP green" id="profHwSave">💾 Сохранить</button></div>' +
      '<div class="profCard" style="margin-top:14px;"><h3>✉️ Отправить задание родителю</h3>' +
      '<p style="font-size:13px;color:var(--text-dim);margin-bottom:10px;">Письмо сформируется в вашем почтовом клиенте.</p>' +
      '<input type="email" class="inp" id="parentEmail" placeholder="Email родителя (например, mama@mail.ru)" style="width:100%;margin-bottom:10px;">' +
      '<button class="btnP sky" id="sendHwBtn">Отправить на почту</button></div>' +
      '<h3 class="profH3">📔 Дневник занятий</h3>' +
      '<div class="profDiary">' + (rows || '<div class="profEmpty">Занятий пока не было.</div>') + '</div>' +
      this.allRewards(p) +
      this.dynamics(p);
  },

  /* 👩 Все 16 наград: полученные — золотые, остальные — под замком */
  allRewards: function (p) {
    var items = Achievements.catalog.map(function (a) {
      var on = p.achievements.indexOf(a.id) >= 0;
      return '<div class="sticker' + (on ? ' on' : '') + '" title="' + esc(a.name + ' — ' + a.description) + '">' +
        '<div class="disc">' + a.emoji + '</div>' + (on ? '' : '<span class="lock">🔒</span>') +
        '<small>' + esc(a.name) + '</small></div>';
    }).join('');
    return '<h3 class="profH3">🏆 Все награды <small class="profHint">получено ' + (p.achievements || []).length + ' из ' + Achievements.catalog.length + ' — на что стремиться</small></h3>' +
      '<div class="rewardGrid">' + items + '</div>';
  },

  /* 👩📈 Динамика: звёзды за 14 дней. Источники: занятия (история) + child.daily.days (текущая серия) */
  dynamics: function (p) {
    var d = Object.assign({}, (p.daily && p.daily.days) || {});
    /* занятия старше модуля серии живут только в sessions — агрегируем по дням, как в кабинете */
    this.diary(p.id).forEach(function (s) {
      var k = isoDay(new Date(s.date));
      d[k] = Math.max(d[k] || 0, Core.sessionStars(s));
    });
    var goal = (typeof Streak !== 'undefined' ? Streak.GOAL : 5);
    var days = [];
    var now = new Date();
    for (var i = 13; i >= 0; i--) {
      var dt = new Date(now.getTime() - i * 86400000);
      var key = isoDay(dt);
      days.push({ key: key, label: dt.getDate() + '.' + (dt.getMonth() + 1), stars: d[key] || 0 });
    }
    var maxV = Math.max(goal, Math.max.apply(null, days.map(function (x) { return x.stars; })));
    var W = 560, H = 170, pad = 26, bw = 26;
    var step = (W - pad * 2) / days.length;
    var y = function (v) { return H - 30 - (v / maxV) * (H - 55); };
    var bars = days.map(function (x, i) {
      var bx = pad + i * step + (step - bw) / 2;
      var by = y(x.stars), bh = (H - 30) - by;
      return (x.stars ? '<rect x="' + Math.round(bx) + '" y="' + Math.round(by) + '" width="' + bw + '" height="' + Math.max(3, Math.round(bh)) + '" rx="5" fill="' + (x.stars >= goal ? '#FFC53D' : '#0E7DC2') + '"/>' +
        '<text x="' + Math.round(bx + bw / 2) + '" y="' + Math.round(by - 6) + '" font-size="11" font-weight="900" text-anchor="middle" fill="#33200F">' + x.stars + '</text>' : '') +
        '<text x="' + Math.round(bx + bw / 2) + '" y="' + (H - 12) + '" font-size="10" font-weight="800" text-anchor="middle" fill="#6B4E33">' + x.label + '</text>';
    }).join('');
    var goalLine = '<line x1="' + pad + '" y1="' + Math.round(y(goal)) + '" x2="' + (W - pad) + '" y2="' + Math.round(y(goal)) + '" stroke="#E85D04" stroke-width="2" stroke-dasharray="6 6" opacity=".7"/>' +
      '<text x="' + (W - pad) + '" y="' + Math.round(y(goal) - 5) + '" font-size="10" font-weight="900" text-anchor="end" fill="#E85D04">цель ' + goal + '⭐</text>';
    var chartSvg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Звёзды за последние 14 дней" style="width:100%;height:auto">' +
      '<rect x="' + pad + '" y="' + (H - 30) + '" width="' + (W - pad * 2) + '" height="2" fill="#C9B896"/>' + goalLine + bars + '</svg>';

    /* календарь текущего месяца */
    var first = new Date(now.getFullYear(), now.getMonth(), 1);
    var shift = (first.getDay() + 6) % 7; /* Пн — первый день */
    var dim = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    var cells = '';
    for (var bl = 0; bl < shift; bl++) cells += '<i></i>';
    for (var dd = 1; dd <= dim; dd++) {
      var k = isoDay(new Date(now.getFullYear(), now.getMonth(), dd));
      var stars = d[k] || 0;
      cells += '<i class="calDay' + (stars >= goal ? ' goal' : stars > 0 ? ' played' : '') + (k === isoDay(now) ? ' today' : '') + '">' + dd + (stars ? '<b>' + stars + '</b>' : '') + '</i>';
    }
    var cal = '<div class="calGrid">' + ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map(function (w) { return '<i class="calW">' + w + '</i>'; }).join('') + cells + '</div>';

    var sessions = this.diary(p.id);
    var mins = sessions.reduce(function (a, s) { return a + (s.minutes || 0); }, 0);
    var kpi = '<div class="profStats">' +
      '<div class="statTile"><b>' + sessions.length + '</b><span>занятий</span></div>' +
      '<div class="statTile"><b>' + mins + '</b><span>минут всего</span></div>' +
      '<div class="statTile"><b>⭐ ' + sessions.reduce(function (a, s) { return a + Core.sessionStars(s); }, 0) + '</b><span>звёзд за занятия</span></div>' +
      '<div class="statTile"><b>🔥 ' + ((p.daily && p.daily.current) || 0) + '</b><span>серия дней</span></div>' +
    '</div>';

    return '<h3 class="profH3">📈 Динамика за 14 дней</h3>' +
      '<div class="profCard">' + chartSvg + '</div>' +
      kpi +
      '<h3 class="profH3">🗓 Календарь активности — ' + now.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' }) + '</h3>' +
      '<div class="profCard">' + cal +
      '<p class="profHint" style="margin-top:8px">🟡 — дневная цель закрыта, 🟢 — играли, цифра — заработанные звёзды</p></div>';
  },
  wireParent: function (p) {
    var btn = $('#profHwSave');
    if (btn) btn.addEventListener('click', function () {
      Store.dispatch({ type: 'child/update', payload: { id: p.id, patch: { homework: $('#profHw').value.trim() } } });
      Toast.info('Домашнее задание сохранено 📝');
    });
    var sendBtn = $('#sendHwBtn');
    if (sendBtn) sendBtn.addEventListener('click', function () {
      var email = $('#parentEmail').value.trim();
      var hwText = $('#profHw').value.trim();
      if (!email || !email.includes('@')) { Toast.show({ kind: 'warn', text: 'Введите корректный Email' }); return; }
      if (!hwText) { Toast.show({ kind: 'warn', text: 'Сначала сохраните задание' }); return; }
      var subject = encodeURIComponent('Домашнее задание для ' + p.name + ' от логопеда');
      var body = encodeURIComponent('Здравствуйте!\n\nЗадание для ' + p.name + ':\n\n' + hwText + '\n\n---\nОтправлено из приложения «Игры Попугая».\nСыграть в игры: ' + location.origin);
      window.location.href = 'mailto:' + email + '?subject=' + subject + '&body=' + body;
      Toast.info('Открываем почтовый клиент…');
    });
  },

  /* ---------- линза: специалист ---------- */
  specLens: function (p) {
    if (S().settings.access.pinHash && !this.unlocked) {
      return '<div class="profLock"><div class="profLockIcon">🔒</div>' +
        '<p class="lead">Раздел для специалиста. Введите PIN кабинета.</p>' +
        '<input type="password" inputmode="numeric" maxlength="4" class="inp profPin" id="profPin" placeholder="••••" autocomplete="off">' +
        '<button class="btnP sky" id="profPinGo">Войти</button><div class="profPinErr" id="profPinErr"></div></div>';
    }
    var sessions = this.diary(p.id);
    var mins = sessions.reduce(function (a, s) { return a + (s.minutes || 0); }, 0);
    var stars = sessions.reduce(function (a, s) { return a + Core.sessionStars(s); }, 0);
    var info = typeof Streak !== 'undefined' ? Streak.info(p.id) : { current: 0, best: 0 };
    var heat = this.heat(p.id).map(function (h) {
      var cls = h.avg == null ? 'none' : h.avg < 1.8 ? 'bad' : h.avg < 2.6 ? 'mid' : 'good';
      var label = h.avg == null ? 'нет данных' : h.avg.toFixed(1) + '★';
      return '<div class="heatTile ' + cls + '" title="' + esc(h.game.desc) + '"><b>' + h.game.emoji + ' ' + esc(h.game.name) + '</b><span>' + label + '</span></div>';
    }).join('');
    var clips = (typeof Recorder !== 'undefined' ? Recorder.clips : []).filter(function (c) { return c.pid === p.id; });
    var clipsHtml = clips.slice(-5).reverse().map(function (c, i) {
      return '<div class="clipRow"><small>' + new Date(c.startedAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) + ' · ' + Math.round(c.size / 1024) + ' КБ</small>' +
        '<audio controls preload="none" src="' + c.url + '"></audio></div>';
    }).join('');

    return '<div class="profStats">' +
        '<div class="statTile"><b>' + sessions.length + '</b><span>занятий</span></div>' +
        '<div class="statTile"><b>' + mins + '</b><span>минут всего</span></div>' +
        '<div class="statTile"><b>⭐ ' + stars + '</b><span>звёзд за занятия</span></div>' +
        '<div class="statTile"><b>🔥 ' + info.current + '</b><span>серия дней (рекорд ' + info.best + ')</span></div>' +
      '</div>' +
      '<h3 class="profH3">🌡 Тепловая карта игр</h3>' +
      '<p class="profHint">Красная плитка — игра «хромает»: средняя оценка ниже 1.8★. Жёлтая — 1.8–2.5★, зелёная — 2.6★ и выше.</p>' +
      '<div class="profHeat">' + heat + '</div>' +
      (clipsHtml ? '<h3 class="profH3">🎙 Попытки в микрофон (последние)</h3><div class="profClips">' + clipsHtml + '</div>' : '');
  },
  wireSpec: function (p) {
    var self = this;
    var go = $('#profPinGo');
    if (go) go.addEventListener('click', function () {
      var v = $('#profPin').value.trim();
      UI.pin.hash(v).then(function (h) {
        if (h === S().settings.access.pinHash) {
          self.unlocked = true; AudioFX.success(); self.render();
        } else { $('#profPinErr').textContent = 'Неверный PIN'; AudioFX.wrong(); $('#profPin').value = ''; }
      });
    });
    var pin = $('#profPin');
    if (pin) pin.addEventListener('keydown', function (e) { if (e.key === 'Enter') go.click(); });
  }
};
