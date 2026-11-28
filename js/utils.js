/* js/utils.js — механический сплит из app.js, секции: utils. Контракт: глобалы в window. */
'use strict';
/* ==================== utils ==================== */
function $(s) { return document.querySelector(s); }
function $$(s) { return Array.prototype.slice.call(document.querySelectorAll(s)); }
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
var TAU = Math.PI * 2;
function uid() { return Math.random().toString(36).slice(2, 9); }
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function shuffle(a, rng) {
  var r = rng || Math.random, out = a.slice(), i, j, t;
  for (i = out.length - 1; i > 0; i--) { j = Math.floor(r() * (i + 1)); t = out[i]; out[i] = out[j]; out[j] = t; }
  return out;
}
/* Deterministic PRNG: same seed -> same round (portable to C# System.Random). */
function mulberry32(seed) {
  var a = seed >>> 0;
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    var t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function starPath(c, x, y, r, rot) {
  c.beginPath();
  for (var i = 0; i < 10; i++) {
    var a = rot + i * Math.PI / 5 - Math.PI / 2, rad = i % 2 ? r * .45 : r;
    c[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rad, y + Math.sin(a) * rad);
  }
  c.closePath();
}
function plural(n, f) { var m = n % 100; if (m >= 11 && m <= 14) return f[2]; var k = n % 10; return k === 1 ? f[0] : (k >= 2 && k <= 4 ? f[1] : f[2]); }
var YEAR_MS = 31557600000, DAY_MS = 86400000;
function isoDay(d) { var x = new Date(d); return new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }

