/* js/mic.js — анализ «только выдох»: ВЧ-полоса ветра + жёсткий гейт голоса.
   ФИКС: старая «воздушная» полоса 250–1100 Гц захватывала первую форманту гласных
   (300–800 Гц), и кораблик/шарик реагировали на речь. Теперь ветер берётся из
   1800–8000 Гц (шум выдоха), а голос (НЧ-форманты или пиковый спектр) даёт жёсткий
   ноль, а не ослабление. Публичный API прежний: level/onset/toggle/stop/calibrate/onstate.
   Создаёт глобал Mic. Читает: Recorder (общий поток), AudioFX, Store, Adapters, utils. */
'use strict';
var Mic = {
  enabled: false, requesting: false, denied: false, cal: 0, calW: 0, calV: 0, calN: 0,
  anWind: null, anVoice: null, anRaw: null, bWind: null, bVoice: null, bRaw: null, bSpec: null,
  _windIn: null, _voiceIn: null,
  level: 0, floorWind: .01, floorVoice: .01, sens: S().settings.mic.defaultSens,
  voiceRatio: 0, airflow: 0, voiceOnly: false, onset: false,
  _env: 0, _armed: false, _lastOn: 0, onstate: null,
  emit: function (r) { if (this.onstate) this.onstate(r); },
  toggle: function () {
    var self = this;
    if (this.requesting) return;
    if (this.enabled) { this.stop(); this.emit('off'); return; }
    if (!Adapters.media()) { this.denied = true; this.emit('denied'); return; }
    this.requesting = true; this.denied = false; this.emit('req');
    Recorder.ensure()
      .then(function () {
        var ctx = AudioFX.ctx, src = Recorder.src;
        /* полоса ВЕТРА: highpass 1800 -> lowpass 8000 (широкополосный шум выдоха) */
        var hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1800; hp.Q.value = .7;
        var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 8000; lp.Q.value = .7;
        self.anWind = ctx.createAnalyser(); self.anWind.fftSize = 1024;
        src.connect(hp); hp.connect(lp); lp.connect(self.anWind);
        self._windIn = hp;
        /* полоса ГОЛОСА: lowpass 1100 (форманты гласных) */
        var vlp = ctx.createBiquadFilter(); vlp.type = 'lowpass'; vlp.frequency.value = 1100; vlp.Q.value = .7;
        self.anVoice = ctx.createAnalyser(); self.anVoice.fftSize = 1024;
        src.connect(vlp); vlp.connect(self.anVoice);
        self._voiceIn = vlp;
        /* общий сигнал: onset-детектор слогов для игры «хлопки» */
        self.anRaw = ctx.createAnalyser(); self.anRaw.fftSize = 1024; src.connect(self.anRaw);
        self.bWind = new Uint8Array(1024); self.bVoice = new Uint8Array(1024); self.bRaw = new Uint8Array(1024);
        self.bSpec = new Uint8Array(self.anWind.frequencyBinCount);
        self.enabled = true; self.floorWind = .01; self.floorVoice = .01; self.requesting = false; self.emit('on');
      })
      .catch(function (e) { Adapters.error('mic', e); self.denied = true; self.enabled = false; self.requesting = false; self.emit('denied'); });
  },
  stop: function () {
    if (this._windIn) try { this._windIn.disconnect(); } catch (e) {}
    if (this._voiceIn) try { this._voiceIn.disconnect(); } catch (e) {}
    if (this.anRaw) try { this.anRaw.disconnect(); } catch (e) {}
    this._windIn = this._voiceIn = null;
    this.anWind = this.anVoice = this.anRaw = null; this.bSpec = null;
    this.enabled = false; this.level = 0; this.cal = 0; this.voiceOnly = false;
    Recorder.release();
    this.emit('state');
  },
  calibrate: function () {
    if (!this.enabled) { this.emit('cal-no-mic'); return; }
    this.cal = 1; this.calW = 0; this.calV = 0; this.calN = 0; this.emit('cal-start');
  },
  rms: function (an, buf) {
    an.getByteTimeDomainData(buf);
    var s = 0;
    for (var i = 0; i < buf.length; i++) { var v = (buf[i] - 128) / 128; s += v * v; }
    return Math.sqrt(s / buf.length);
  },
  /* спектральная плоскостность в полосе ветра: у выдоха спектр плоский (~0.3-0.6),
     у гласных пиковый (<0.15) — второй независимый признак «не голос» */
  flatness: function () {
    this.anWind.getByteFrequencyData(this.bSpec);
    var n = this.bSpec.length, sum = 0, logSum = 0, cnt = 0;
    var binHz = AudioFX.ctx.sampleRate / (2 * n);
    var from = Math.max(1, Math.floor(1800 / binHz)), to = Math.min(n - 1, Math.ceil(8000 / binHz));
    for (var i = from; i <= to; i++) { var v = this.bSpec[i] / 255 + 1e-6; sum += v; logSum += Math.log(v); cnt++; }
    if (!cnt) return 0;
    return Math.exp(logSum / cnt) / (sum / cnt);
  },
  update: function (dt, now) {
    this.onset = false;
    if (!this.enabled || !this.anWind) { this.level = lerp(this.level, 0, 1 - Math.exp(-dt * 8)); this.voiceOnly = false; return; }
    var rmsWind = this.rms(this.anWind, this.bWind), rmsVoice = this.rms(this.anVoice, this.bVoice), raw = this.rms(this.anRaw, this.bRaw);
    if (this.cal > 0) {
      this.cal -= dt; this.calW += rmsWind; this.calV += rmsVoice; this.calN++; this.level = 0;
      if (this.cal <= 0) {
        this.floorWind = clamp((this.calW / Math.max(1, this.calN)) * 1.4, .006, .05);
        this.floorVoice = clamp((this.calV / Math.max(1, this.calN)) * 1.4, .008, .06);
        this.emit('cal-done');
      }
      return;
    }
    this.floorWind += (Math.min(rmsWind, this.floorWind) - this.floorWind) * .03;
    this.floorWind = clamp(this.floorWind, .006, .05);
    this.floorVoice += (Math.min(rmsVoice, this.floorVoice) - this.floorVoice) * .03;
    this.floorVoice = clamp(this.floorVoice, .008, .06);
    var wind = clamp((rmsWind - this.floorWind) * this.sens * 10, 0, 1);
    var voice = clamp((rmsVoice - this.floorVoice) * 8, 0, 1);
    var flat = this.flatness();
    /* ГОЛОС = жёсткий ноль: форманты в НЧ-полосе либо пиковый спектр при слабом ВЧ */
    var isVoice = voice > .12 && (flat < .18 || wind < voice * .8);
    this.voiceRatio = voice / (wind + voice + 1e-6);
    this.airflow = isVoice ? 0 : wind;
    /* на голос гасим быстро (rate 22), на выдох — плавно (rate 8) */
    this.level = lerp(this.level, this.airflow, 1 - Math.exp(-dt * (isVoice ? 22 : 8)));
    this.voiceOnly = isVoice && this.level < .1;
    /* syllable onset detector (raw) — без изменений */
    this._env = lerp(this._env, raw, 1 - Math.exp(-dt * 30));
    var th = Math.max(.05, this.floorVoice * 3);
    if (this._env > th && !this._armed && now - this._lastOn > .22) { this.onset = true; this._armed = true; this._lastOn = now; }
    if (this._env < th * .6) this._armed = false;
  }
};
