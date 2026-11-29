/* js/games/registry.js — механический сплит из app.js, секции: GameRegistry: one interface for all games. Контракт: глобалы в window. */
'use strict';
/* ==================== GameRegistry: one interface for all games ==================== */
var GameRegistry = {
  ship: ShipGame, odd: OddGame, balloon: BalloonGame, rhythm: RhythmGame, hard: HardGame, syll: SyllGame, math: MathGame,
  scales: ScalesGame, maze: MazeGame, logic: LogicGame, paint: PaintGame, wordbuilder: WordBuilderGame,
  list: function () { var self = this; return Core.GAME_KEYS.map(function (k) { return self[k]; }); },
  get: function (id) { return this[id] || null; }
};
// app.js — часть 3/3 (Cabinet · Settings · wiring · loop · boot)
