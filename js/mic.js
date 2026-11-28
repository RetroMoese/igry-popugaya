/* js/mic.js — механический сплит из app.js, секции: Mic: airflow-only analysis. Контракт: глобалы в window. */
'use strict';
/* ==================== Mic: airflow-only analysis ==================== */
var Mic = {
  enabled: false, requesting: false, denied: false, cal: 0, calSum: 0, calN: 0,
  stream: null, src: null, anLow: null, anHigh: null, anRaw: null, bLow: null, bHigh: null, bRaw: null,
  level: 0, floor: .015, sens: S().settings.mic.defaultSens, voiceRatio: 0, airflow: 0, voiceOnly: false, onset: false,
  _env: 0, _armed: false, _lastOn: 0, onstate: null,
  emit: function (r) { if (this.onstate) this.onstate(r); },
  toggle: function () {
    var self = this;
    if (this.requesting) return;
    if (this.enabled) { this.stop(); this.emit('off'); return; }
    var md = Adapters.media();
    if (!md) { this.denied = true; this.emit('denied'); return; }
    this.requesting = true; this.denied = false; this.emit('req');
    md.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
      .catch(function () { return md.getUserMedia({ audio: true }); })
      .then(function (stream) {
        AudioFX.init();
        if (!AudioFX.ctx) throw new Error('no audio context');
        var resume = AudioFX.ctx.state === 'suspended' ? AudioFX.ctx.resume() : Promise.resolve();
        return resume.then(function () {
          var ctx = AudioFX.ctx;
          self.stream = stream;
          self.src = ctx.createMediaStreamSource(stream);
          /* breath band: lowpass 1100 -> highpass 250 -> analyserLow */
          var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1100; lp.Q.value = .7;
          var hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 250; hp.Q.value = .7;
          self.anLow = ctx.createAnalyser(); self.anLow.fftSize = 1024;
          self.src.connect(lp); lp.connect(hp); hp.connect(self.anLow);
          /* voice band: highpass 1500 -> analyserHigh */
          var vhp = ctx.createBiquadFilter(); vhp.type = 'highpass'; vhp.frequency.value = 1500; vhp.Q.value = .7;
          self.anHigh = ctx.createAnalyser(); self.anHigh.fftSize = 1024;
          self.src.connect(vhp); vhp.connect(self.anHigh);
          self.anRaw = ctx.createAnalyser(); self.anRaw.fftSize = 1024; self.src.connect(self.anRaw);
          self.bLow = new Uint8Array(1024); self.bHigh = new Uint8Array(1024); self.bRaw = new Uint8Array(1024);
          self.enabled = true; self.floor = .015; self.requesting = false; self.emit('on');
        });
      })
      .catch(function (e) { Adapters.error('mic', e); self.denied = true; self.enabled = false; self.requesting = false; self.emit('denied'); });
  },
  stop: function () {
    if (this.stream) this.stream.getTracks().forEach(function (t) { t.stop(); });
    if (this.src) try { this.src.disconnect(); } catch (e) {}
    this.stream = null; this.src = null; this.anLow = this.anHigh = this.anRaw = null;
    this.enabled = false; this.level = 0; this.cal = 0; this.voiceOnly = false; this.emit('state');
  },
  calibrate: function () {
    if (!this.enabled) { this.emit('cal-no-mic'); return; }
    this.cal = 1; this.calSum = 0; this.calN = 0; this.emit('cal-start');
  },
  rms: function (an, buf) {
    an.getByteTimeDomainData(buf);
    var s = 0;
    for (var i = 0; i < buf.length; i++) { var v = (buf[i] - 128) / 128; s += v * v; }
    return Math.sqrt(s / buf.length);
  },
  update: function (dt, now) {
    this.onset = false;
    if (!this.enabled || !this.anLow) { this.level = lerp(this.level, 0, 1 - Math.exp(-dt * 8)); this.voiceOnly = false; return; }
    var rmsLow = this.rms(this.anLow, this.bLow), rmsHigh = this.rms(this.anHigh, this.bHigh), raw = this.rms(this.anRaw, this.bRaw);
    if (this.cal > 0) {
      this.cal -= dt; this.calSum += rmsLow; this.calN++; this.level = 0;
      if (this.cal <= 0) { this.floor = clamp((this.calSum / Math.max(1, this.calN)) * 1.4, .008, .05); this.emit('cal-done'); }
      return;
    }
    this.floor += (Math.min(rmsLow, this.floor) - this.floor) * .03;
    this.floor = clamp(this.floor, .008, .05);
    var voiceRatio = rmsHigh / (rmsLow + rmsHigh + 1e-6);
    this.voiceRatio = voiceRatio;
    var airOnly = S().settings.mic.airOnly;
    var base = airOnly ? Math.max(0, rmsLow - this.floor) * this.sens * 12 : Math.max(0, raw - this.floor) * this.sens * 8;
    var airflow = clamp(base * (airOnly ? (1 - clamp(voiceRatio, 0, 1)) : 1), 0, 1);
    this.airflow = airflow;
    this.level = lerp(this.level, airflow, 1 - Math.exp(-dt * 8));
    this.voiceOnly = airOnly && voiceRatio > .6 && airflow < .1;
    /* syllable onset detector for the clap game */
    this._env = lerp(this._env, raw, 1 - Math.exp(-dt * 30));
    var th = Math.max(.05, this.floor * 3);
    if (this._env > th && !this._armed && now - this._lastOn > .22) { this.onset = true; this._armed = true; this._lastOn = now; }
    if (this._env < th * .6) this._armed = false;
  }
};

