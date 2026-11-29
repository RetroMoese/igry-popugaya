/* js/games/paint.js — «Творческая мастерская»: кисти с текстурами (ручка, карандаш,
   мелки), ластик, фигуры с превью-слоем (линия/квадрат/круг), заливка цветом
   (flood fill), сохранение рисунка в профиль ребёнка.
   Хранение: localStorage 'kesha_drawings_<pid>' через PaintStore (ниже), webp 0.6, FIFO 10.
   Глобалы: PaintStore, PaintGame. Читает: $, $$, Adapters, AudioFX, KeshaVoice, Toast, award. */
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
    /* QuotaExceededError не роняет приложение: сначала выбрасываем самые старые
       рисунки, если не помогло — честно сообщаем и теряем только новое */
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
  skill: 'творчество и моторика', desc: 'Нарисуй свой шедевр и сохрани его в профиль — он появится в галерее.',
  artBg: 'linear-gradient(160deg,#FFE3F2,#E88AC9 55%,#A83279)',
  art: function () { return '<div style="font-size:50px;line-height:1">🎨</div>'; },

  COLORS: ['#E8332F', '#FF7A1A', '#FFC53D', '#4CA818', '#0E7DC2', '#8E44AD', '#E84393', '#33200F'],
  SIZES: [4, 10, 22],
  STICKERS: ['❤️', '⭐', '🌈', '🦄', '🌸', '☀️', '🎈', '🐞'],

  _ctx: null, _pctx: null, _bound: false, _drawing: false, _shapeMode: false,
  _tool: 'pen', _activeTool: 'pen', _eraser: false, _fillShape: false, _sticker: '❤️',
  _color: '#E8332F', _size: 10,
  _sx: 0, _sy: 0, _cx: 0, _cy: 0, _last: null,

  start: function () { this._bind(); this._resize(true); },
  cleanup: function () { this._drawing = false; this._shapeMode = false; },
  pause: function () { this._drawing = false; this._shapeMode = false; },
  resume: function () {},
  resize: function () { this._resize(true); },

  /* тулбар строится один раз — повторный вход в игру не дублирует слушатели */
  _bind: function () {
    if (this._bound) return;
    var self = this;
    var colors = $('#paintColors'), sizes = $('#paintSizes'), tools = $('#paintTools');
    colors.innerHTML = this.COLORS.map(function (c) {
      return '<button class="colorDot' + (c === self._color ? ' on' : '') + '" data-c="' + c + '" style="background:' + c + '" aria-label="Цвет"></button>';
    }).join('');
    sizes.innerHTML = this.SIZES.map(function (s) {
      return '<button class="sizeBtn' + (s === self._size ? ' on' : '') + '" data-s="' + s + '" aria-label="Кисть ' + s + '"><i style="width:' + Math.min(26, 4 + s) + 'px;height:' + Math.min(26, 4 + s) + 'px"></i></button>';
    }).join('');
    var TOOLS = [['pen', '🖊️', 'Ручка'], ['pencil', '✏️', 'Карандаш'], ['crayon', '🖍️', 'Мелки'], ['eraser', '🧽', 'Ластик'],
                 ['line', '➖', 'Линия'], ['rect', '⬜', 'Квадрат'], ['circle', '🔴', 'Круг'], ['fill', '🪣', 'Заливка'], ['sticker', '⭐', 'Стикеры']];
    tools.innerHTML = TOOLS.map(function (t) {
      return '<button class="tool paintToolBtn' + (t[0] === self._tool ? ' on' : '') + '" data-tool="' + t[0] + '" title="' + t[2] + '" aria-label="' + t[2] + '" aria-pressed="' + (t[0] === self._tool) + '">' + t[1] + '</button>';
    }).join('');
    var stickers = $('#paintStickers');
    stickers.innerHTML = this.STICKERS.map(function (s, i) {
      return '<button class="stkDot' + (s === self._sticker ? ' on' : '') + '" data-st="' + i + '" aria-label="Стикер" aria-pressed="' + (s === self._sticker) + '">' + s + '</button>';
    }).join('');
    stickers.hidden = this._tool !== 'sticker';
    stickers.addEventListener('click', function (e) {
      var b = e.target.closest('[data-st]'); if (!b) return;
      self._sticker = self.STICKERS[parseInt(b.dataset.st, 10)];
      $$('#paintStickers .stkDot').forEach(function (x) { x.classList.toggle('on', x === b); });
      AudioFX.click();
    });

    colors.addEventListener('click', function (e) {
      var b = e.target.closest('[data-c]'); if (!b) return;
      self._color = b.dataset.c;
      if (self._tool === 'eraser') self.setTool('pen'); /* выбрали цвет — выходим из ластика */
      $$('#paintColors .colorDot').forEach(function (x) { x.classList.toggle('on', x === b); });
      AudioFX.click();
    });
    sizes.addEventListener('click', function (e) {
      var b = e.target.closest('[data-s]'); if (!b) return;
      self._size = parseInt(b.dataset.s, 10);
      $$('#paintSizes .sizeBtn').forEach(function (x) { x.classList.toggle('on', x === b); });
      AudioFX.click();
    });
    tools.addEventListener('click', function (e) {
      var b = e.target.closest('[data-tool]'); if (!b) return;
      self.setTool(b.dataset.tool);
    });
    $('#paintFillShape').addEventListener('click', function () {
      self._fillShape = !self._fillShape;
      this.setAttribute('aria-pressed', String(self._fillShape));
      this.classList.toggle('on', self._fillShape);
      AudioFX.click();
    });
    $('#paintClear').addEventListener('click', function () {
      self._fillWhite(); self._clearPreview();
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

  /* смена инструмента: если что-то рисовалось — корректно завершаем,
     чтобы «начал круг → переключил на карандаш» не оставляло мусора */
  setTool: function (t) {
    if (t === this._tool) return;
    AudioFX.click();
    if (this._drawing && this._shapeMode) { this._commitShape(); } /* недорисованная фигура остаётся как есть */
    this._drawing = false; this._shapeMode = false;
    this._tool = t;
    $$('#paintTools .paintToolBtn').forEach(function (b) {
      var on = b.dataset.tool === t;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    $('#paintStickers').hidden = t !== 'sticker'; /* палитра стикеров видна только с ними */
    this._clearPreview();
  },

  /* размеры: основной холст + прозрачный превью-слой той же площади */
  _resize: function (preserve) {
    var cv = $('#paintCanvas'), pv = $('#paintPreviewCanvas');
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
    pv.width = rect.width; pv.height = rect.height;
    this._pctx = pv.getContext('2d');
  },

  _fillWhite: function () {
    var cv = $('#paintCanvas');
    this._ctx.fillStyle = '#FFFFFF';
    this._ctx.fillRect(0, 0, cv.width, cv.height);
  },
  _clearPreview: function () {
    var pv = $('#paintPreviewCanvas');
    if (this._pctx && pv.width) this._pctx.clearRect(0, 0, pv.width, pv.height);
  },

  _pos: function (e) {
    var r = $('#paintCanvas').getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(e.clientX - r.left, r.width)),
      y: Math.max(0, Math.min(e.clientY - r.top, r.height))
    };
  },

  _isShape: function (t) { return t === 'line' || t === 'rect' || t === 'circle'; },

  _down: function (e) {
    if (!this._ctx) return;
    var p = this._pos(e);
    if (this._tool === 'sticker') { this._stamp(p.x, p.y); return; }
    if (this._tool === 'fill') {
      this.floodFill(Math.round(p.x), Math.round(p.y), this._color);
      AudioFX.click();
      return;
    }
    this._activeTool = this._tool; /* фиксируем инструмент на всё время касания */
    if (this._isShape(this._activeTool)) {
      this._shapeMode = true;
      this._sx = p.x; this._sy = p.y; this._cx = p.x; this._cy = p.y;
      this._drawing = true;
      this._clearPreview();
      return;
    }
    this._drawing = true;
    this._last = p;
    this._strokeSeg(p, p); /* точка */
    e.preventDefault();
  },

  _move: function (e) {
    if (!this._drawing) return;
    var p = this._pos(e);
    this._cx = p.x; this._cy = p.y;
    if (this._shapeMode) {
      /* черновик фигуры — только на превью-слое */
      this._clearPreview();
      this._drawShape(this._pctx, this._sx, this._sy, p.x, p.y, true);
      return;
    }
    this._strokeSeg(this._last, p);
    this._last = p;
    e.preventDefault();
  },

  _up: function () {
    if (!this._drawing) return;
    if (this._shapeMode) { this._commitShape(); return; }
    this._drawing = false;
  },

  /* фигура с превью переносится на основной холст */
  _commitShape: function () {
    this._drawShape(this._ctx, this._sx, this._sy, this._cx, this._cy, false);
    this._shapeMode = false;
    this._drawing = false;
    this._clearPreview();
  },

  _strokeSeg: function (a, b) {
    var ctx = this._ctx, tool = this._activeTool;
    var col = tool === 'eraser' ? '#FFFFFF' : this._color;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = col;
    function seg(x0, y0, x1, y1) {
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1 + 0.01, y1 + 0.01);
      ctx.stroke();
    }
    if (tool === 'pencil') {          /* тонкая полупрозрачная */
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = Math.max(1, this._size / 2);
      seg(a.x, a.y, b.x, b.y);
    } else if (tool === 'crayon') {   /* мелки: «пыльный» след из 5 смещённых проходов */
      ctx.lineWidth = this._size;
      for (var k = 0; k < 5; k++) {
        ctx.globalAlpha = 0.2;
        var jx = (Adapters.random() * 4 - 2), jy = (Adapters.random() * 4 - 2);
        seg(a.x + jx, a.y + jy, b.x + jx, b.y + jy);
      }
    } else if (tool === 'eraser') {   /* ластик = белая широкая кисть */
      ctx.globalAlpha = 1;
      ctx.lineWidth = this._size * 1.6;
      seg(a.x, a.y, b.x, b.y);
    } else {                          /* ручка: чёткая линия */
      ctx.globalAlpha = 1;
      ctx.lineWidth = this._size;
      seg(a.x, a.y, b.x, b.y);
    }
    ctx.globalAlpha = 1; /* сброс: дальше рисуем и экспортируем в полной непрозрачности */
  },

  /* линия / квадрат / круг: fill — если включён тумблер «Залить цветом» */
  _drawShape: function (ctx, x0, y0, x1, y1, draft) {
    var col = this._eraser ? '#FFFFFF' : this._color;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2, this._size);
    ctx.strokeStyle = col; ctx.fillStyle = col;
    if (draft) ctx.globalAlpha = 0.85;
    var x = Math.min(x0, x1), y = Math.min(y0, y1);
    var w = Math.abs(x1 - x0), h = Math.abs(y1 - y0);
    if (this._activeTool === 'line') {
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    } else if (this._activeTool === 'rect') {
      if (this._fillShape) ctx.fillRect(x, y, w, h); else ctx.strokeRect(x, y, w, h);
    } else if (this._activeTool === 'circle') {
      var r = Math.hypot(x1 - x0, y1 - y0);
      ctx.beginPath(); ctx.arc(x0, y0, r, 0, Math.PI * 2);
      if (this._fillShape) ctx.fill(); else ctx.stroke();
    }
    ctx.globalAlpha = 1;
  },

  /* ---------- Стикеры-штампы: эмодзи на холсте + DOM-всплывашка ---------- */
  _stamp: function (x, y) {
    var size = Math.round(28 + this._size * 2.2); /* размер стикера = размеру кисти */
    var ctx = this._ctx;
    ctx.font = size + 'px serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(this._sticker, x, y + size * 0.06);
    ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
    AudioFX.click();
    var r = $('#paintCanvas').getBoundingClientRect();
    var pop = document.createElement('span');
    pop.className = 'stickerPop';
    pop.textContent = this._sticker;
    pop.style.left = (r.left + x) + 'px';
    pop.style.top = (r.top + y) + 'px';
    pop.style.fontSize = Math.round(size * 0.7) + 'px';
    document.body.appendChild(pop);
    setTimeout(function () { pop.remove(); }, 400);
  },

  /* ---------- Заливка (flood fill, стековый, с допуском на антиалиасинг) ---------- */
  hexToRgb: function (hex) {
    var m = hex.replace('#', '');
    return { r: parseInt(m.substr(0, 2), 16), g: parseInt(m.substr(2, 2), 16), b: parseInt(m.substr(4, 2), 16) };
  },
  floodFill: function (x, y, hex) {
    var cv = $('#paintCanvas'), w = cv.width, h = cv.height;
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    var ctx = this._ctx;
    var img = ctx.getImageData(0, 0, w, h), data = img.data;
    var fill = this.hexToRgb(hex);
    var i0 = (y * w + x) * 4;
    var tr = data[i0], tg = data[i0 + 1], tb = data[i0 + 2];
    /* целевой цвет уже равен цвету заливки — выходим */
    if (tr === fill.r && tg === fill.g && tb === fill.b) return;
    var TOL = 48; /* допуск на сглаженные края линий — но не сквозь 3px+ strokes */
    function match(i) {
      return Math.abs(data[i] - tr) <= TOL && Math.abs(data[i + 1] - tg) <= TOL && Math.abs(data[i + 2] - tb) <= TOL;
    }
    var stack = [x, y];
    while (stack.length) {
      var cy = stack.pop(), cx = stack.pop();
      if (cx < 0 || cy < 0 || cx >= w || cy >= h) continue;
      var i = (cy * w + cx) * 4;
      if (!match(i)) continue;
      data[i] = fill.r; data[i + 1] = fill.g; data[i + 2] = fill.b; data[i + 3] = 255;
      stack.push(cx + 1, cy, cx - 1, cy, cx, cy + 1, cx, cy - 1);
    }
    ctx.putImageData(img, 0, 0);
  },

  /* ---------- сохранение в профиль ---------- */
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

  /* экспорт: уменьшение до 800px; globalAlpha уже сброшен после каждого штриха,
     так что экспорт всегда в полной непрозрачности */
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
    try { return out.toDataURL('image/webp', 0.6); }
    catch (e) { return out.toDataURL('image/png'); }
  }
};
