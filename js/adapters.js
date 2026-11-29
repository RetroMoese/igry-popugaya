/* js/adapters.js — механический сплит из app.js, секции: шапка + Adapters (строки 1-35, без 7-8). */
'use strict';
// app.js — часть 1/3 (Adapters · Core · Store · DB · AudioFX · KeshaVoice · Mic · Achievements)
/* Игры Попугая — app.js
   Layers: Adapters -> Core (pure) -> Store -> DB -> AudioFX / KeshaVoice / Mic
           -> Achievements -> UI -> GameRegistry -> Cabinet.
   Core never touches DOM, window or storage: only Adapters do.
   Parts 1..3 form ONE IIFE — concatenate them in order into a single app.js. */

/* ==================== Adapters: the only platform boundary ==================== */
var Adapters = {
  storage: {
    get: function (k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { window.localStorage.setItem(k, v); return true; } catch (e) { return false; } },
    /* запись с обработкой QuotaExceededError: onQuota() даёт хозяину данных
       освободить место (выбросить старое), затем одна повторная попытка */
    setSafe: function (k, v, onQuota) {
      if (this.set(k, v)) return true;
      if (typeof onQuota === 'function') {
        try { onQuota(); if (this.set(k, v)) return true; } catch (e) {}
      }
      Adapters.error('storage', new Error('localStorage quota exceeded: ' + k));
      return false;
    },
    del: function (k) { try { window.localStorage.removeItem(k); } catch (e) {} }
  },
  now: function () { return Date.now(); },
  perf: function () { return (window.performance && performance.now) ? performance.now() : Date.now(); },
  raf: function (cb) { return window.requestAnimationFrame(cb); },
  caf: function (id) { window.cancelAnimationFrame(id); },
  audioCtor: function () { return window.AudioContext || window.webkitAudioContext || null; },
  media: function () { return (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) ? navigator.mediaDevices : null; },
  speech: function () { return ('speechSynthesis' in window) ? window.speechSynthesis : null; },
  utter: function (t) { return new SpeechSynthesisUtterance(t); },
  audioEl: function (url) { return new Audio(url); },
  subtle: function () { return (window.crypto && window.crypto.subtle) ? window.crypto.subtle : null; },
  random: function () { return Math.random(); },
  log: function () { try { console.log.apply(console, arguments); } catch (e) {} },
  error: function () { try { console.error.apply(console, arguments); } catch (e) {} },
  assert: function (cond, msg) { try { console.assert(cond, msg); } catch (e) {} }
};

var APP = { version: '4.0.0', build: '2026-11-20', key: 'tigra-v4', legacy: ['tigra-v3', 'kesha-v4', 'tigra-v2'] };
var DEV = location.protocol === 'file:' || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);

