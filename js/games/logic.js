/* js/games/logic.js — «Логические цепочки»: найди закономерность в ряду фигур и продолжи его.
   Глобал: LogicGame (подключается в games/registry.js). Читает: $, Adapters, AudioFX, award, UI. */
'use strict';
var LogicGame = {
  id: 'logic', name: 'Логические цепочки', emoji: '🧠', color: '#8E44AD',
  skill: 'закономерности', desc: 'Найди закономерность в ряду фигур и выбери, какая фигура будет следующей.',
  artBg: 'linear-gradient(160deg,#EADDF7,#C9A0F0 55%,#8E44AD)',
  art: function () { return '<div style="font-size:50px;line-height:1">🧠</div>'; },

  _sequence: [], _answer: '', _options: [],
  _shapes: ['🔴', '🔵', '🟢', '🔺', '⭐', '🔶'],

  start: function () { this._bindRestart(); this.generateRound(); },
  cleanup: function () {},
  pause: function () {},
  resume: function () {},
  resize: function () {},

  _bindRestart: function () {
    if (this._bound) return;
    var self = this;
    $('#logicRestart').addEventListener('click', function () { AudioFX.click(); self.generateRound(); });
    this._bound = true;
  },

  generateRound: function () {
    var self = this;
    var type = Math.floor(Adapters.random() * 3);
    var s1 = this._shapes[Math.floor(Adapters.random() * this._shapes.length)];
    var s2 = this._shapes[Math.floor(Adapters.random() * this._shapes.length)];
    while (s1 === s2) s2 = this._shapes[Math.floor(Adapters.random() * this._shapes.length)];

    if (type === 0) { this._sequence = [s1, s2, s1, s2, s1]; this._answer = s2; }       // чередование
    else if (type === 1) { this._sequence = [s1, s1, s2, s2, s1]; this._answer = s1; } // пары
    else { this._sequence = [s1, s1, s2, s1, s1]; this._answer = s2; }                 // с «одиночкой»

    this._options = [this._answer];
    while (this._options.length < 3) {
      var opt = this._shapes[Math.floor(Adapters.random() * this._shapes.length)];
      if (this._options.indexOf(opt) === -1) this._options.push(opt);
    }
    this._options.sort(function () { return Adapters.random() - 0.5; });
    this._render();
  },

  _render: function () {
    var seqHost = $('#logicSequence'); seqHost.innerHTML = '';
    this._sequence.forEach(function (s) {
      var el = document.createElement('div');
      el.className = 'logic-item'; el.textContent = s;
      seqHost.appendChild(el);
    });
    var miss = document.createElement('div');
    miss.className = 'logic-item logic-miss'; miss.textContent = '?';
    seqHost.appendChild(miss);

    var optHost = $('#logicOptions'); optHost.innerHTML = '';
    this._options.forEach(function (opt) {
      var btn = document.createElement('button');
      btn.className = 'logic-opt'; btn.textContent = opt;
      btn.addEventListener('click', function () { LogicGame._check(opt, btn); });
      optHost.appendChild(btn);
    });
  },

  _check: function (opt, btn) {
    if (opt === this._answer) {
      btn.classList.add('right');
      AudioFX.success();
      var self = this;
      setTimeout(function () {
        award('logic', 3, ['Закономерность найдена!'], { score: 3 });
        UI.result.show({ emoji: '🧠', title: 'Верно!', stars: 3, lines: ['Ты нашёл правильную фигуру!'], replay: self.generateRound.bind(self) });
      }, 600);
    } else {
      btn.classList.add('wrong');
      AudioFX.wrong();
      setTimeout(function () { btn.classList.remove('wrong'); }, 500);
    }
  }
};
