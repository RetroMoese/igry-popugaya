/* js/games/scales.js — «Математические весы»: drag-and-drop гирь на правую чашу,
   сумма должна совпасть с весом на левой. Чистый DOM + Pointer Events.
   Глобал: ScalesGame (подключается в games/registry.js). Читает: $, Adapters, AudioFX, award, UI. */
'use strict';
var ScalesGame = {
  id: 'scales', name: 'Математические весы', emoji: '⚖️', color: '#1F8A70',
  skill: 'счёт и композиция числа', desc: 'Перетаскивай гири на правую чашу, чтобы сумма совпала с весом на левой.',
  artBg: 'linear-gradient(160deg,#D8F3E8,#7ED9BC 55%,#1F8A70)',
  art: function () { return '<div style="font-size:50px;line-height:1">⚖️</div>'; },

  target: 0, current: 0, isPlaying: false, _dom: null,
  _drag: null, _dx: 0, _dy: 0,

  start: function () { this._bindDom(); this.restart(); },
  cleanup: function () { this.isPlaying = false; this._drag = null; },
  pause: function () { this.isPlaying = false; },
  resume: function () { this.isPlaying = true; },
  resize: function () {},

  /* слушатели вешаем один раз — повторный start() их не дублирует */
  _bindDom: function () {
    if (this._dom) return;
    var self = this, stage = $('#scalesStage'), pan = $('#scalesRightPan');
    stage.addEventListener('pointerdown', function (e) {
      var item = e.target.closest('.scale-weight');
      if (!item || !self.isPlaying || item.parentElement === pan) return; /* лежащую гирю не таскаем */
      self._drag = item;
      var rect = item.getBoundingClientRect();
      self._dx = e.clientX - rect.left; self._dy = e.clientY - rect.top;
      item.classList.add('dragging'); item.style.opacity = '1';
      item.style.position = 'fixed'; item.style.zIndex = '1000';
      item.style.left = (e.clientX - self._dx) + 'px'; item.style.top = (e.clientY - self._dy) + 'px';
      try { item.setPointerCapture(e.pointerId); } catch (err) {}
      e.preventDefault();
    });
    stage.addEventListener('pointermove', function (e) {
      if (!self._drag) return;
      self._drag.style.left = (e.clientX - self._dx) + 'px';
      self._drag.style.top = (e.clientY - self._dy) + 'px';
      e.preventDefault();
    });
    stage.addEventListener('pointerup', function (e) {
      if (!self._drag) return;
      var item = self._drag; self._drag = null;
      item.classList.remove('dragging');
      item.style.position = ''; item.style.left = ''; item.style.top = ''; item.style.zIndex = '';
      try { item.releasePointerCapture(e.pointerId); } catch (err) {}
      var r = pan.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
        pan.appendChild(item);
        self.current += parseInt(item.dataset.val, 10);
        self.checkBalance();
      }
    });
    $('#scalesRestart').addEventListener('click', function () { AudioFX.click(); self.restart(); });
    this._dom = { stage: stage, pan: pan };
  },

  checkBalance: function () {
    var tilt = Math.max(-15, Math.min(15, (this.current - this.target) * 5));
    $('#scalesBeam').style.transform = 'rotate(' + tilt + 'deg)';
    $('#scalesRightDisplay').textContent = this.current;
    if (this.current === this.target) {
      this.isPlaying = false;
      AudioFX.success(); UI.mascot.pose('happy');
      award('scales', 3, ['Уровень пройден! Весы уравновешены.'], { score: 3 });
      UI.result.show({ emoji: '⚖️', title: 'Идеальный баланс!', stars: 3, lines: ['Сумма совпала!'], replay: this.restart.bind(this) });
    } else if (this.current > this.target) {
      AudioFX.wrong();
      UI.toast('Перебор! Весы качнулись ⚖️', { label: 'Сброс', fn: this.restart.bind(this) });
    }
  },

  restart: function () {
    if (!this._dom) this._bindDom();
    this.current = 0;
    this.target = 3 + Math.floor(Adapters.random() * 5); /* 3–7 */
    $('#scalesLeftDisplay').textContent = this.target;
    $('#scalesRightDisplay').textContent = '0';
    $('#scalesBeam').style.transform = 'rotate(0deg)';
    $('#scalesRightPan').querySelectorAll('.scale-weight').forEach(function (w) { w.remove(); });
    var pool = $('#scalesPool'); pool.innerHTML = '';
    for (var i = 1; i <= this.target; i++) {
      var w = document.createElement('div');
      w.className = 'scale-weight'; w.dataset.val = i; w.textContent = i;
      pool.appendChild(w);
    }
    this.isPlaying = true;
  }
};
