/* js/recorder.js — единый микрофонный поток + MediaRecorder (запись попыток для логопеда).
   Создаёт глобал Recorder. Читает: Adapters (media/error/now), AudioFX (ctx).
   Поток один на всех потребителей (Mic + запись) — второй getUserMedia не открываем.
   Клипы живут в памяти сессии (blob-URL); персист в IndexedDB — отдельная задача. */
'use strict';
var Recorder = {
  supported: typeof MediaRecorder !== 'undefined',
  stream: null, src: null,
  clips: [], rec: null, chunks: [], pid: null, startedAt: 0,
  _opening: null,

  /* общий доступ к микрофону: эхо/шумодав/AGC выключены — для дыхания важен честный сигнал */
  ensure: function () {
    var self = this;
    if (this.stream) return Promise.resolve(this.stream);
    if (this._opening) return this._opening;
    var md = Adapters.media();
    if (!md) return Promise.reject(new Error('no-media-devices'));
    this._opening = md.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
      .catch(function () { return md.getUserMedia({ audio: true }); })
      .then(function (stream) {
        AudioFX.init();
        if (!AudioFX.ctx) throw new Error('no audio context');
        var resume = AudioFX.ctx.state === 'suspended' ? AudioFX.ctx.resume() : Promise.resolve();
        return resume.then(function () {
          self.stream = stream;
          self.src = AudioFX.ctx.createMediaStreamSource(stream);
          self._opening = null;
          return stream;
        });
      })
      .catch(function (e) { self._opening = null; throw e; });
    return this._opening;
  },

  /* отпускаем поток, только если не идёт запись */
  release: function () {
    if (this.recording()) return;
    if (this.stream) this.stream.getTracks().forEach(function (t) { t.stop(); });
    if (this.src) try { this.src.disconnect(); } catch (e) {}
    this.stream = null; this.src = null;
  },

  recording: function () { return !!(this.rec && this.rec.state === 'recording'); },

  _mime: function () {
    var list = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
    for (var i = 0; i < list.length; i++) {
      try { if (MediaRecorder.isTypeSupported(list[i])) return list[i]; } catch (e) {}
    }
    return '';
  },

  start: function (pid) {
    var self = this;
    if (!this.supported) return Promise.resolve(false);
    return this.ensure().then(function () {
      if (self.recording()) return true;
      var mime = self._mime();
      try { self.rec = mime ? new MediaRecorder(self.stream, { mimeType: mime }) : new MediaRecorder(self.stream); }
      catch (e) { try { self.rec = new MediaRecorder(self.stream); } catch (e2) { Adapters.error('recorder', e2); return false; } }
      self.chunks = []; self.pid = pid || null; self.startedAt = Adapters.now();
      self.rec.ondataavailable = function (e) { if (e.data && e.data.size) self.chunks.push(e.data); };
      self.rec.start(15000); /* куски по 15 с — защита от обрыва браузера */
      return true;
    }).catch(function (e) { Adapters.error('recorder', e); return false; });
  },

  stop: function () {
    var self = this;
    if (!this.recording()) return Promise.resolve(null);
    var rec = this.rec, pid = this.pid, startedAt = this.startedAt;
    return new Promise(function (resolve) {
      rec.onstop = function () {
        try {
          var blob = new Blob(self.chunks, { type: rec.mimeType || 'audio/webm' });
          var clip = { pid: pid, startedAt: startedAt, endedAt: Adapters.now(), blob: blob, url: URL.createObjectURL(blob), size: blob.size, mime: rec.mimeType || 'audio/webm' };
          self.clips.push(clip);
          if (self.clips.length > 50) { URL.revokeObjectURL(self.clips[0].url); self.clips.shift(); } /* не раздуваем память */
          self.rec = null; self.chunks = [];
          resolve(clip);
        } catch (e) { Adapters.error('recorder-stop', e); self.rec = null; self.chunks = []; resolve(null); }
      };
      rec.stop();
    });
  }
};
