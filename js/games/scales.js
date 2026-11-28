/* js/games/scales.js — «Математические весы»: перетаскивай предметы на правую чашу,
   чтобы сумма совпала с весом на левой. Предметы — эмодзи (яблоко = 1, две ягоды = 2 …).
   Drag через window-слушатели (мышь и палец), без pointer capture; прилипание к чаше.
   Глобал: ScalesGame (подключается в games/registry.js). Читает: $, Adapters, AudioFX, award, UI. */
'use strict';
var ScalesGame = {
  id: 'scales', name: 'Математические весы', emoji: '⚖️', color: '#1F8A70',
  skill: 'счёт и композиция числа', desc: 'Перетаскивай предметы на правую чашу, чтобы сумма совпала с весом на левой.',
  artBg: 'linear-gradient(160deg,#D8F3E8,#7ED9BC 55%,#1F8A70)',
  art: function () { return '<div style="font-size:50px;line-height:1">⚖️</div>'; },

  /* предмет со значением N = N одинаковых эмодзи: считай и складывай */
  _EMOJI: { 1: '🍎', 2: '🍓', 3: '⭐', 4: '🎁', 5: '🍇', 6: '🐝', 7: '🍪' },

  target: 0, current: 0, isPlaying: false,
  _over: false, /* перебор уже был: второй подряд — проигрыш */
  _bound: false, _drag: null, _dx: 0, _dy: 0,

  start: function () { this._bind(); this.restart(); },
  cleanup: function () { this.isPlaying = false; this._dropCancel(); },
  pause: function () { this.isPlaying = false; },
  resume: function () { this.isPlaying = true; },
  resize: function () {},

  /* слушатели вешаем один за всё время страницы — повторный start() их не дублирует */
  _bind: function () {
    if (this._bound) return;
    var self = this, stage = $('#scalesStage');

    stage.addEventListener('pointerdown', function (e) {
      if (!self.isPlaying) return;
      var item = e.target.closest('.scale-weight');
      if (!item) return;
      var fromBowl = item.parentElement.id === 'scalesRightPan';
      if (fromBowl) {
        /* вытаскиваем обратно: сумма уменьшается, перебор может «рассосаться» */
        self.current -= parseInt(item.dataset.val, 10);
        self.checkBalance();
      }
      var rect = item.getBoundingClientRect();
      self._dx = e.clientX - rect.left; self._dy = e.clientY - rect.top;
      self._drag = item;
      item.classList.add('dragging');
      item.style.width = rect.width + 'px'; item.style.height = rect.height + 'px';
      item.style.margin = '0';
      item.style.position = 'fixed'; item.style.zIndex = '1000';
      item.style.left = (e.clientX - self._dx) + 'px'; item.style.top = (e.clientY - self._dy) + 'px';
      document.body.appendChild(item); /* над всем интерфейсом, ничего не обрезает */
      e.preventDefault();
    });

    window.addEventListener('pointermove', function (e) {
      if (!self._drag) return;
      self._drag.style.left = (e.clientX - self._dx) + 'px';
      self._drag.style.top = (e.clientY - self._dy) + 'px';
      e.preventDefault();
    });

    window.addEventListener('pointerup', function (e) {
      if (!self._drag) return;
      var item = self._drag; self._drag = null;
      var bowl = $('#scalesRightPan'), r = bowl.getBoundingClientRect();
      var hit = e.clientX >= r.left - 22 && e.clientX <= r.right + 22 && e.clientY >= r.top - 26 && e.clientY <= r.bottom + 18;
      item.classList.remove('dragging');
      self._dropX = e.clientX; self._dropY = e.clientY;
      if (hit) self._place(item); else self._return(item);
    });

    $('#scalesRestart').addEventListener('click', function () { AudioFX.click(); self.restart(); });
    this._bound = true;
  },

  /* прилипание к чаше: предмет возвращается в поток и «доскользывает» на место */
  _place: function (item) {
    var val = parseInt(item.dataset.val, 10);
    var dropX = this._dropX, dropY = this._dropY;
    item.style.cssText = ''; item.style.opacity = '0';
    $('#scalesRightPan').appendChild(item);
    var rect = item.getBoundingClientRect();
    item.style.transform = 'translate(' + (dropX - rect.left - rect.width / 2) + 'px,' + (dropY - rect.top - rect.height / 2) + 'px) scale(1.1)';
    item.style.transition = 'transform .18s ease-out, opacity .1s';
    item.style.opacity = '1';
    requestAnimationFrame(function () {
      item.style.transform = 'translate(0,0) scale(1)';
      setTimeout(function () { item.style.transition = ''; item.style.transform = ''; }, 220);
    });
    this.current += val;
    AudioFX.click();
    this.checkBalance();
  },

  _return: function (item) {
    item.style.cssText = '';
    $('#scalesPool').appendChild(item);
  },

  _dropCancel: function () {
    if (this._drag) { this._return(this._drag); this._drag = null; }
  },

  /* точка отпускания — для анимации прилипания */
  _dropX: 0, _dropY: 0,

  checkBalance: function () {
    var tilt = Math.max(-14, Math.min(14, (this.current - this.target) * 4.5));
    $('#scalesBeam').style.transform = 'translateX(-50%) rotate(' + tilt + 'deg)';
    $('#scalesRightDisplay').textContent = this.current;
    $('#scalesPanSum').textContent = this.current;
    if (this.current === this.target) {
      this._over = false;
      this.isPlaying = false;
      AudioFX.success(); UI.mascot.pose('happy');
      award('scales', 3, ['Уровень пройден! Весы уравновешены.'], { score: 3 });
      UI.result.show({ emoji: '⚖️', title: 'Идеальный баланс!', stars: 3, lines: ['Сумма совпала!'], replay: this.restart.bind(this) });
    } else if (this.current > this.target) {
      if (this._over) {
        /* второй перебор подряд — весы падают: проигрыш */
        this.isPlaying = false; this._over = false;
        AudioFX.wrong(); UI.mascot.pose('sad');
        UI.result.show({ emoji: '💥', title: 'Весы упали!', stars: 0, lines: ['Перебор два раза подряд.', 'Вытащи лишнее или нажми ↻'], replay: this.restart.bind(this) });
      } else {
        this._over = true;
        AudioFX.wrong();
        UI.toast('Перебор! Ещё один предмет — и весы упадут ⚖️', { label: 'Сброс', fn: this.restart.bind(this) });
      }
    } else {
      this._over = false; /* вытаскивание исправило перебор */
    }
  },

  restart: function () {
    if (!this._bound) this._bind();
    this._dropCancel();
    this._over = false;
    var ghost = document.querySelector('body > .scale-weight'); /* предмет, «застрявший» в руке */
    if (ghost) ghost.remove();
    this.current = 0;
    this.target = 3 + Math.floor(Adapters.random() * 5); /* 3–7 */
    $('#scalesLeftDisplay').textContent = this.target;
    $('#scalesRightDisplay').textContent = '0';
    $('#scalesPanSum').textContent = '0';
    $('#scalesBeam').style.transform = 'translateX(-50%) rotate(0deg)';
    var bowl = $('#scalesRightPan');
    bowl.querySelectorAll('.scale-weight').forEach(function (w) { w.remove(); });
    var pool = $('#scalesPool'); pool.innerHTML = '';
    for (var i = 1; i <= this.target; i++) {
      var w = document.createElement('div');
      w.className = 'scale-weight'; w.dataset.val = i;
      w.innerHTML = '<span class="wEmoji">' + this._EMOJI[i] + '</span><span class="wVal">' + i + '</span>';
      pool.appendChild(w);
    }
    this.isPlaying = true;
  }
};
