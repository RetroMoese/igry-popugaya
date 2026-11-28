/* js/music.js — фоновая музыка (джангл-тема). Создаёт глобал Music.
   Читает: Adapters (audioEl/storage), Store/Core (settings.music), S.
   Автоплей-политика: включение возможно только после первого жеста —
   модуль подписывается на первый pointerdown/keydown и продолжает сам. */
'use strict';
var Music = {
  src: 'assets/audio/background-jungle.mp3',
  volume: 0.28,
  el: null, _gestureBound: false,

  init: function () {
    if (this.el) return;
    var a = Adapters.audioEl(this.src);
    a.loop = true; a.preload = 'none'; a.volume = this.volume;
    this.el = a;
  },

  playing: function () { return !!(this.el && !this.el.paused); },

  /* применить настройку; calledFromGesture=false на старте — жест может понадобиться */
  apply: function (fromGesture) {
    var on = !!S().settings.music;
    this.init();
    if (on) {
      this.el.volume = this.volume;
      var p = this.el.play();
      if (p && p.catch) p.catch(function () {
        if (!fromGesture) Music._waitForGesture();
      });
    } else {
      this.el.pause();
    }
  },

  setOn: function (on) {
    Store.dispatch({ type: 'settings/patch', payload: { music: !!on } });
    this.apply(true);
  },

  /* браузер запретил автоплей — включаем при первом касании/клавише */
  _waitForGesture: function () {
    if (this._gestureBound) return;
    this._gestureBound = true;
    var self = this;
    var go = function () {
      document.removeEventListener('pointerdown', go);
      document.removeEventListener('keydown', go);
      self._gestureBound = false;
      if (S().settings.music) { self.el.volume = self.volume; self.el.play().catch(function () {}); }
    };
    document.addEventListener('pointerdown', go);
    document.addEventListener('keydown', go);
  }
};
