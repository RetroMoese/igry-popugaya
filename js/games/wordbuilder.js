/* js/games/wordbuilder.js — «Собери слово»: картинки-подсказки, первые буквы
   которых складываются в загаданное слово. Ребёнок выбирает буквы-пузыри
   по порядку; неверная буква трясётся, верная встаёт в слот (popIn).
   Победа: оверлей с эмодзи-ответом, конфетти, award 3★ за каждый раунд.
   Глобал: WordBuilderGame (подключается в games/registry.js).
   Читает: Core.WORDBUILDER_DATA, $, $$, Adapters, AudioFX, KeshaVoice, award, UI. */
'use strict';
var WordBuilderGame = {
  id: 'wordbuilder', name: 'Собери слово', emoji: '🔤', color: '#0E7DC2',
  skill: 'чтение и звуковой анализ', desc: 'Картинки подскажут буквы — собери из них секретное слово!',
  artBg: 'linear-gradient(160deg,#D6ECFF,#7FC6F2 55%,#0E7DC2)',
  art: function () { return '<div style="font-size:50px;line-height:1">🔤</div>'; },

  _bound: false, _puzzle: null, _idx: 0, _lock: false,

  start: function () { this._bind(); this.restart(); },
  cleanup: function () { this._lock = false; },
  pause: function () { this._lock = true; },
  resume: function () { this._lock = false; },
  resize: function () {},

  /* слушатели — один раз на страницу */
  _bind: function () {
    if (this._bound) return;
    var self = this;
    $('#wbPool').addEventListener('click', function (e) {
      var b = e.target.closest('.wbBubble');
      if (b) self.onBubble(b);
    });
    /* озвучка картинок — делегирование тут, а не в renderImages:
       иначе каждый рестарт добавлял бы копию слушателя (утечка) */
    $('#wbImages').addEventListener('click', function (e) {
      var b = e.target.closest('.wbSay');
      if (b) KeshaVoice.say('wb.' + b.dataset.say, { fallbackText: b.dataset.say });
    });
    $('#wbRestart').addEventListener('click', function () { AudioFX.click(); self.restart(); });
    $('#wbNext').addEventListener('click', function () { AudioFX.click(); self.restart(); });
    this._bound = true;
  },

  restart: function () {
    if (!this._bound) this._bind();
    this._lock = false;
    this._idx = 0;
    var data = Core.WORDBUILDER_DATA;
    this._puzzle = data[Math.floor(Adapters.random() * data.length)];
    document.getElementById('wbAnswer').hidden = true;
    document.getElementById('wbAnswer').classList.remove('show');
    this.renderImages();
    this.renderSlots();
    this.renderPool();
  },

  renderImages: function () {
    var host = $('#wbImages');
    host.innerHTML = '';
    this._puzzle.letters.forEach(function (l) {
      var card = document.createElement('div');
      card.className = 'wb-imgCard';
      card.innerHTML =
        '<button class="wbSay" data-say="' + esc(l.name) + '" aria-label="Кеша произнесёт: ' + esc(l.name) + '">🔊</button>' +
        '<div class="wbe">' + l.emoji + '</div>' +
        '<div class="wbPlate"><span>?</span></div>';
      host.appendChild(card);
    });
  },

  renderSlots: function () {
    var host = $('#wbSlots');
    host.innerHTML = '';
    this._puzzle.word.split('').forEach(function (_, i) {
      var s = document.createElement('div');
      s.className = 'wbSlot' + (i === 0 ? ' cur' : '');
      s.dataset.i = i;
      host.appendChild(s);
    });
  },

  /* буквы слова в перемешку + 2 буквы-обманки из других загадок */
  renderPool: function () {
    var host = $('#wbPool');
    host.innerHTML = '';
    var chars = this._puzzle.word.split('');
    var others = [];
    Core.WORDBUILDER_DATA.forEach(function (p) {
      if (p.word === this._puzzle.word) return;
      p.letters.forEach(function (l) {
        if (chars.indexOf(l.char) < 0 && others.indexOf(l.char) < 0) others.push(l.char);
      });
    }, this);
    while (others.length > 2) others.splice(Math.floor(Adapters.random() * others.length), 1);
    var all = chars.concat(others);
    /* перемешивание */
    for (var i = all.length - 1; i > 0; i--) {
      var j = Math.floor(Adapters.random() * (i + 1));
      var t = all[i]; all[i] = all[j]; all[j] = t;
    }
    all.forEach(function (c) {
      var b = document.createElement('button');
      b.className = 'wbBubble';
      b.dataset.char = c;
      b.textContent = c;
      b.setAttribute('aria-label', 'Буква ' + c);
      host.appendChild(b);
    });
  },

  onBubble: function (bubble) {
    if (this._lock) return;
    var self = this;
    var need = this._puzzle.letters[this._idx];
    var slots = $$('#wbSlots .wbSlot');
    if (bubble.dataset.char === need.char) {
      /* верная буква: призрачная буква летит из пузыря в слот по дуге */
      var slot = slots[this._idx];
      var place = function () {
        bubble.classList.add('used');
        slot.classList.add('filled');
        slot.classList.remove('cur');
        slot.innerHTML = '<span class="popIn">' + need.char + '</span>';
        var plate = $$('#wbImages .wb-imgCard')[self._idx];
        if (plate) { plate.classList.add('solved'); plate.querySelector('.wbPlate').innerHTML = '<span>' + need.char + '</span>'; }
        AudioFX.click();
        self._idx++;
        if (slots[self._idx]) slots[self._idx].classList.add('cur');
        if (self._idx >= self._puzzle.word.length) self.win();
      };
      var reduced = (typeof reducedMotion === 'function' && reducedMotion());
      if (!reduced && typeof bubble.animate === 'function') {
        this._flyLetter(bubble, slot, need.char, place);
      } else place();
    } else {
      /* неверная буква: трясём пузырь, ничего не ставим */
      bubble.classList.remove('wrong');
      void bubble.offsetWidth;
      bubble.classList.add('wrong');
      AudioFX.wrong();
    }
  },

  /* призрачная буква летит из пузыря в слот по дуге (Web Animations API) */
  _flyLetter: function (bubble, slot, ch, onDone) {
    var b = bubble.getBoundingClientRect();
    var s = slot.getBoundingClientRect();
    var fly = document.createElement('div');
    fly.className = 'wbFly';
    fly.textContent = ch;
    fly.style.left = (b.left + b.width / 2 - 30) + 'px';
    fly.style.top = (b.top + b.height / 2 - 30) + 'px';
    document.body.appendChild(fly);
    var dx = (s.left + s.width / 2) - (b.left + b.width / 2);
    var dy = (s.top + s.height / 2) - (b.top + b.height / 2);
    var arc = Math.min(90, Math.abs(dx) * 0.3 + 30); /* дуга вверх */
    var anim = fly.animate([
      { transform: 'translate(0,0) scale(1.05)', opacity: 1 },
      { transform: 'translate(' + dx * 0.5 + 'px,' + (dy * 0.5 - arc) + 'px) scale(1.18)', opacity: 1, offset: 0.55 },
      { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(0.72)', opacity: 0.9 }
    ], { duration: 430, easing: 'cubic-bezier(.3,.7,.4,1)' });
    anim.onfinish = function () { fly.remove(); onDone(); };
  },

  win: function () {
    this._lock = true;
    var word = this._puzzle.word;
    AudioFX.fanfare();
    UI.confetti.rain(70);
    UI.mascot.pose('happy');
    KeshaVoice.say('wb.done', { fallbackText: 'Молодец! Ты собрал слово ' + word + '!' });
    award('wordbuilder', 3, ['Слово собрано: ' + word], { score: 3 });
    var ov = document.getElementById('wbAnswer');
    document.getElementById('wbAnswerEmoji').textContent = this._puzzle.answerEmoji;
    document.getElementById('wbAnswerWord').textContent = word;
    ov.hidden = false;
    ov.classList.add('show');
  }
};
