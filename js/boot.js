/* js/boot.js — механический сплит из app.js, секции: boot. Контракт: глобалы в window. */
'use strict';
/* ==================== boot ==================== */
function boot() {
  applySettings();
  UI.renderGrid();
  UI.refreshHeader();
  Cabinet.renderMethod();
  Screens.go('hub');
  startLoop();
  UI.measureDock();
  if (DB.migratedFrom) UI.toast('Данные перенесены из ' + DB.migratedFrom + ' в формат v4 ✅');
  if (DB.issue) {
    var raw = DB.issue;
    UI.drawer.open('Несовместимый формат данных',
      '<p class="lead">В хранилище найден старый формат без версии. Перед сбросом сохраните копию — потом её можно импортировать.</p>' +
      '<div class="dActions"><button class="btnP sky" id="incExport">📦 Скачать старые данные</button><button class="btnP red" id="incReset">🗑 Начать заново</button><button class="btnG" id="incKeep">Оставить как есть</button></div>',
      function () {
        $('#incExport').addEventListener('click', function () { UI.download('tigra-legacy-' + Adapters.now() + '.json', JSON.stringify(raw, null, 2), 'application/json'); UI.toast('Старые данные сохранены 📦'); });
        $('#incReset').addEventListener('click', function () { Store.dispatch({ type: 'db/replace', payload: Core.seed(Adapters.now()) }); UI.drawer.close(); applySettings(); UI.renderGrid(); Cabinet.renderAll(); UI.toast('База создана заново'); });
        $('#incKeep').addEventListener('click', function () { UI.drawer.close(); });
      });
  }
  if (!S().profiles.length) UI.onboard.open();
  if (Adapters.speech()) Adapters.speech().onvoiceschanged = function () { if (Screens.cur === 'cabinet') Cabinet.renderSettings(); };
  Adapters.log('Игры Попугая v' + APP.version + ' — Core/Store/DB/AudioFX/KeshaVoice/Mic/Games/UI/Cabinet готовы');
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();

/* Debug + Unity-port reference handle */
window.Kesha = { Core: Core, Store: Store, DB: DB, AudioFX: AudioFX, KeshaVoice: KeshaVoice, Mic: Mic, GameRegistry: GameRegistry, Achievements: Achievements, UI: UI, Cabinet: Cabinet, Adapters: Adapters };
