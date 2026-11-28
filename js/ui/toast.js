/* js/ui/toast.js — модуль всплывающих уведомлений (замена старого UI.toast из app.js:1055).
   Создаёт глобалы: UI, Toast. Читает: $ (utils), AudioFX (опционально).
   Старая сигнатура UI.toast(msg, action) сохранена — вызовы из игр/кабинета не переписаны. */
'use strict';
var UI = {};

var Toast = (function () {
  var MAX = 3;                 // максимум на экране одновременно
  var queue = [];              // FIFO: уведомления не теряются
  var KINDS = {
    reward: { emoji: '🏆', sound: 'chime', cls: 't-reward' },
    stars:  { emoji: '⭐', sound: 'chime', cls: 't-stars' },
    streak: { emoji: '🔥', sound: 'double', cls: 't-streak' },
    info:   { emoji: '🦜', sound: 'chirp', cls: 't-info' },
    warn:   { emoji: '⚠️', sound: 'chirp', cls: 't-warn' }
  };

  function box() { return $('#toasts'); }

  function sfx(name) {
    if (typeof AudioFX === 'undefined' || !AudioFX.ctx) return;
    if (name === 'chime') AudioFX.chime();
    else if (name === 'double') { AudioFX.chirp(); setTimeout(function () { AudioFX.chirp(); }, 180); }
    else AudioFX.chirp();
  }

  function mount(o) {
    var kind = KINDS[o.kind] || KINDS.info;
    var t = document.createElement('div');
    t.className = 'toast ' + kind.cls + (o.action ? ' act' : '');
    t.setAttribute('role', 'status');

    var ic = document.createElement('span');
    ic.className = 'tEmoji';
    ic.textContent = o.emoji || kind.emoji;
    t.appendChild(ic);

    var body = document.createElement('div');
    body.className = 'tBody';
    if (o.title) { var b = document.createElement('b'); b.textContent = o.title; body.appendChild(b); }
    if (o.text) { var s = document.createElement('span'); s.textContent = o.text; body.appendChild(s); }
    t.appendChild(body);

    var gone = false, timer;
    function close() {
      if (gone) return; gone = true;
      clearTimeout(timer);
      t.classList.add('out');
      setTimeout(function () { t.remove(); pump(); }, 320);
    }
    t.addEventListener('click', close);
    t.addEventListener('mouseenter', function () { clearTimeout(timer); });
    t.addEventListener('mouseleave', function () { timer = setTimeout(close, 1500); });

    if (o.action) {
      var btn = document.createElement('button');
      btn.className = 'tAct';
      btn.textContent = o.action.label;
      btn.addEventListener('click', function (e) { e.stopPropagation(); close(); o.action.fn(); });
      t.appendChild(btn);
    }

    box().appendChild(t);
    sfx(kind.sound);
    timer = setTimeout(close, o.timeout || (o.action ? 6500 : 2600));
  }

  /* держим на экране не больше MAX, остальное ждёт в очереди */
  function pump() {
    if (queue.length && box().children.length < MAX) mount(queue.shift());
  }

  return {
    show: function (opts) {
      if (box().children.length >= MAX) queue.push(opts);
      else mount(opts);
    },
    reward: function (name, emoji) { this.show({ kind: 'reward', emoji: emoji || '🏆', title: 'Новая награда!', text: name }); },
    stars:  function (n, text) { this.show({ kind: 'stars', title: '+' + n + ' ⭐', text: text || '' }); },
    streak: function (days) { this.show({ kind: 'streak', title: 'Серия ' + days + ' ' + (days === 1 ? 'день' : 'дня') + ' подряд!', text: 'Не останавливайся 🦜' }); },
    info:   function (msg, action) { this.show({ kind: 'info', text: msg, action: action }); }
  };
})();

/* Шим совместимости: все 20+ старых вызовов UI.toast(msg, action) работают как прежде. */
UI.toast = function (msg, action) { Toast.info(msg, action); };
