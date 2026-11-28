/* js/audio-fx.js — механический сплит из app.js, секции: AudioFX: synthesized effects. Контракт: глобалы в window. */
'use strict';
/* ==================== AudioFX: synthesized effects ==================== */
var AudioFX = {
  ctx: null, master: null, windGain: null, muted: !S().settings.sound, volume: S().settings.volume,
  _wind: 0, _buf: null, onchange: null,
  init: function () {
    if (this.ctx) return;
    var AC = Adapters.audioCtor();
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    this.master.connect(this.ctx.destination);
    var len = this.ctx.sampleRate * 2, buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Adapters.random() * 2 - 1;
    this._buf = buf;
    var src = this.ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    var bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 480; bp.Q.value = .55;
    this.windGain = this.ctx.createGain(); this.windGain.gain.value = 0;
    src.connect(bp); bp.connect(this.windGain); this.windGain.connect(this.master); src.start();
  },
  apply: function () { if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, .02); },
  note: function (f, o) {
    o = o || {};
    if (!this.ctx) return;
    var now = this.ctx.currentTime + (o.t || 0), d = o.d || .22;
    var osc = this.ctx.createOscillator(), g = this.ctx.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(f, now);
    if (o.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, o.slide), now + d);
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(o.v || .4, now + .012);
    g.gain.exponentialRampToValueAtTime(.0001, now + d);
    osc.connect(g); g.connect(this.master); osc.start(now); osc.stop(now + d + .06);
  },
  noise: function (o) {
    o = o || {};
    if (!this.ctx || !this._buf) return;
    var now = this.ctx.currentTime + (o.t || 0), d = o.d || .1;
    var s = this.ctx.createBufferSource(); s.buffer = this._buf;
    var fl = this.ctx.createBiquadFilter(); fl.type = o.type || 'bandpass'; fl.frequency.value = o.f || 800;
    var g = this.ctx.createGain();
    g.gain.setValueAtTime(o.v || .3, now);
    g.gain.exponentialRampToValueAtTime(.0001, now + d);
    s.connect(fl); fl.connect(g); g.connect(this.master); s.start(now); s.stop(now + d + .05);
  },
  click: function () { this.note(700, { type: 'triangle', d: .06, v: .16 }); },
  chime: function () { this.note(1318, { d: .3, v: .22 }); this.note(1760, { t: .07, d: .34, v: .18 }); },
  chirp: function () { this.note(2400, { d: .08, v: .22, slide: 3200 }); this.note(3200, { t: .14, d: .08, v: .2, slide: 2400 }); },
  clap: function () { this.noise({ d: .07, v: .45, f: 1600 }); this.note(340, { d: .06, v: .2, type: 'triangle' }); },
  tick: function () { this.note(660, { d: .05, v: .1, type: 'triangle' }); },
  collect: function () { this.note(988, { d: .1, v: .28, type: 'triangle' }); this.note(1319, { t: .08, d: .2, v: .26, type: 'triangle' }); buzz(12); },
  miss: function () { this.noise({ d: .22, v: .12, type: 'highpass', f: 1800 }); },
  success: function () { var self = this;[523, 659, 784, 1047].forEach(function (f, i) { self.note(f, { t: i * .09, d: .3, v: .3, type: 'triangle' }); }); buzz(18); },
  fanfare: function () {
    var self = this;
    [523, 659, 784, 1047, 784, 1047, 1319].forEach(function (f, i) { self.note(f, { t: i * .12, d: .34, v: .3, type: 'triangle' }); });
    [523, 659, 784].forEach(function (f) { self.note(f, { t: .9, d: .9, v: .15 }); });
    this.noise({ t: .9, d: .5, v: .09, type: 'highpass', f: 5000 });
    buzz([15, 50, 15]);
  },
  wrong: function () { this.note(233, { d: .18, v: .2 }); this.note(174, { t: .14, d: .26, v: .2 }); buzz(30); },
  pop: function () { this.noise({ d: .14, v: .5, f: 900 }); this.note(500, { d: .2, v: .45, slide: 70 }); buzz([20, 40, 20]); },
  drumLow: function () { this.note(150, { d: .3, v: .7, slide: 55 }); this.noise({ d: .04, v: .22, type: 'lowpass', f: 300 }); buzz(10); },
  drumHigh: function () { this.note(830, { d: .08, v: .36, type: 'triangle' }); this.noise({ d: .03, v: .16, type: 'highpass', f: 3200 }); buzz(8); },
  bird: function () { this.note(2500, { d: .08, v: .09, slide: 3200 }); this.note(2800, { t: .13, d: .09, v: .08, slide: 2300 }); },
  pad: function () { var self = this;[262, 330, 392, 523].forEach(function (f, i) { self.note(f, { t: i * .35, d: 2.6, v: .04 }); }); },
  sticker: function () { var self = this;[784, 988, 1175, 1568].forEach(function (f, i) { self.note(f, { t: i * .08, d: .4, v: .26, type: 'triangle' }); }); buzz([15, 60, 15]); },
  setWind: function (v) { if (!this.windGain) return; this._wind = lerp(this._wind, v, .18); this.windGain.gain.value = this._wind * .42; },
  toggle: function () {
    this.muted = !this.muted;
    Store.dispatch({ type: 'settings/patch', payload: { sound: !this.muted } });
    this.apply();
    if (this.muted) KeshaVoice.stop();
    if (this.onchange) this.onchange();
    return this.muted;
  }
};
function initAudioOnce() { AudioFX.init(); if (AudioFX.ctx && AudioFX.ctx.state === 'suspended') AudioFX.ctx.resume(); }
document.addEventListener('pointerdown', initAudioOnce, { capture: true });
document.addEventListener('keydown', initAudioOnce, { capture: true });

