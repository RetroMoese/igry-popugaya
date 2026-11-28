/* js/ui/toast.js — механический сплит из app.js, секции: UI: toasts (шаг 3 заменит на модуль Toast). Контракт: глобалы в window. */
'use strict';
/* ==================== UI: toasts ==================== */
var UI = {};

UI.toast = function (msg, action) {
  var box = $('#toasts');
  while (box.children.length >= 3) box.firstChild.remove();
  var t = document.createElement('div');
  t.className = 'toast' + (action ? ' act' : '');
  var sp = document.createElement('span'); sp.textContent = msg; t.appendChild(sp);
  var timer;
  if (action) {
    var b = document.createElement('button'); b.textContent = action.label;
    b.addEventListener('click', function () { clearTimeout(timer); t.remove(); action.fn(); });
    t.appendChild(b);
  }
  box.appendChild(t);
  timer = setTimeout(function () { t.classList.add('out'); setTimeout(function () { t.remove(); }, 320); }, action ? 6500 : 2600);
};

