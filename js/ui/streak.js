/* js/ui/streak.js — ежедневная серия дней и дневная цель «5 звёзд».
   Создаёт глобал Streak. Читает: Store, Core, childById/currentChild (store), Adapters, Toast.
   ВАЖНО: child.streak — серия идеальных раундов внутри занятия (не трогаем),
   ежедневная серия живёт в отдельном поле child.daily { lastDay, current, best, days }.
   Логика: день совпал — просто += звёзды; вчера — серия+1 и toast 🔥; разрыв ≥ 2 дней —
   сброс серии на 1 (без стыда: детям не напоминаем о пропуске). */
'use strict';
var Streak = {
  GOAL: Core.GOAL_STARS,

  day: function (ms) { return isoDay(ms || Adapters.now()); },
  yesterday: function () { return isoDay(Adapters.now() - 86400000); },

  info: function (pid) {
    var p = pid ? childById(pid) : currentChild();
    var d = (p && p.daily) || { lastDay: null, current: 0, best: 0, days: {} };
    var today = this.day();
    var todayStars = (d.days && d.days[today]) || 0;
    return {
      current: d.current || 0,
      best: d.best || 0,
      todayStars: todayStars,
      goal: this.GOAL,
      playedToday: d.lastDay === today,
      done: todayStars >= this.GOAL
    };
  },

  /* единственная точка входа: начисление звёзд за раунд (вызывается из award()) */
  onStars: function (pid, n) {
    if (!pid || !n) return;
    var p = childById(pid); if (!p) return;
    var d = p.daily || { lastDay: null, current: 0, best: 0, days: {} };
    var today = this.day();
    var before = (d.days && d.days[today]) || 0;

    if (d.lastDay === today) {
      d.days[today] = before + n;
    } else {
      var cont = d.lastDay === this.yesterday();
      d.current = cont ? (d.current || 0) + 1 : 1;
      d.best = Math.max(d.best || 0, d.current);
      d.lastDay = today;
      d.days[today] = (d.days[today] || 0) + n;
      if (d.current >= 2) Toast.streak(d.current);
    }

    Store.dispatch({ type: 'child/update', payload: { id: p.id, patch: { daily: d } } });

    /* закрытие дневной цели — подарок */
    if (before < this.GOAL && d.days[today] >= this.GOAL) {
      var gifts = (childById(pid) || {}).gifts || [];
      if (gifts.indexOf('goal-' + today) < 0) {
        Store.dispatch({ type: 'child/update', payload: { id: p.id, patch: { gifts: gifts.concat(['goal-' + today]) } } });
      }
      Toast.show({ kind: 'reward', emoji: '🎁', title: 'Цель на сегодня закрыта!', text: 'Подарок ждёт в шкафчике наград' });
    }
    this.render();
  },

  /* чип серии в шапке + прогресс-бар цели в хабе */
  render: function () {
    var info = this.info();
    var chip = $('#streakChip');
    if (chip) {
      chip.hidden = !info.current;
      $('#streakVal').textContent = info.current;
      chip.title = 'Серия: ' + info.current + ' ' + plural(info.current, ['день', 'дня', 'дней']) + ' подряд · рекорд: ' + info.best;
    }
    var dg = $('#dailyGoal');
    if (dg) {
      $('#dgCount').textContent = info.todayStars + '/' + this.GOAL + ' ⭐';
      $('#dgFill').style.transform = 'scaleX(' + Math.min(1, info.todayStars / this.GOAL) + ')';
      dg.classList.toggle('done', info.done);
      dg.setAttribute('aria-label', 'Цель на сегодня: ' + info.todayStars + ' из ' + this.GOAL + ' звёзд' + (info.done ? ' — выполнено' : ''));
    }
  }
};
