/* js/achievements.js — механический сплит из app.js, секции: Achievements: pure conditions + granting. Контракт: глобалы в window. */
'use strict';
/* ==================== Achievements: pure conditions + granting ==================== */
var Achievements = {
  catalog: [
    { id: 'first', name: 'Первое занятие', emoji: '🐣', description: 'Сохранить первое занятие в журнале.', condition: function (s, c) { return s.sessions.some(function (x) { return x.pid === c.pid && x.entries.length > 0; }); } },
    { id: 'explorer', name: 'Исследователь', emoji: '🧭', description: 'Открыть все игры хотя бы один раз.', condition: function (s, c) { return c.child && c.child.gamesOpened.length >= Core.GAME_KEYS.length; } },
    { id: 'listener', name: 'Внимательный слушатель', emoji: '👂', description: 'Дослушать или прочитать инструкции всех игр.', condition: function (s, c) { return c.child && c.child.listened.length >= Core.GAME_KEYS.length; } },
    { id: 'streak-3', name: 'Серия 3', emoji: '🔥', description: 'Три игры подряд на 3 звезды.', condition: function (s, c) { return c.child && c.child.streak.current >= 3; } },
    { id: 'streak-7', name: 'Серия 7', emoji: '⚡', description: 'Семь игр подряд на 3 звезды.', condition: function (s, c) { return c.child && c.child.streak.current >= 7; } },
    { id: 'perfect-odd', name: 'Логик', emoji: '🧠', description: '«Четвёртый лишний» без единой ошибки.', condition: function (s, c) { return c.game === 'odd' && c.metric.firstTry === c.metric.rounds; } },
    { id: 'perfect-math', name: 'Юный математик', emoji: '🔢', description: '«Кеша считает» без ошибок.', condition: function (s, c) { return c.game === 'math' && c.metric.errors === 0; } },
    { id: 'perfect-hard', name: 'Чуткое ухо', emoji: '🎧', description: '«Твёрдый или мягкий» без ошибок.', condition: function (s, c) { return c.game === 'hard' && c.metric.errors === 0; } },
    { id: 'perfect-syll', name: 'Мастер слогов', emoji: '👏', description: 'Все 6 слов прохлопаны точно в такт.', condition: function (s, c) { return c.game === 'syll' && c.metric.perfect >= 6; } },
    { id: 'ship-smooth', name: 'Ровный выдох', emoji: '🌬️', description: 'Дуть ровно 3 секунды подряд в кораблике.', condition: function (s, c) { return c.game === 'ship' && c.metric.smoothMax >= 3; } },
    { id: 'balloon-gold', name: 'Золотой шарик', emoji: '🎈', description: 'Все шарики надуты без единого хлопка.', condition: function (s, c) { return c.game === 'balloon' && c.metric.pops === 0; } },
    { id: 'rhythm-master', name: 'Ритм-мастер', emoji: '🥁', description: '6 узоров повторены с первого раза.', condition: function (s, c) { return c.game === 'rhythm' && c.metric.first >= 6; } },
    { id: 'math-caterpillar', name: 'Счётная гусеница', emoji: '🐛', description: 'Идеальная математика на сложном уровне.', condition: function (s, c) { return c.game === 'math' && c.metric.errors === 0 && c.metric.diff === 'hard'; } },
    { id: 'hard-ear', name: 'Слух как у орла', emoji: '🦅', description: '10 пар без ошибок на сложном уровне.', condition: function (s, c) { return c.game === 'hard' && c.metric.errors === 0 && c.metric.rounds >= 10; } },
    { id: 'goal', name: 'Цель достигнута', emoji: '🎯', description: 'Выполнить первую цель месяца.', condition: function (s, c) { return s.goals.some(function (g) { return g.pid === c.pid && g.progress >= g.target; }); } },
    { id: 'praise-50', name: 'Любимчик Кеши', emoji: '💛', description: 'Получить 50 похвал от Кеши.', condition: function (s, c) { return c.child && c.child.praises >= 50; } }
  ],
  byId: function (id) { return this.catalog.filter(function (a) { return a.id === id; })[0]; },
  check: function (ctx) {
    var s = S(), p = currentChild();
    if (!p) return [];
    var context = Object.assign({ pid: p.id, child: p, game: null, metric: {} }, ctx || {});
    context.child = p; context.pid = p.id;
    var granted = [];
    this.catalog.forEach(function (a) {
      if (p.achievements.indexOf(a.id) >= 0) return;
      var ok = false;
      try { ok = !!a.condition(s, context); } catch (e) { Adapters.error('achievement condition', a.id, e); }
      if (ok) { Store.dispatch({ type: 'child/achievement', payload: { pid: p.id, achId: a.id, game: context.game } }); granted.push(a); }
    });
    if (granted.length) this.announce(granted);
    return granted;
  },
  grantManual: function (pid, achId, comment) {
    Store.dispatch({ type: 'child/achievement', payload: { pid: pid, achId: achId, manual: true, comment: comment || '' } });
    var a = this.byId(achId);
    if (a) this.announce([a]);
  },
  announce: function (list) {
    list.forEach(function (a, i) {
      setTimeout(function () {
        Toast.reward(a.name, a.emoji);
        AudioFX.sticker();
        UI.confetti.burst(innerWidth / 2, innerHeight * .3, 26);
        KeshaVoice.say('praise.sticker', { fallbackText: 'Новая награда! ' + a.name });
        UI.mascot.pose('perfect');
        UI.renderShelf();
        var el = document.querySelector('.sticker[data-st="' + a.id + '"]');
        if (el) { el.classList.add('pop'); setTimeout(function () { el.classList.remove('pop'); }, 700); }
      }, 800 + i * 900);
    });
  }
};
// app.js — часть 2/3 (UI · Screens · GameRegistry: ship, balloon, odd, rhythm, hard, syll, math)
