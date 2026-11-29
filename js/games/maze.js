/* js/games/maze.js — «Сказочный лабиринт»: ведение пальцем/мышью строго по дорожке (Canvas 2D).
   Глобал: MazeGame (подключается в games/registry.js). Читает: $, AudioFX, award, UI.
   Отличие от первоисточника: window-слушатель pointerup ставится один раз,
   resize пересобирает уровень под новый размер холста. */
'use strict';
var MazeGame = {
  id: 'maze', name: 'Сказочный лабиринт', emoji: '🌀', color: '#B8860B',
  skill: 'моторика и самоконтроль', desc: 'Веди Кешу по золотой дорожке от старта к трофею — не выходи за край.',
  artBg: 'linear-gradient(160deg,#FFE9C2,#F2B23C 55%,#B8860B)',
  art: function () { return '<div style="font-size:50px;line-height:1">🌀</div>'; },

  _canvas: null, _ctx: null, _drawing: false, _won: false,
  _path: null, _start: null, _end: null, _pathWidth: 40, _boundUp: false, _boundCanvas: false,
  _last: null, _hintAt: 0, /* след + троттлинг подсказки старта */

  start: function () { this._init(); },
  cleanup: function () { this._drawing = false; },
  pause: function () { this._drawing = false; },
  resume: function () { this._draw(); },
  resize: function () { this._resize(); },

  _init: function () {
    var self = this;
    this._canvas = $('#mazeCanvas');
    this._ctx = this._canvas.getContext('2d');
    this._resize(); this._buildLevel();
    /* все слушатели — ровно один раз на страницу: каждый вход в игру
       иначе добавлял бы вторую копию (двойные тосты, двойная отрисовка) */
    if (!this._boundUp) {
      window.addEventListener('pointerup', function () { self._onUp(); });
      this._boundUp = true;
    }
    if (!this._boundCanvas) {
      this._canvas.addEventListener('pointerdown', function (e) { self._onDown(e); });
      this._canvas.addEventListener('pointermove', function (e) { self._onMove(e); });
      $('#mazeRestart').addEventListener('click', function () { AudioFX.click(); self._buildLevel(); });
      this._boundCanvas = true;
    }
  },

  _resize: function () {
    if (!this._canvas) return;
    var rect = this._canvas.parentElement.getBoundingClientRect();
    this._canvas.width = rect.width;
    this._canvas.height = rect.height;
    this._buildLevel();
  },

  _buildLevel: function () {
    this._won = false; this._drawing = false;
    var w = this._canvas.width, h = this._canvas.height;
    this._start = { x: 50, y: h - 50 };
    this._end = { x: w - 50, y: 50 };
    this._path = new Path2D();
    this._path.moveTo(this._start.x, this._start.y);
    this._path.lineTo(w / 2, this._start.y);
    this._path.lineTo(w / 2, h / 2);
    this._path.lineTo(w - 100, h / 2);
    this._path.lineTo(w - 100, this._end.y);
    this._path.lineTo(this._end.x, this._end.y);
    this._draw();
  },

  _draw: function () {
    var ctx = this._ctx;
    if (!ctx) return;
    ctx.clearRect(0, 0, this._canvas.width, this._canvas.height);
    ctx.fillStyle = '#1E6E46';
    ctx.fillRect(0, 0, this._canvas.width, this._canvas.height);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = '#FFF6E3'; ctx.lineWidth = this._pathWidth + 10; ctx.stroke(this._path);
    ctx.strokeStyle = '#FFC53D'; ctx.lineWidth = this._pathWidth; ctx.stroke(this._path);
    ctx.fillStyle = '#0E7DC2';
    ctx.beginPath(); ctx.arc(this._start.x, this._start.y, 15, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#E8332F';
    ctx.beginPath(); ctx.arc(this._end.x, this._end.y, 15, 0, Math.PI * 2); ctx.fill();
    ctx.font = '20px Arial';
    ctx.fillText('🦜', this._start.x - 10, this._start.y + 7);
    ctx.fillText('🏆', this._end.x - 10, this._end.y + 7);
  },

  /* курсор в виде круга: рисуем точку там, где ведут */
  _dot: function (x, y) {
    var ctx = this._ctx;
    ctx.beginPath(); ctx.arc(x, y, 11, 0, Math.PI * 2);
    ctx.fillStyle = '#FF4D5E'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = '#FFF6E3'; ctx.stroke();
  },

  _onDown: function (e) {
    if (this._won) return;
    var rect = this._canvas.getBoundingClientRect();
    var x = e.clientX - rect.left, y = e.clientY - rect.top;
    if (Math.hypot(x - this._start.x, y - this._start.y) < 44) {
      this._drawing = true; this._last = { x: x, y: y };
      this._dot(x, y);
      AudioFX.click();
    } else {
      /* молчание выглядело как «не рисует» — подсказываем, где старт */
      var now = Adapters.perf();
      if (!this._hintAt || now - this._hintAt > 2500) {
        this._hintAt = now;
        UI.toast('Начни с синего кружка 🦜', { label: 'К старту', fn: this._buildLevel.bind(this) });
      }
    }
  },

  _onMove: function (e) {
    if (!this._drawing || this._won) return;
    var rect = this._canvas.getBoundingClientRect();
    var x = e.clientX - rect.left, y = e.clientY - rect.top;
    if (!this._ctx.isPointInStroke(this._path, x, y)) {
      this._drawing = false;
      AudioFX.wrong();
      UI.toast('Вышел за линию 🌀', { label: 'Сначала', fn: this._buildLevel.bind(this) });
      return;
    }
    /* след: линия от прошлой точки + круг-курсор */
    var ctx = this._ctx;
    ctx.beginPath();
    ctx.moveTo(this._last.x, this._last.y);
    ctx.lineTo(x, y);
    ctx.lineWidth = 9; ctx.lineCap = 'round';
    ctx.strokeStyle = '#FF4D5E';
    ctx.stroke();
    this._dot(x, y);
    this._last = { x: x, y: y };
    if (Math.hypot(x - this._end.x, y - this._end.y) < 30) {
      this._drawing = false; this._won = true;
      AudioFX.success();
      award('maze', 3, ['Лабиринт пройден!'], { score: 3 });
      UI.result.show({ emoji: '🦜', title: 'Успех!', stars: 3, lines: ['Ты провёл Кешу к цели.'], replay: this._buildLevel.bind(this) });
    }
  },

  _onUp: function () {
    if (this._drawing && !this._won) {
      this._drawing = false;
      AudioFX.wrong();
      UI.toast('Отпустил палец — попробуй ещё 🌀', { label: 'Сначала', fn: this._buildLevel.bind(this) });
    }
  }
};
