/* js/kesha-voice.js — механический сплит из app.js, секции: KeshaVoice: MP3 first, SpeechSynthesis fallback. Контракт: глобалы в window. */
'use strict';
/* ==================== KeshaVoice: MP3 first, SpeechSynthesis fallback ==================== */
var KeshaVoice = {
  manifest: {
    'game.welcome': 'assets/audio/game-welcome.mp3',
    'welcome.back': 'assets/audio/welcome-back.mp3',
    'ship.intro': 'assets/audio/ship-intro.mp3', 'ship.hint': 'assets/audio/ship-hint.mp3', 'ship.outtro': 'assets/audio/ship-outtro.mp3',
    'odd.intro': 'assets/audio/odd-intro.mp3', 'odd.hint': 'assets/audio/odd-hint.mp3', 'odd.outtro': 'assets/audio/odd-outtro.mp3',
    'balloon.intro': 'assets/audio/balloon-intro.mp3', 'balloon.hint': 'assets/audio/balloon-hint.mp3', 'balloon.outtro': 'assets/audio/balloon-outtro.mp3',
    'rhythm.intro': 'assets/audio/rhythm-intro.mp3', 'rhythm.hint': 'assets/audio/rhythm-hint.mp3', 'rhythm.outtro': 'assets/audio/rhythm-outtro.mp3',
    'hard.intro': 'assets/audio/hard-intro.mp3', 'hard.hint': 'assets/audio/hard-hint.mp3', 'hard.outtro': 'assets/audio/hard-outtro.mp3',
    'syll.intro': 'assets/audio/syll-intro.mp3', 'syll.hint': 'assets/audio/syll-hint.mp3', 'syll.outtro': 'assets/audio/syll-outtro.mp3',
    'math.intro': 'assets/audio/math-intro.mp3', 'math.hint': 'assets/audio/math-hint.mp3', 'math.outtro': 'assets/audio/math-outtro.mp3',
    'praise.round.1': 'assets/audio/praise-round-1.mp3', 'praise.round.2': 'assets/audio/praise-round-2.mp3',
    'praise.round.3': 'assets/audio/praise-round-3.mp3', 'praise.round.4': 'assets/audio/praise-round-4.mp3',
    'praise.round.5': 'assets/audio/praise-round-5.mp3',
    'praise.streak': 'assets/audio/praise-streak.mp3', 'praise.perfect': 'assets/audio/praise-perfect.mp3',
    'praise.gameWin': 'assets/audio/praise-gameWin.mp3', 'praise.sticker': 'assets/audio/praise-sticker.mp3',
    'nav.backToGames': 'assets/audio/nav-backToGames.mp3', 'nav.cabinet': 'assets/audio/nav-cabinet.mp3',
    'nav.pause': 'assets/audio/nav-pause.mp3', 'nav.resume': 'assets/audio/nav-resume.mp3',
    'onboarding.step1': 'assets/audio/onboarding-step1.mp3', 'onboarding.step2': 'assets/audio/onboarding-step2.mp3',
    'onboarding.done': 'assets/audio/onboarding-done.mp3',
    'mic.requested': 'assets/audio/mic-requested.mp3', 'mic.denied': 'assets/audio/mic-denied.mp3', 'mic.ready': 'assets/audio/mic-ready.mp3',
    'session.start': 'assets/audio/session-start.mp3', 'session.end': 'assets/audio/session-end.mp3'
  },
  neuralReady: null, missing: {}, played: 0, _audio: null, _playing: false, _listeners: [],
  onChange: function (fn) { this._listeners.push(fn); },
  emit: function () { var self = this; this._listeners.forEach(function (f) { try { f(self._playing); } catch (e) {} }); },
  probe: function () {
    var self = this, url = this.manifest['game.welcome'], done = false;
    if (!url) { this.neuralReady = false; return; }
    var a = Adapters.audioEl(url);
    function finish(ok) { if (done) return; done = true; self.neuralReady = ok; if (!ok) self.missing['game.welcome'] = true; }
    a.addEventListener('canplaythrough', function () { finish(true); });
    a.addEventListener('error', function () { finish(false); });
    a.preload = 'auto';
    setTimeout(function () { finish(self.neuralReady === true); }, 2500);
    try { a.load(); } catch (e) { finish(false); }
  },
  isPlaying: function () { return this._playing; },
  stop: function () {
    if (this._audio) { try { this._audio.pause(); this._audio.currentTime = 0; } catch (e) {} this._audio = null; }
    var sp = Adapters.speech();
    if (sp) sp.cancel();
    if (this._playing) { this._playing = false; this.emit(); }
  },
  sayText: function (text, opt) {
    opt = opt || {};
    var sp = Adapters.speech(), st = S().settings, self = this;
    if (!sp || !st.voice.enabled || AudioFX.muted) return false;
    sp.cancel();
    var u = Adapters.utter(text);
    u.lang = 'ru-RU';
    u.rate = clamp(opt.rate || st.voice.rate, .6, 1.2);
    u.pitch = 1.08;
    var voices = sp.getVoices();
    var v = voices.filter(function (x) { return x.voiceURI === st.voice.voiceId; })[0] || voices.filter(function (x) { return /ru/i.test(x.lang); })[0];
    if (v) u.voice = v;
    this._playing = true; this.emit();
    u.onend = u.onerror = function () { self._playing = false; self.emit(); if (opt.onEnd) opt.onEnd(); };
    sp.speak(u);
    return true;
  },
  say: function (key, opt) {
    opt = opt || {};
    var st = S().settings, text = opt.fallbackText || '', self = this;
    this.stop();
    if (AudioFX.muted || !st.voice.enabled) { if (opt.onEnd) setTimeout(opt.onEnd, 400); return false; }
    var url = (st.voice.engine === 'neural') ? this.manifest[key] : null;
    if (url && !this.missing[key]) {
      var a = Adapters.audioEl(url);
      this._audio = a; this._playing = true; this.emit();
      a.volume = clamp(AudioFX.volume, 0, 1);
      a.onended = function () { self._playing = false; self._audio = null; self.emit(); self.played++; if (opt.onEnd) opt.onEnd(); };
      a.onerror = function () {
        self.missing[key] = true; self.neuralReady = false; self._audio = null; self._playing = false; self.emit();
        if (!self.sayText(text, opt) && opt.onEnd) setTimeout(opt.onEnd, 400);
      };
      var pr = a.play();
      if (pr && pr.catch) pr.catch(function () {
        self.missing[key] = true; self._playing = false; self.emit();
        if (!self.sayText(text, opt) && opt.onEnd) setTimeout(opt.onEnd, 400);
      });
      return true;
    }
    if (!this.sayText(text, opt)) { if (opt.onEnd) setTimeout(opt.onEnd, 400); return false; }
    return true;
  }
};
KeshaVoice.probe();
/* Legacy helper kept for call sites that only need browser speech. */
function speak(text, btn, rate) {
  var ok = KeshaVoice.sayText(text, { rate: rate });
  if (btn && ok) {
    btn.classList.add('talking');
    setTimeout(function () { btn.classList.remove('talking'); }, 1200);
  }
  return ok;
}

