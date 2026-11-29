/* js/games/paint.js — «Творческая мастерская»: рисование на белом холсте,
   палитра, 3 размера кисти, ластик, сохранение рисунка в профиль ребёнка.
   Хранение: localStorage 'kesha_drawings_<pid>' — массив { id, dataUrl, date, title },
   сжатие canvas.toDataURL('image/webp', 0.6), максимум 10 рисунков (FIFO).
   Глобалы: PaintStore (хранилище, читает js/ui/profile.js), PaintGame.
   Читает: $, Adapters, AudioFX, award, UI, currentChild. */
'use strict';

/* Хранилище рисунков: отдельные ключи на ребёнка (вне основной БД — как ДЗ и «Обо мне») */
var PaintStore = {
  MAX: 10,
  key: function (pid) { return 'kesha_drawings_' + pid; },
  list: function (pid) {
    try { return JSON.parse(Adapters.storage.get(this.key(pid)) || '[]') || []; } catch (e) { return []; }
  },
  add: function (pid, dataUrl, title) {
    var arr = this.list(pid);
    arr.push({ id: 'd' + Adapters.now(), dataUrl: dataUrl, date: Adapters.now(), title: String(title || 'Мой рисунок').slice(0, 40) });
    while (arr.length > this.MAX) arr.shift(); /* FIFO: старые вытесняются */
    /* QuotaExceededError не роняет приложение: сначала выбрасываем самые
       старые рисунки, если не помогло — честно сообщаем и теряем только новое */
    var self = this;
    var ok = Adapters.storage.setSafe(this.key(pid), JSON.stringify(arr), function () {
      while (arr.length > 0) {
        arr.shift();
        if (Adapters.storage.set(self.key(pid), JSON.stringify(arr))) return;
      }
    });
    if (!ok) {
      Toast.show({ kind: 'warn', text: 'Память устройства заполнена — рисунок не поместился 🧹' });
      return this.list(pid);
    }
    return arr;
  },
  remove: function (pid, id) {
    var arr = this.list(pid).filter(function (d) { return d.id !== id; });
    Adapters.storage.set(this.key(pid), JSON.stringify(arr));
    return arr;
  }
};

var PaintGame = {
  id: 'paint', name: 'Творческая мастерская', emoji: '🎨', color: '#A83279',
  skill: 'творчество и моторика', desc: 'Нарисуй свой шедевр и сохрани его в профиль.',
  artBg: 'linear-gradient(160deg,#FFE3F2,#E88AC9 55%,#A83279)',
  art: function () { return '<div style="font-size:50px;line-height:1">🎨</div>'; },

  COLORS: ['#E8332F', '#FF7A1A', '#FFC53D', '#4CA818', '#0E7DC2', '#8E44AD', '#E84393', '#33200F'],
  SIZES: [4, 10, 22],

  _ctx: null, _bound: false, _drawing: false,
  _color: '#E8332F', _size: 10, _eraser: false,

  start: function () { this._bind(); this._resize(true); },
  cleanup: function () { this._drawing = false; },
  pause: function () { this._drawing = false; },
  resume: function () {},
  resize: function () { this._resize(true); },

  /* тулбар строится один раз — повторный вход в игру не дублирует слушатели */
  _bind: function () {
    if (this._bound) return;
    var self = this;
    var colors = $('#paintColors'), sizes = $('#paintSizes');
    colors.innerHTML = this.COLORS.map(function (c) {
      return '<button class="colorDot' + (c === self._color ? ' on' : '') + '" data-c="' + c + '" style="background:' + c + '" aria-label="Цвет"></button>';
    }).join('');
    sizes.innerHTML = this.SIZES.map(function (s) {
      return '<button class="sizeBtn' + (s === self._size ? ' on' : '') + '" data-s="' + s + '" aria-label="Кисть ' + s + '"><i style="width:' + Math.min(26, 4 + s) + 'px;height:' + Math.min(26, 4 + s) + 'px"></i></button>';
    }).join('');

    colors.addEventListener('click', function (e) {
      var b = e.target.closest('[data-c]'); if (!b) return;
      self._color = b.dataset.c; self._eraser = false;
      $$('#paintColors .colorDot').forEach(function (x) { x.classList.toggle('on', x === b); });
      $('#paintEraser').classList.remove('on');
      AudioFX.click();
    });
    sizes.addEventListener('click', function (e) {
      var b = e.target.closest('[data-s]'); if (!b) return;
      self._size = parseInt(b.dataset.s, 10);
      $$('#paintSizes .sizeBtn').forEach(function (x) { x.classList.toggle('on', x === b); });
      AudioFX.click();
    });
    $('#paintEraser').addEventListener('click', function () {
      self._eraser = !self._eraser;
      this.classList.toggle('on', self._eraser);
      AudioFX.click();
    });
    $('#paintClear').addEventListener('click', function () {
      self._fillWhite();
      AudioFX.click();
      UI.toast('Холст чистый 🧼');
    });
    $('#paintSave').addEventListener('click', function () { self._saveDialog(); });

    var cv = $('#paintCanvas');
    cv.addEventListener('pointerdown', function (e) { self._down(e); });
    window.addEventListener('pointermove', function (e) { self._move(e); });
    window.addEventListener('pointerup', function (e) { self._up(e); });
    this._bound = true;
  },

  /* холст под размер сцены; preserve=true — рисунок не теряется при resize */
  _resize: function (preserve) {
    var cv = $('#paintCanvas');
    if (!cv || !cv.parentElement) return;
    var rect = cv.parentElement.getBoundingClientRect();
    if (rect.width < 10) return;
    var old = preserve && cv.width > 0 ? cv : null;
    var tmp = null;
    if (old) { tmp = document.createElement('canvas'); tmp.width = cv.width; tmp.height = cv.height; tmp.getContext('2d').drawImage(cv, 0, 0); }
    cv.width = rect.width; cv.height = rect.height;
    this._ctx = cv.getContext('2d');
    this._fillWhite();
    if (tmp) this._ctx.drawImage(tmp, 0, 0);
  },

  _fillWhite: function () {
    var cv = $('#paintCanvas');
    this._ctx.fillStyle = '#FFFFFF';
    this._ctx.fillRect(0, 0, cv.width, cv.height);
  },

  _pos: function (e) {
    var r = $('#paintCanvas').getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(e.clientX - r.left, r.width)),
      y: Math.max(0, Math.min(e.clientY - r.top, r.height))
    };
  },

  _down: function (e) {
    if (!this._ctx) return;
    var p = this._pos(e);
    this._drawing = true;
    this._last = p;
    this._stroke(p, p); /* точка */
    e.preventDefault();
  },

  _move: function (e) {
    if (!this._drawing) return;
    var p = this._pos(e);
    this._stroke(this._last, p);
    this._last = p;
    e.preventDefault();
  },

  _up: function () { this._drawing = false; },

  _stroke: function (a, b) {
    var ctx = this._ctx;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.lineWidth = this._size;
    ctx.strokeStyle = this._eraser ? '#FFFFFF' : this._color;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x + 0.01, b.y + 0.01);
    ctx.stroke();
  },

  /* диалог названия — своё модальное окно вместо prompt() */
  _saveDialog: function () {
    var self = this;
    UI.drawer.open('💾 Сохранить рисунок',
      '<p class="lead">Придумай название — рисунок появится в твоём профиле.</p>' +
      '<div class="field"><label for="paintTitle">Название</label><input class="inp" id="paintTitle" type="text" maxlength="40" value="Мой рисунок"></div>' +
      '<div class="dActions"><button class="btnP green" id="paintSaveGo">💾 Сохранить</button><button class="btnG" id="paintSaveCancel">Отмена</button></div>',
      function () {
        $('#paintTitle').focus();
        $('#paintSaveCancel').addEventListener('click', function () { UI.drawer.close(); });
        $('#paintSaveGo').addEventListener('click', function () {
          var title = $('#paintTitle').value.trim() || 'Мой рисунок';
          var dataUrl = self._export();
          if (!dataUrl) { UI.toast('Холст пуст 🤔'); return; }
          PaintStore.add(currentChild().id, dataUrl, title);
          UI.drawer.close();
          award('paint', 1, ['Творчество!'], { score: 1 });
          Toast.reward('Рисунок сохранён в профиль!', '🎨');
          AudioFX.success();
        });
      });
  },

  /* экспорт с уменьшением до 800px по ширине — localStorage не пухнет */
  _export: function () {
    var cv = $('#paintCanvas');
    if (!cv.width) return null;
    var scale = Math.min(1, 800 / cv.width);
    var out = document.createElement('canvas');
    out.width = Math.round(cv.width * scale);
    out.height = Math.round(cv.height * scale);
    var c = out.getContext('2d');
    c.fillStyle = '#FFFFFF';
    c.fillRect(0, 0, out.width, out.height);
    c.drawImage(cv, 0, 0, out.width, out.height);
    try { return out.toDataURL('image/webp', 0.6); } /* Safari старый вернёт PNG — тоже сработает */
    catch (e) { return out.toDataURL('image/png'); }
  }
};
