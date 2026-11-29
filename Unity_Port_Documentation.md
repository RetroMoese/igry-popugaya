# Unity_Port_Documentation.md

# Игры Попугая — полная документация для портирования на Unity

> Документ сгенерирован автоматически из актуальных исходников проекта. Назначение — отдать нейросети-разработчику на C#/Unity **полную картину**: архитектуру, дерево файлов и весь исходный код без сокращений. Все пути указаны от корня проекта.

---

# ЧАСТЬ 1: АРХИТЕКТУРА ПРОЕКТА

Проект — одностраничное приложение (PWA) на Vanilla JS (ES5, без сборки и зависимостей). Логические слои, снизу вверх:

```
Adapters (платформа: localStorage, Audio, Mic, RAF, TTS)
   ↓
Core (чистые данные и правила: каталог игр, профили, отчёты — БЕЗ DOM)
   ↓
Store (Redux-паттерн: state + reducer + подписки)  →  DB (версионная запись в localStorage)
   ↓
Сервисы: AudioFX (синтез звуков), KeshaVoice (TTS-озвучка), Music (фоновая тема),
         Recorder (MediaRecorder), Mic (анализ дыхания), Achievements (условия наград)
   ↓
UI (hub/cabinet/profile/screens/toast/mascot/streak) и Games (12 мини-игр)
   ↓
wiring (статические обработчики, клавиатура, единый rAF-цикл) → boot (запуск)
```

## 1.1 Стейт-менеджмент (Store — паттерн Redux)

Файл `js/store.js` содержит функцию `createStore(reducer, initial)` — компактную реализацию Redux:

```js
function createStore(reducer, initial) {
  var state = initial, subs = [];
  function notify(st, action) { subs.forEach(f => f(st, action)); }
  return {
    getState: function () { return state; },
    setState: function (next) { state = next; notify(state, { type: 'state/set' }); },
    subscribe: function (f) { subs.push(f); return function () { subs = subs.filter(x => x !== f); }; },
    dispatch: function (action) {
      var next = reducer(state, action);
      if (next !== state) { state = next; notify(state, action); }
    }
  };
}
```

Ключевые свойства:
- **Единое мутируемое-но-копируемое состояние.** Редьюсер возвращает НОВОЙ объект только если что-то изменилось (`next !== state` — сравнение по ссылке). Внутри веток профили/сессии мутируются точечно (`Object.assign`), поэтому подписчики срабатывают только при реальном изменении.
- **Единая точка входа** `Store.dispatch({ type, payload })`. Полный список экшенов (30):
  - Профили: `child/add`, `child/update`, `child/select`, `child/remove`, `child/restore`, `child/praise`, `child/achievement`, `child/opened`, `child/listened`
  - Занятия: `session/start`, `session/entry`, `session/note`, `session/pause`, `session/finish`, `session/cancel`, `sessions/add`, `sessions/update`, `sessions/remove`, `sessions/restore`
  - Расписание: `schedule/add`, `schedule/update`, `schedule/remove`, `schedule/restore`
  - Цели: `goals/add`, `goals/update`, `goals/remove`, `goals/restore`
  - Настройки/БД: `settings/patch`, `db/replace`
- **Подписки**: DB подписана на Store и при каждом изменении сохраняет состояние в localStorage; UI-модули подписаны точечно (например, `Cabinet.renderAll`).
- **Глобальный доступ**: `var Store = createStore(reducer, Core.seed(...))`, геттер `S()` (возвращает `Store.getState()`) и хелперы `currentChild()`, `childById(id)` — используются повсеместно вместо прямого чтения состояния.

**Для Unity:** это аналог центрального `GameStateManager`-синглтона с C#-событием `OnStateChanged`. Редьюсер удобно перенести как `switch`-метод над sealed-классами экшенов; состояние — сериализуемый POCO-класс `SaveState` (см. структуру в 1.3).

## 1.2 Реестр игр (GameRegistry) и контракт игры

Файл `js/games/registry.js`:

```js
var GameRegistry = {
  ship: ShipGame, odd: OddGame, balloon: BalloonGame, /* … 12 игр … */ wordbuilder: WordBuilderGame,
  list: function () { return Core.GAME_KEYS.map(k => this[k]); },
  get: function (id) { return this[id] || null; }
};
```

- Порядок карточек на карте определяется `Core.GAME_KEYS = Object.keys(Core.GAMES)` (каталог метаданных в `js/core.js`), а сами объекты игр — в реестре.
- **Контракт игры** (объект-литерал, не класс; все игры реализуют одинаковый набор методов):

| Метод | Когда вызывается | Назначение |
|---|---|---|
| `start()` | Вход в игру (`Screens.openGame(id)` → туториал → `begin`) | Подготовка DOM/canvas, биндинг слушателей (один раз!), `restart()` |
| `restart()` | Кнопка ↻ / «Ещё раз» / новый раунд | Сброс раунда |
| `pause()` | Оверлей паузы, открытый drawer, `document.hidden` | Заморозить логику (state.isPlaying=false) |
| `resume()` | Закрытие паузы | Продолжить |
| `cleanup()` | Уход с экрана игры | Остановить состояния, освободить ресурсы |
| `resize()` | `window.resize`, поворот экрана | Пересчёт размеров canvas/сцены |

- Игры НЕ владеют собственным `requestAnimationFrame`: существует **единый глобальный rAF-цикл** (`js/wiring.js`, функция `tick`), который каждый кадр вызывает `Mic.update`, `UI.mascot.tick`, `UI.confetti.update` и `g.update(dt, t, wind)` активной игры. В цикле учитывается `Screens.paused`, открытые оверлеи и `document.hidden`. При `document.hidden` цикл сразу продолжает rAF без работы (экономия батареи).
- Игры сообщают результат **только** через единую точку `award(game, stars, lines, metric)` (`js/ui/mascot.js`): обновляет `best`, пишет запись в активное занятие, передаёт звёзды в дневную серию (`Streak.onStars`), проверяет достижения. Никакая игра не пишет в Store напрямую (кроме настроек сложности).

**Для Unity:** каждый `GameRegistry.X` — это `MonoBehaviour`-префаб с интерфейсом `IGame { void Start2(); void Pause(); void Resume(); void Cleanup(); void Resize(); void Update2(float dt, float t, float wind); }` + `ScriptableObject` с метаданными (id, name, emoji, color, zone). Реестр — словарь `Dictionary<string, IGame>`.

## 1.3 Хранение данных (localStorage, версия схемы v4)

**Основная БД** — один ключ `localStorage['tigra-v4']`, формат:

```json
{
  "v": 4,
  "data": { состояние SaveState целиком (ниже) }
}
```

`SaveState` (создаётся `Core.seed(nowMs)`, нормализуется `Core.normalize`):

| Поле | Тип | Содержимое |
|---|---|---|
| `profiles` | массив | Профили детей: `{ id, name, birthDate, avatar, color, targetSounds[], homework, specialistNote, favoriteReward, createdAt, lastSessionAt, totalMinutes, totalStars, achievements[], achievementLog[{id,date,game,manual,comment}], streak{current,best}, daily{lastDay,current,best,days{ISO-день: звёзд}}, praises, best{perGame: 0..3}, gamesOpened[], listened[], tutorialCounts{}, gifts[] }` |
| `currentPid` | string | Активный ребёнок |
| `sessions` | массив | Завершённые занятия: `{ pid, date(ms), minutes, note, entries[{ game, stars(1-3), info[] }] }` |
| `schedule` | массив | Расписание: `{ id, pid, date(ISO), start('HH:MM'), duration, done }` |
| `goals` | массив | Цели: `{ id, pid, text, sound, target, progress, deadline, done }` |
| `session` | object\|null | Активное (незавершённое) занятие |
| `settings` | object | theme, cursorSize, motion, sound, volume, music, voice{enabled,engine,voiceId,rate}, mic{defaultSens,autoCalibrate}, difficulty{perGame}, specialist{name,cabinetName,avatar}, access{pinHash}, tutorial, journalCols |

**Персистентность**: `DB.save(state)` вызывается на каждое уведомление Store → `localStorage['tigra-v4'] = JSON.stringify({ v: 4, data: state })`. При загрузке `DB.load()` читает ключ, при отсутствии/устаревании мигрирует из legacy-ключей (`tigra-v3`, `kesha-v4`, `tigra-v2`) — `DB.migrate(from, to)`, ошибки изолированы (`DB.issue` → диалог «несовместимый формат»).

**Данные ВНЕ основной БД** (отдельные ключи localStorage, осознанное решение — не участвуют в экспорте/миграциях):
- `kesha_specialist` — профиль специалиста `{ name, edu, exp, quote, photo? }` (вкладка «Обо мне»);
- `kesha_drawings_<pid>` — галерея рисунков ребёнка: массив `{ id, dataUrl(image/webp), date, title }`, максимум 10 (FIFO), запись через безопасный `Adapters.storage.setSafe` с ретраями при QuotaExceededError.

**Для Unity:** localStorage → локальный JSON-файл (`Application.persistentDataPath + /save.json`) с той же схемой `SaveState`; ключи `kesha_*` — отдельные файлы. Обязательна версия схемы (`v`) и миграции.

## 1.4 Canvas-рендер и ввод

- **Единственный rAF-цикл** (`js/wiring.js`): `tick(now)` каждый кадр — `Mic.update(dt)`, `Input.update(dt)` (клавиши/пробел как «ветер»), `UI.mascot.tick`, `UI.confetti.update`, затем `g.update(dt, t, wind)` активной игры. При `document.hidden` — ранний выход (экономия батареи). rAF останавливается браузером в фоне автоматически.
- **Canvas-игры** (2D-контекст `getContext('2d')`):
  - `ship.js` — «Кораблик»: полноэкранная сцена (море/волны/звёздные ворота/лодка), управление силой выдоха `wind` (0..1) из микрофона или кнопки;
  - `balloon.js` — «Шарик»: раунды надувания до метки, перебор = хлопок;
  - `maze.js` — «Лабиринт»: ведение по `Path2D` (`isPointInStroke`), след из точек-кругов, collage trail;
  - `paint.js` — «Мастерская»: рисование кистями (ручка/карандаш/мелки с 5-проходным джиттером), ластик, фигуры через превью-слой (`#paintPreviewCanvas` + Web Animations API для полёта буквы в wordbuilder), стековый flood fill через `getImageData/putImageData`, стикеры-штампы `fillText`.
- **DOM-игры** (без canvas): odd, rhythm, hard, syll, math, scales, logic, wordbuilder — сетки кнопок, pointer-события, drag-and-drop в `scales.js` (Pointer Events + `translate3d`-полёт призрачной гири).
- **Микрофон** (`mic.js` + `recorder.js`): один общий поток `getUserMedia` (без эхоподавления/шумодава); «ветровой гейт» — полоса выдоха 1800–8000 Гц + спектральная плоскостность + жёсткое отсечение голоса (formant-полоса 80–1100 Гц → `level = 0`); `MediaRecorder` пишет клипы попыток.
- **Аудио**: `audio-fx.js` — синтез эффектов через WebAudio-осцилляторы (без файлов), `kesha-voice.js` — озвучка Кеши: MP3 по ключу → fallback на `speechSynthesis`, `music.js` — фоновая джангл-тема (`<audio>` loop).

**Для Unity:** Canvas 2D → `SpriteRenderer`/`LineRenderer`/`TrailRenderer`; flood fill → `Texture2D.Get/SetPixels` + стековый алгоритм (тот же); микрофон-гейт → `Microphone` + FFT-плагин (те же полосы 1800–8000 Гц); TTS → нативные плагины; синтез AudioFX → AudioClip-библиотека.
# ЧАСТЬ 2: ДЕРЕВО ПРОЕКТА

Актуальная структура (без `.git`, бинарников assets/audio и служебной папки tools):

```
README.md
assets/icons/icon.svg
css/a11y.css
css/background.css
css/base.css
css/cabinet.css
css/games.css
css/hub.css
css/overlays.css
css/print.css
css/profile.css
css/responsive.css
css/toast.css
css/zones.css
index.html
js/achievements.js
js/adapters.js
js/audio-fx.js
js/boot.js
js/core.js
js/games/balloon.js
js/games/hard.js
js/games/logic.js
js/games/math.js
js/games/maze.js
js/games/odd.js
js/games/paint.js
js/games/registry.js
js/games/rhythm.js
js/games/scales.js
js/games/ship.js
js/games/syll.js
js/games/wordbuilder.js
js/kesha-voice.js
js/mic.js
js/music.js
js/recorder.js
js/store.js
js/ui/cabinet.js
js/ui/hub.js
js/ui/mascot.js
js/ui/profile.js
js/ui/screens.js
js/ui/streak.js
js/ui/toast.js
js/utils.js
js/wiring.js
manifest.json
sw.js
```

Бинарные ассеты (в дерево не входят, но существуют): `assets/audio/background-jungle.mp3` (фоновая музыка), `assets/icons/icon.svg|icon-192.png|icon-512.png|icon-maskable-512.png` (PWA-иконки), `assets/audio/*.mp3` — озвучки Кеши по ключам из `kesha-voice.js`.

Служебные файлы разработки (в портирование не входят): `tools/serve.ps1` (локальный сервер), `tools/make-icons.html` (генератор PNG-иконок), `tools/split.sh` (исторический скрипт сплита монолита).

---

# ЧАСТЬ 3: ПОЛНЫЙ ИСХОДНЫЙ КОД

Ниже — полное содержимое всех файлов проекта. Язык блока указан в заголовке фенса. Ничего не сокращено.

## `index.html`

```html
<!DOCTYPE html>
<html lang="ru" data-theme="jungle" data-cursor-size="normal" data-motion="full">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<meta name="theme-color" content="#0C3A33">
<meta name="description" content="Игры Попугая — логопедический комплекс: 11 мини-игр, говорящий попугай Кеша и кабинет специалиста.">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="Попугай">
<title>Игры Попугая — логопедический комплекс</title>
<link rel="manifest" href="manifest.json">
<link rel="icon" type="image/svg+xml" href="assets/icons/icon.svg">
<link rel="apple-touch-icon" href="assets/icons/icon-192.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Comfortaa:wght@500;700&family=Nunito:wght@400;700;800;900&display=swap" rel="stylesheet">
<link rel="stylesheet" href="css/base.css">
<link rel="stylesheet" href="css/background.css">
<link rel="stylesheet" href="css/hub.css">
<link rel="stylesheet" href="css/games.css">
<link rel="stylesheet" href="css/cabinet.css">
<link rel="stylesheet" href="css/overlays.css">
<link rel="stylesheet" href="css/toast.css">
<link rel="stylesheet" href="css/profile.css">
<link rel="stylesheet" href="css/zones.css">
<link rel="stylesheet" href="css/responsive.css">
<link rel="stylesheet" href="css/a11y.css">
<link rel="stylesheet" href="css/print.css">
<!-- Порядок скриптов = порядок секций исходного app.js (см. tools/split.sh). boot.js — строго последним. -->
<script defer src="js/adapters.js"></script>
<script defer src="js/utils.js"></script>
<script defer src="js/core.js"></script>
<script defer src="js/store.js"></script>
<script defer src="js/audio-fx.js"></script>
<script defer src="js/kesha-voice.js"></script>
<script defer src="js/music.js"></script>
<script defer src="js/recorder.js"></script>
<script defer src="js/mic.js"></script>
<script defer src="js/achievements.js"></script>
<script defer src="js/ui/toast.js"></script>
<script defer src="js/ui/mascot.js"></script>
<script defer src="js/ui/hub.js"></script>
<script defer src="js/ui/screens.js"></script>
<script defer src="js/games/ship.js"></script>
<script defer src="js/games/balloon.js"></script>
<script defer src="js/games/odd.js"></script>
<script defer src="js/games/rhythm.js"></script>
<script defer src="js/games/hard.js"></script>
<script defer src="js/games/syll.js"></script>
<script defer src="js/games/math.js"></script>
<script defer src="js/games/scales.js"></script>
<script defer src="js/games/maze.js"></script>
<script defer src="js/games/logic.js"></script>
<script defer src="js/games/paint.js"></script>
<script defer src="js/games/wordbuilder.js"></script>
<script defer src="js/games/registry.js"></script>
<script defer src="js/ui/cabinet.js"></script>
<script defer src="js/ui/streak.js"></script>
<script defer src="js/ui/profile.js"></script>
<script defer src="js/wiring.js"></script>
<script defer src="js/boot.js"></script>
</head>
<body>

<!-- Ambient background layers -->
<div id="bg" aria-hidden="true">
  <div id="sun"></div>
  <div class="blob" id="blobA"></div>
  <div class="blob" id="blobB"></div>
  <div class="leafLayer" id="leavesBack" style="opacity:.55">
    <svg viewBox="0 0 1200 220" preserveAspectRatio="none">
      <path fill="#0A2C24" d="M0 220V150q30-60 60-20t40-50q20-40 50 10t60-30q30-50 60 20t50-40q25-35 55 15t65-25q30-45 60 10t55-35q25-30 55 20t65-30q30-45 60 15t50-40q25-30 55 20t65-25q30-40 60 15t50-35q25-25 55 25t65-20q30-40 60 20V220Z"/>
    </svg>
  </div>
  <div class="leafLayer" id="leavesFront">
    <svg viewBox="0 0 1200 200" preserveAspectRatio="none">
      <path fill="#071E18" d="M0 200V120q25-70 55-15t45-60q20-45 55 15t60-40q30-55 60 20t55-50q25-40 55 20t65-30q30-50 60 15t55-45q25-35 55 25t65-35q30-50 60 20t55-45q25-35 55 25t65-30q30-45 60 20t55-45q25-30 55 30t65-25V200Z"/>
      <g fill="#0B2E22">
        <path d="M90 200q-8-90 24-130q6 60-6 130z"/>
        <path d="M120 200q14-80 52-104q-10 58-34 104z"/>
        <path d="M1040 200q-10-95 22-138q8 64-4 138z"/>
        <path d="M1074 200q16-76 56-100q-12 56-38 100z"/>
        <path d="M560 200q-6-70 20-102q6 48-4 102z"/>
      </g>
    </svg>
  </div>
</div>
<div id="grain" aria-hidden="true"></div>
<div id="birdLayer" aria-hidden="true"></div>

<header id="hdr">
  <button id="btnBack" hidden aria-label="Назад к играм">← Игры</button>
  <button id="logoBtn" aria-label="На главную — попугай Кеша">
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <g stroke="#33200F" stroke-width="2">
        <path d="M20 6q-2-5 2-6q1 4 2 6z" fill="#FFC53D"/>
        <path d="M25 6q1-6 5-5q-1 4-2 6z" fill="#FF7A1A"/>
        <circle cx="24" cy="22" r="15" fill="#E8332F"/>
        <ellipse cx="24" cy="27" rx="10" ry="8" fill="#FFF6E3"/>
        <path d="M20 24q-6 2-5 9q1 5 6 6q-2-6 1-11z" fill="#E8D9B8"/>
        <path d="M22 25q8 0 8 7q0 6-7 8q3-7-1-15z" fill="#E8D9B8"/>
        <path d="M23 38q3 3 6 1q-2 3-6 2z" fill="#33200F"/>
      </g>
      <g id="miniPupils">
        <circle cx="18" cy="20" r="3.4" fill="#FFFFFF"/>
        <circle cx="18.6" cy="20.4" r="1.8" fill="#33200F"/>
        <circle cx="30" cy="20" r="3.4" fill="#FFFFFF"/>
        <circle cx="30.6" cy="20.4" r="1.8" fill="#33200F"/>
      </g>
    </svg>
    <b>Игры <i>Попугая</i></b>
  </button>
  <span id="hdrTitle" hidden></span>
  <nav class="hnav" id="hubNav" aria-label="Разделы главной">
    <a href="#games" class="active" data-spy="games">Игры</a>
    <a href="#about" data-spy="about">О комплексе</a>
  </nav>
  <div id="hdrSpacer"></div>
  <button class="chip" id="childChip" title="Сменить ребёнка">
    <span id="childAva">🦜</span><span id="childName">—</span>
  </button>
  <button class="chip" id="sessChip" hidden title="Идёт занятие">
    <i></i>⏱ <span id="sessTime">0:00</span>
  </button>
  <div class="chip" id="bank" title="Звёзды ребёнка" aria-live="polite">⭐ <span id="bankVal">0/21</span></div>
  <div class="chip" id="streakChip" title="Серия дней" aria-live="polite" hidden>🔥 <span id="streakVal">0</span></div>
  <button class="chip" id="micChip" title="Микрофон" aria-label="Микрофон"><i id="micDot"></i>🎤</button>
  <button class="chip" id="btnSound" title="Звук" aria-label="Звук">🔊</button>
  <button class="chip" id="btnPhone" title="Открыть на телефоне" aria-label="Открыть на телефоне">📲</button>
  <button class="chip" id="btnCabinet">🗂 <span>Кабинет</span></button>
</header>

<main>

<!-- ==================== HUB ==================== -->
<section class="screen" id="screen-hub">
  <div class="hero" id="hero">
    <div class="mascotWrap" id="mascotWrap" title="Погладь Кешу!">
      <div class="bubble" id="bubble">Привет! Я Кеша 🦜</div>
      <span class="sleepZ" aria-hidden="true">💤</span>
      <svg class="mascot" id="parrotHero" viewBox="0 0 260 244" role="img" aria-label="Попугай Кеша">
        <defs>
          <radialGradient id="pgBody" cx="40%" cy="30%" r="85%">
            <stop offset="0%" stop-color="#FF6B5E"/>
            <stop offset="55%" stop-color="#E8332F"/>
            <stop offset="100%" stop-color="#B01E1B"/>
          </radialGradient>
          <linearGradient id="pgWing" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#37C4F0"/>
            <stop offset="55%" stop-color="#0E7DC2"/>
            <stop offset="100%" stop-color="#0A4E7C"/>
          </linearGradient>
        </defs>
        <g stroke="#33200F" stroke-width="3" stroke-linecap="round" fill="none">
          <path d="M96 208q-14 22-30 26" stroke="#0E7DC2" stroke-width="10"/>
          <path d="M116 214q-6 22-16 30" stroke="#FFC53D" stroke-width="10"/>
          <path d="M136 216q2 20-2 28" stroke="#E8332F" stroke-width="10"/>
        </g>
        <rect x="52" y="226" width="156" height="12" rx="6" fill="#8A4B2A" stroke="#33200F" stroke-width="3"/>
        <ellipse cx="130" cy="158" rx="72" ry="66" fill="url(#pgBody)" stroke="#33200F" stroke-width="4"/>
        <ellipse cx="132" cy="176" rx="40" ry="36" fill="#FFC53D" opacity=".9"/>
        <ellipse cx="132" cy="182" rx="28" ry="26" fill="#FFE9A8"/>
        <path d="M196 130q26 22 14 62q-20-6-30-30q-4-20 16-32z" fill="url(#pgWing)" stroke="#33200F" stroke-width="3.5"/>
        <path d="M192 148q16 14 12 36" stroke="#FFC53D" stroke-width="6" fill="none" stroke-linecap="round"/>
        <g id="wingL">
          <path d="M64 130q-26 22-14 62q20-6 30-30q4-20-16-32z" fill="url(#pgWing)" stroke="#33200F" stroke-width="3.5"/>
          <path d="M68 148q-16 14-12 36" stroke="#FFC53D" stroke-width="6" fill="none" stroke-linecap="round"/>
        </g>
        <g stroke="#33200F" stroke-width="3" fill="none" stroke-linecap="round">
          <path d="M108 218q-4 8 2 12"/>
          <path d="M114 218q-2 8 4 12"/>
          <path d="M146 218q-4 8 2 12"/>
          <path d="M152 218q-2 8 4 12"/>
        </g>
        <g id="pHead">
          <g id="crest" stroke="#33200F" stroke-width="3">
            <path d="M112 52q-10-26 4-38q6 16 8 34z" fill="#FFC53D"/>
            <path d="M128 46q-2-30 14-38q2 18-2 38z" fill="#FF7A1A"/>
            <path d="M144 50q8-24 24-26q-4 16-12 30z" fill="#FFC53D"/>
          </g>
          <circle cx="130" cy="102" r="60" fill="url(#pgBody)" stroke="#33200F" stroke-width="4"/>
          <ellipse cx="130" cy="116" rx="46" ry="38" fill="#FFF6E3" stroke="#33200F" stroke-width="3"/>
          <g stroke="#E8332F" stroke-width="1.6" opacity=".55" fill="none">
            <path d="M96 128q10 4 20 2"/>
            <path d="M98 136q10 4 18 2"/>
            <path d="M144 130q10 2 18-2"/>
            <path d="M146 138q8 2 16-2"/>
          </g>
          <circle cx="104" cy="100" r="15" fill="#FFFDF5" stroke="#33200F" stroke-width="3"/>
          <circle cx="156" cy="100" r="15" fill="#FFFDF5" stroke="#33200F" stroke-width="3"/>
          <g id="pupils">
            <circle cx="105" cy="102" r="7.5" fill="#33200F"/>
            <circle cx="108" cy="99" r="2.6" fill="#FFFFFF"/>
            <circle cx="155" cy="102" r="7.5" fill="#33200F"/>
            <circle cx="158" cy="99" r="2.6" fill="#FFFFFF"/>
          </g>
          <ellipse class="lid" cx="104" cy="100" rx="16" ry="16" fill="#E8332F"/>
          <ellipse class="lid" cx="156" cy="100" rx="16" ry="16" fill="#E8332F"/>
          <path d="M112 116q-12 4-10 18q2 12 14 16q-4-12 2-24z" fill="#6B4E33" stroke="#33200F" stroke-width="3"/>
          <path id="beak" d="M118 112q26-4 30 16q2 18-16 30q-8 4-12-2q8-14 2-30q-2-8-4-14z" fill="#E8D9B8" stroke="#33200F" stroke-width="3"/>
          <path d="M132 152q-2 8-10 10q6 2 12-2z" fill="#33200F"/>
          <circle cx="122" cy="120" r="2.4" fill="#33200F"/>
        </g>
      </svg>
    </div>
    <div class="heroTxt">
      <h1><span class="w1">Дыши.</span> <span class="w2">Думай.</span> <span class="w3">Говори!</span></h1>
      <p>Одиннадцать мини-игр для занятий с логопедом: воздушная струя, твёрдые и мягкие звуки, слоги, ритмы, счёт, логика и творчество. Кеша объясняет каждую игру голосом, хвалит после каждого раунда, а кабинет специалиста ведёт расписание, цели и прогресс.</p>
      <div class="heroChips">
        <span>🎮 12 мини-игр</span>
        <span>🦜 нейро-озвучка Кеши</span>
        <span>🏆 16 достижений</span>
        <span>🗓 кабинет специалиста</span>
      </div>
      <div class="heroBtns">
        <a class="cta" href="#games">Выбрать игру 🪶</a>
        <button class="cta alt" id="heroStart">▶ Начать занятие</button>
        <button class="cta sky" id="heroPhone">📲 На телефон</button>
      </div>
    </div>
  </div>

  <div id="dailyGoal" class="dailyGoal" aria-live="polite">
    <div class="dgHead"><b>🎯 Цель на сегодня</b><span id="dgCount">0/5 ⭐</span></div>
    <div class="dgBar"><i id="dgFill"></i></div>
  </div>

  <!-- Заметка от специалиста (заполняется во вкладке «Обо мне») -->
  <section class="specNote" id="specNote" aria-label="Заметка от специалиста">
    <div class="snAva" id="specNoteAva">👩‍⚕️</div>
    <div class="snBody">
      <div class="snHead"><b id="specNoteName">Специалист</b><span>пишет для родителей и детей</span></div>
      <p class="snText" id="specNoteText"></p>
    </div>
  </section>

  <h2 class="sectTitle" id="games">
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <g fill="#FFC53D">
        <ellipse cx="24" cy="31" rx="12" ry="10"/>
        <circle cx="10" cy="18" r="5.5"/>
        <circle cx="19" cy="11" r="5.5"/>
        <circle cx="29" cy="11" r="5.5"/>
        <circle cx="38" cy="18" r="5.5"/>
      </g>
    </svg>
    Во что поиграем? <small id="gamesFor">Играем за: —</small>
  </h2>
  <div class="map-wrapper" id="gameMap" role="group" aria-label="Карта островов навыков">
    <!-- Фон: цветная сцена-рамка джунглей (по референсу) -->
    <svg class="map-bg" viewBox="0 0 1000 600" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <radialGradient id="jungleSky" cx="50%" cy="40%" r="78%">
          <stop offset="0%" stop-color="#FFF7D6"/>
          <stop offset="45%" stop-color="#D9EDC2"/>
          <stop offset="100%" stop-color="#A8D8A0"/>
        </radialGradient>
        <linearGradient id="jungleFar" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#B7D9A6"/>
          <stop offset="100%" stop-color="#8FC49A"/>
        </linearGradient>
      </defs>
      <rect width="1000" height="600" fill="url(#jungleSky)"/>
      <!-- дальние туманные деревья -->
      <path d="M120 360 q40 -60 90 -46 q30 -44 80 -30 q36 -40 86 -22 q42 -34 92 -12 q40 -30 88 -8 q46 -26 94 0 q40 -24 86 -2 q44 -20 96 6 l0 120 -700 0 Z" fill="url(#jungleFar)" opacity=".8"/>
      <!-- средние деревья -->
      <path d="M90 400 q50 -70 110 -50 q40 -48 100 -30 q46 -40 104 -16 q50 -32 108 -6 q52 -26 110 2 q50 -24 106 4 q46 -20 100 8 l0 90 -838 0 Z" fill="#3E8F5C"/>
      <g fill="#5C3016"><rect x="382" y="300" width="14" height="90" rx="6"/><rect x="642" y="316" width="12" height="80" rx="6"/></g>
      <g fill="#2E7D4F"><ellipse cx="389" cy="286" rx="52" ry="40"/><ellipse cx="648" cy="304" rx="44" ry="34"/><ellipse cx="500" cy="322" rx="60" ry="36"/></g>
      <!-- ближние кусты -->
      <path d="M60 470 q60 -50 140 -36 q70 -44 160 -28 q80 -36 180 -14 q90 -30 190 -6 q90 -26 210 8 l0 90 -880 0 Z" fill="#1E6E46"/>
      <!-- тёмная рамка: стволы и кроны -->
      <g fill="#0A2C24">
        <path d="M56 600 C 44 430, 78 260, 58 96 L 150 60 C 128 240, 158 420, 170 600 Z"/>
        <path d="M944 600 C 956 430, 922 260, 942 96 L 850 60 C 872 240, 842 420, 830 600 Z"/>
        <ellipse cx="40" cy="60" rx="290" ry="190"/>
        <ellipse cx="960" cy="50" rx="300" ry="200"/>
        <ellipse cx="500" cy="-40" rx="360" ry="110"/>
      </g>
      <!-- лианы сверху -->
      <g stroke="#0A2C24" stroke-width="7" fill="none" stroke-linecap="round">
        <path d="M210 30 C 340 120, 560 132, 790 44"/>
        <path d="M300 22 C 430 88, 610 92, 720 30"/>
        <path d="M420 104 q8 46 26 60"/>
        <path d="M620 100 q-6 42 -22 58"/>
      </g>
      <g fill="#0A2C24"><ellipse cx="448" cy="168" rx="10" ry="16"/><ellipse cx="596" cy="162" rx="10" ry="16"/></g>
      <!-- нижняя тёмная листва -->
      <path d="M0 600 L0 508 q40 -34 84 -6 q30 -26 64 -6 q34 -30 72 -8 q36 -24 74 -2 q40 -28 78 -4 q36 -24 74 -2 q40 -26 78 -2 q38 -26 76 -2 q40 -24 78 0 q36 -22 74 0 q40 -20 80 4 l0 128 Z" fill="#071E18"/>
      <!-- тропические листья по краям -->
      <g fill="#071E18">
        <path d="M20 470 q60 6 96 48 q-64 20 -118 -14 Z"/>
        <path d="M110 430 q52 18 70 66 q-60 6 -96 -30 Z"/>
        <path d="M980 460 q-60 10 -92 56 q64 16 112 -22 Z"/>
        <path d="M890 428 q-50 22 -66 70 q60 2 94 -36 Z"/>
      </g>
    </svg>
    <!-- пунктирный маршрут между островами -->
    <svg class="map-trail" viewBox="0 0 1000 600" preserveAspectRatio="none" aria-hidden="true">
      <path class="trailPath" d="M180 192 C 280 120, 340 96, 420 96 C 520 96, 610 128, 690 156 C 770 184, 810 270, 790 372 C 740 460, 430 478, 280 420" fill="none" stroke="#FFC53D" stroke-width="6" stroke-linecap="round" stroke-dasharray="2 18"/>
    </svg>
    <span class="map-kesha" aria-hidden="true">🦜</span>
    <div class="map-nodes" id="mapNodes"></div>
  </div>

  <div id="about">
    <div class="aboutBox">
      <h3>🪶 О комплексе</h3>
      <div class="aboutChips">
        <div><b>🎤</b>Микрофон ловит поток воздуха: голос отсекается полосовым фильтром и voiceRatio. Звук не покидает устройство.</div>
        <div><b>🦜</b>Кеша говорит нейро-голосом из MP3, а без файлов — браузерным синтезом. Текст всегда дублируется в облачке.</div>
        <div><b>🗂</b>Кабинет: расписание, журнал с фильтрами и печатью, график, цели, достижения, настройки и PIN.</div>
        <div><b>🌿</b>Игра считает выдохи и напоминает отдохнуть — дыхательные упражнения только с паузами.</div>
      </div>
    </div>
  </div>
  <footer id="appFooter">«Игры Попугая»</footer>
</section>

<!-- ==================== ZONE: остров с карточками игр ==================== -->
<section class="screen" id="screen-zone" hidden>
  <div class="bg-animation-layer" aria-hidden="true"></div>
  <div class="zoneCover" id="zoneCover">
    <h2 id="zoneCoverTitle"></h2>
    <p class="zoneCoverSub">Выбери игру — Кеша уже ждёт!</p>
  </div>
  <div class="grid" id="zoneGrid"></div>
</section>

<!-- ==================== SHIP ==================== -->
<section class="screen gameScreen" id="screen-ship" hidden>
  <div class="stage" id="shipStage">
    <canvas id="shipCanvas" role="img" aria-label="Игра Кораблик: дуй в микрофон — ветер наполнит парус, кораблик плывёт к острову через звёздные ворота"></canvas>
    <div class="hudTop">
      <div class="progTrack">
        <div class="progFill" id="shipProg"></div>
        <span class="progMark" id="shipMark">⛵</span>
        <span class="progEnd">🏝️</span>
      </div>
      <div class="hudChip">⭐ <b id="shipStars">0/8</b></div>
      <div class="hudChip">⏱ <b id="shipTime">0с</b></div>
    </div>
    <div class="stage-hint" id="shipHint">Вдохни носом и дуй 🌬️ Проплывай звёздные ворота, не прерывая выдох!</div>
    <div class="pacer" id="shipPacer" hidden>
      <div class="ring"><div class="core"></div></div>
      <span>Вдох носом 👃</span>
    </div>
    <div class="gauge">
      <label>Ветер <em id="shipWindPct">0%</em></label>
      <div class="gbar">
        <div class="gfill" id="shipGaugeFill"></div>
        <div class="gateMark" id="shipGateMark"></div>
      </div>
    </div>
    <div id="shipSmooth">✨ Ровный выдох!</div>
  </div>
  <div class="dock">
    <div class="micGroup">
      <button class="micToggle">
        <span class="micLong">🎤 Включить микрофон</span>
        <span class="micShort">🎤 ВЫКЛ</span>
      </button>
      <span class="voiceWarn" title="Это голос — нужен выдох">🎤</span>
      <div class="micMeter"><div class="micMeterFill"></div></div>
      <div class="sensWrap">
        <input type="range" class="sensInput" min="0.5" max="3" step="0.1" aria-label="Чувствительность микрофона">
        <small>чувств.</small>
      </div>
    </div>
    <button class="windBtn">🌬️ ВЕТЕР — держи!<small class="keyHint">или держи пробел</small></button>
    <div class="dockTools">
      <button class="tool calBtn" title="Калибровка тишины" aria-label="Калибровка">🎚️</button>
      <button class="tool pacerBtn" title="Ритм дыхания" aria-label="Ритм дыхания">🫁</button>
      <button class="tool introBtn" data-game="ship" title="Кеша объяснит" aria-label="Инструкция Кеши">🦜</button>
      <div class="selWrap">
        <select class="sel diffSelect" data-game="ship" aria-label="Сложность">
          <option value="easy">Легко</option>
          <option value="norm">Норма</option>
          <option value="hard">Сложно</option>
        </select>
        <small>режим</small>
      </div>
      <button class="tool pauseBtn" title="Пауза" aria-label="Пауза">⏸</button>
      <button class="tool" id="shipRestart" title="Заново" aria-label="Заново">↻</button>
    </div>
  </div>
</section>

<!-- ==================== ODD ONE OUT ==================== -->
<section class="screen" id="screen-odd" hidden>
  <div class="centerCol">
    <div class="roundBar">
      <div class="dots" id="oddDots"></div>
      <div class="hudChip">Раунд <b id="oddRoundLabel">1/8</b></div>
      <div class="hudChip">⭐ <b id="oddStars">0</b></div>
    </div>
    <h2 class="qTitle">Что здесь лишнее? 🤔</h2>
    <p class="qSub" id="oddSub">Нажми на картинку, которая не подходит к трём другим</p>
    <div class="oddGrid" id="oddGrid"></div>
    <div class="oddTools">
      <button class="hintBtn" id="oddHintBtn">💡 Подсказка</button>
      <div class="selWrap">
        <select class="sel" id="oddSound" aria-label="Звук для отработки">
          <option value="all">Все звуки</option>
          <option value="Р">[Р]</option>
          <option value="Л">[Л]</option>
          <option value="С">[С]</option>
          <option value="Ш">[Ш]</option>
        </select>
        <small>звук</small>
      </div>
      <div class="selWrap">
        <select class="sel diffSelect" data-game="odd" aria-label="Сложность">
          <option value="easy">Легко</option>
          <option value="norm">Норма</option>
          <option value="hard">Сложно</option>
        </select>
        <small>режим</small>
      </div>
      <button class="tool introBtn" data-game="odd" title="Кеша объяснит" aria-label="Инструкция Кеши">🦜</button>
      <button class="tool pauseBtn" title="Пауза" aria-label="Пауза">⏸</button>
      <button class="tool" id="oddRestart" title="Заново" aria-label="Заново">↻</button>
    </div>
    <p class="hintText" id="oddHintText"></p>
    <div class="banner" id="oddBanner" hidden>
      <span class="cat" id="oddCat"></span>
      <p class="why" id="oddWhy"></p>
      <div class="sayRow">
        <p><b>Скажи целиком:</b> <span id="oddSay"></span></p>
        <button class="sayBig" id="oddSayBtn" aria-label="Послушать фразу">🔊</button>
      </div>
      <button class="nextBtn" id="oddNext">Дальше →</button>
    </div>
  </div>
</section>

<!-- ==================== BALLOON ==================== -->
<section class="screen gameScreen" id="screen-balloon" hidden>
  <div class="stage" id="balStage">
    <canvas id="balCanvas" role="img" aria-label="Игра Воздушный шарик: дуй плавно — шарик надувается до золотой метки, не дуй слишком сильно"></canvas>
    <div class="hudTop">
      <div class="hudChip" id="balRounds">🎈🎈🎈</div>
      <div class="hudChip" id="balState">Дуй плавно…</div>
      <div class="hudChip" style="margin-left:auto">💥 <b id="balPops">0</b></div>
    </div>
    <div class="stage-hint" id="balHint">Дуй ровно и мягко: до метки 🎯 и удержи. Переборщишь — лопнет!</div>
    <div class="pacer" id="balPacer" hidden>
      <div class="ring"><div class="core"></div></div>
      <span>Вдох носом 👃</span>
    </div>
    <div class="gauge">
      <label>Размер <em id="balPct">0%</em></label>
      <div class="gbar">
        <div class="gzones"><i id="balZone"></i></div>
        <div class="gneedle" id="balNeedle"></div>
      </div>
    </div>
  </div>
  <div class="dock">
    <div class="micGroup">
      <button class="micToggle">
        <span class="micLong">🎤 Включить микрофон</span>
        <span class="micShort">🎤 ВЫКЛ</span>
      </button>
      <span class="voiceWarn" title="Это голос — нужен выдох">🎤</span>
      <div class="micMeter"><div class="micMeterFill"></div></div>
      <div class="sensWrap">
        <input type="range" class="sensInput" min="0.5" max="3" step="0.1" aria-label="Чувствительность микрофона">
        <small>чувств.</small>
      </div>
    </div>
    <button class="windBtn">🌬️ ВЕТЕР — держи!<small class="keyHint">или держи пробел</small></button>
    <div class="dockTools">
      <button class="tool calBtn" title="Калибровка тишины" aria-label="Калибровка">🎚️</button>
      <button class="tool pacerBtn" title="Ритм дыхания" aria-label="Ритм дыхания">🫁</button>
      <button class="tool introBtn" data-game="balloon" title="Кеша объяснит" aria-label="Инструкция Кеши">🦜</button>
      <div class="selWrap">
        <select class="sel diffSelect" data-game="balloon" aria-label="Сложность">
          <option value="easy">Легко</option>
          <option value="norm">Норма</option>
          <option value="hard">Сложно</option>
        </select>
        <small>режим</small>
      </div>
      <button class="tool pauseBtn" title="Пауза" aria-label="Пауза">⏸</button>
      <button class="tool" id="balRestart" title="Заново" aria-label="Заново">↻</button>
    </div>
  </div>
</section>

<!-- ==================== RHYTHM ==================== -->
<section class="screen" id="screen-rhythm" hidden>
  <div class="centerCol">
    <div class="roundBar">
      <div class="dots" id="rDotsLevel"></div>
      <div class="hudChip">Узор <b id="rLevel">1/6</b></div>
      <div class="hudChip">🎯 с 1-го раза: <b id="rFirst">0</b></div>
    </div>
    <div class="parrotBig" id="rParrot" aria-hidden="true">🦜</div>
    <div class="rPhase listen" id="rPhase" aria-live="polite">Слушай…</div>
    <div class="rDots" id="rDots"></div>
    <div class="rPads" id="rPads">
      <button class="pad padLow" id="padLow">🥁 БУМ<small class="keyHint">1 / ←</small></button>
      <button class="pad padHigh" id="padHigh">🔔 ТИК<small class="keyHint">2 / →</small></button>
    </div>
    <p class="rMsg" id="rMsg">Кеша покажет ритм, а ты повтори!</p>
    <div class="oddTools">
      <div class="selWrap">
        <select class="sel diffSelect" data-game="rhythm" aria-label="Сложность">
          <option value="easy">Легко</option>
          <option value="norm">Норма</option>
          <option value="hard">Сложно</option>
        </select>
        <small>режим</small>
      </div>
      <button class="tool introBtn" data-game="rhythm" title="Кеша объяснит" aria-label="Инструкция Кеши">🦜</button>
      <button class="tool pauseBtn" title="Пауза" aria-label="Пауза">⏸</button>
      <button class="tool" id="rRestart" title="Заново" aria-label="Заново">↻</button>
    </div>
  </div>
</section>

<!-- ==================== HARD / SOFT ==================== -->
<section class="screen" id="screen-hard" hidden>
  <div class="centerCol">
    <div class="roundBar">
      <div class="dots" id="hardDots"></div>
      <div class="hudChip">Раунд <b id="hardRoundLabel">1/8</b></div>
      <div class="hudChip">Ошибки: <b id="hardErr">0</b></div>
    </div>
    <h2 class="qTitle">Твёрдый или мягкий? 🪨🌿</h2>
    <p class="qSub">Послушай Кешу: согласный звучит твёрдо или мягко?</p>
    <div class="parrotBig" id="hardParrot" aria-hidden="true">🦜</div>
    <div class="hmWord" id="hardWord"><span class="mystery">? ? ?</span></div>
    <div class="hmNotice" id="hardNotice" hidden>
      <span id="hardNoticeText"></span>
      <button id="hardNoticeBtn">🔊 Включить звук</button>
    </div>
    <div class="hmBtns" id="hardBtns">
      <button class="hmBtn hard" id="hmHard"><em>🪨</em>Твёрдо<small class="keyHint">клавиша 1</small></button>
      <button class="hmBtn soft" id="hmSoft"><em>🌿</em>Мягко<small class="keyHint">клавиша 2</small></button>
    </div>
    <div class="oddTools">
      <button class="hintBtn" id="hardRepeat">🔊 Повтори (без штрафа)</button>
      <div class="selWrap">
        <select class="sel diffSelect" data-game="hard" aria-label="Сложность">
          <option value="easy">Слоги</option>
          <option value="norm">Слова</option>
          <option value="hard">Сложные</option>
        </select>
        <small>режим</small>
      </div>
      <button class="tool introBtn" data-game="hard" title="Кеша объяснит" aria-label="Инструкция Кеши">🦜</button>
      <button class="tool pauseBtn" title="Пауза" aria-label="Пауза">⏸</button>
      <button class="tool" id="hardRestart" title="Заново" aria-label="Заново">↻</button>
    </div>
    <div class="banner" id="hardBanner" hidden>
      <span class="cat" id="hardCat"></span>
      <p class="why" id="hardExplain"></p>
      <button class="nextBtn" id="hardNext">Дальше →</button>
    </div>
  </div>
</section>

<!-- ==================== SYLLABLE PATHS ==================== -->
<section class="screen" id="screen-syll" hidden>
  <div class="centerCol">
    <div class="roundBar">
      <div class="dots" id="syllDots"></div>
      <div class="hudChip">Слово <b id="syllRoundLabel">1/6</b></div>
      <div class="hudChip">🎯 точно: <b id="syllPerfect">0</b></div>
    </div>
    <h2 class="qTitle">Дорожки слогов 👏</h2>
    <div class="syllWord">
      <span class="em" id="syllWordEm">🐶</span>
      <span id="syllWordText">со-ба-ка</span>
    </div>
    <div class="parrotBig" id="syllParrot" aria-hidden="true">🦜</div>
    <div class="rPhase listen" id="syllPhase" aria-live="polite">Слушай…</div>
    <div class="syllTrack" id="syllTrack"></div>
    <button class="syllPad" id="syllPad">👏 ХЛОП!<small class="keyHint">или пробел в такт</small></button>
    <p class="rMsg" id="syllMsg">Кеша хлопает слоги — повтори в том же ритме!</p>
    <div class="syllMic">
      🎤 Можно хлопать голосом:
      <div class="micMeter"><div class="micMeterFill"></div></div>
      <span id="syllMicState">микрофон выкл</span>
    </div>
    <div class="oddTools">
      <div class="selWrap">
        <select class="sel diffSelect" data-game="syll" aria-label="Сложность">
          <option value="easy">2–3 слога</option>
          <option value="norm">3–4 слога</option>
          <option value="hard">4–5 + темп</option>
        </select>
        <small>режим</small>
      </div>
      <button class="tool introBtn" data-game="syll" title="Кеша объяснит" aria-label="Инструкция Кеши">🦜</button>
      <button class="tool pauseBtn" title="Пауза" aria-label="Пауза">⏸</button>
      <button class="tool" id="syllRestart" title="Заново" aria-label="Заново">↻</button>
    </div>
  </div>
</section>

<!-- ==================== MATH ==================== -->
<section class="screen" id="screen-math" hidden>
  <div class="centerCol">
    <div class="roundBar">
      <div class="dots" id="mathDots"></div>
      <div class="hudChip">Раунд <b id="mathRoundLabel">1/8</b></div>
      <div class="hudChip">Ошибки: <b id="mathErr">0</b></div>
    </div>
    <div class="mathHead">
      <span class="ic" id="mathIcon">🔢</span>
      <span class="tx" id="mathPrompt">Сколько яблок?</span>
    </div>
    <div class="parrotBig" id="mathParrot" aria-hidden="true">🦜</div>
    <div class="mathStage" id="mathStage"></div>
    <div class="mathOptions" id="mathOptions"></div>
    <p class="mathFeed" id="mathFeedback"></p>
    <div class="oddTools">
      <button class="hintBtn" id="mathRepeat">🔊 Повтори вопрос</button>
      <div class="selWrap">
        <select class="sel" id="mathMode" aria-label="Режим игры">
          <option value="mix">Всё подряд</option>
          <option value="count">Счёт</option>
          <option value="compare">Сравнение</option>
          <option value="pattern">Закономерность</option>
          <option value="shape">Форма</option>
        </select>
        <small>режим</small>
      </div>
      <div class="selWrap">
        <select class="sel diffSelect" data-game="math" aria-label="Сложность">
          <option value="easy">1–3</option>
          <option value="norm">1–5</option>
          <option value="hard">1–7</option>
        </select>
        <small>уровень</small>
      </div>
      <button class="tool introBtn" data-game="math" title="Кеша объяснит" aria-label="Инструкция Кеши">🦜</button>
      <button class="tool pauseBtn" title="Пауза" aria-label="Пауза">⏸</button>
      <button class="tool" id="mathRestart" title="Заново" aria-label="Заново">↻</button>
    </div>
  </div>
</section>

<!-- ==================== SPECIALIST CABINET ==================== -->
<section class="screen" id="screen-profile" hidden>
  <div id="profRoot"></div>
</section>

<!-- SCALES: математические весы -->
<section class="screen" id="screen-scales" hidden>
  <div class="centerCol">
    <div class="roundBar"><div class="hudChip">Уравняй весы ⚖️</div><div class="hudChip">Сумма: <b id="scalesRightDisplay">0</b></div></div>
    <div class="scales-container" id="scalesStage">
      <div class="scales-frame">
        <div class="scales-knob"></div>
        <div class="scales-post"></div>
        <div class="scales-base"></div>
        <div class="scales-beam" id="scalesBeam">
          <div class="scales-hanger left">
            <svg class="scales-strings" viewBox="0 0 100 56" preserveAspectRatio="none" aria-hidden="true"><path d="M50 2 L8 54 M50 2 L92 54" fill="none" stroke="#33200F" stroke-width="5" stroke-linecap="round"/></svg>
            <div class="scales-bowl left"><span class="pan-label">Вес: <b id="scalesLeftDisplay">5</b></span></div>
          </div>
          <div class="scales-hanger right">
            <svg class="scales-strings" viewBox="0 0 100 56" preserveAspectRatio="none" aria-hidden="true"><path d="M50 2 L8 54 M50 2 L92 54" fill="none" stroke="#33200F" stroke-width="5" stroke-linecap="round"/></svg>
            <div class="scales-bowl right" id="scalesRightPan"><span class="pan-label">Сумма: <b id="scalesPanSum">0</b></span></div>
          </div>
        </div>
      </div>
      <div class="scales-pool" id="scalesPool"></div>
    </div>
    <div class="oddTools">
      <button class="tool introBtn" data-game="scales" title="Кеша объяснит" aria-label="Инструкция Кеши">🦜</button>
      <button class="tool pauseBtn" title="Пауза" aria-label="Пауза">⏸</button>
      <button class="tool" id="scalesRestart" title="Начать заново" aria-label="Заново">↻</button>
    </div>
  </div>
</section>
<!-- MAZE: сказочный лабиринт -->
<section class="screen gameScreen" id="screen-maze" hidden>
  <div class="stage" id="mazeStage">
    <canvas id="mazeCanvas" role="img" aria-label="Игра Лабиринт: поставь палец на синий кружок и веди Кешу по дорожке к трофею"></canvas>
    <div class="hudTop"><div class="hudChip">Наведи и веди 🖱️</div></div>
  </div>
  <div class="dock"><div class="dockTools" style="width:100%;justify-content:center;">
    <button class="tool introBtn" data-game="maze" title="Кеша объяснит" aria-label="Инструкция Кеши">🦜</button>
    <button class="tool pauseBtn" title="Пауза" aria-label="Пауза">⏸</button>
    <button class="tool" id="mazeRestart" title="Начать заново" aria-label="Заново">↻</button>
  </div></div>
</section>
<!-- LOGIC: логические цепочки -->
<section class="screen" id="screen-logic" hidden>
  <div class="centerCol">
    <div class="roundBar"><div class="hudChip">Что дальше? 🤔</div></div>
    <div class="logic-sequence" id="logicSequence"></div>
    <div class="logic-options" id="logicOptions"></div>
    <div class="oddTools">
      <button class="tool introBtn" data-game="logic" title="Кеша объяснит" aria-label="Инструкция Кеши">🦜</button>
      <button class="tool pauseBtn" title="Пауза" aria-label="Пауза">⏸</button>
      <button class="tool" id="logicRestart" title="Начать заново" aria-label="Заново">↻</button>
    </div>
  </div>
</section>
<!-- PAINT: творческая мастерская -->
<section class="screen gameScreen" id="screen-paint" hidden>
  <div class="paint-toolbar">
    <div class="paintGroup" id="paintColors" role="group" aria-label="Цвета кистей"></div>
    <div class="paintGroup" id="paintTools" role="group" aria-label="Инструменты"></div>
    <div class="paintGroup" id="paintStickers" role="group" aria-label="Стикеры" hidden></div>
    <div class="paintGroup" id="paintSizes" role="group" aria-label="Толщина кисти"></div>
    <button class="tool paintToolBtn" id="paintFillShape" title="Заливать фигуры цветом" aria-label="Заливать фигуры цветом" aria-pressed="false">🏳️</button>
    <button class="tool paintToolBtn" id="paintClear" title="Очистить холст" aria-label="Очистить">🗑</button>
    <button class="btnP green" id="paintSave">💾 Сохранить</button>
  </div>
  <div class="stage" id="paintStage">
    <canvas id="paintCanvas" role="img" aria-label="Белый холст для рисования: выбери цвет и рисуй пальцем или мышкой"></canvas>
    <canvas id="paintPreviewCanvas" aria-hidden="true"></canvas>
  </div>
  <div class="dock"><div class="dockTools" style="width:100%;justify-content:center;">
    <button class="tool introBtn" data-game="paint" title="Кеша объяснит" aria-label="Инструкция Кеши">🦜</button>
    <button class="tool pauseBtn" title="Пауза" aria-label="Пауза">⏸</button>
  </div></div>
</section>
<!-- WORDBUILDER: собери слово -->
<section class="screen" id="screen-wordbuilder" hidden>
  <div class="centerCol">
    <div class="roundBar"><div class="hudChip">Собери слово 🔤</div></div>
    <div class="wb-container">
      <div class="wb-images" id="wbImages"></div>
      <div class="wb-slots" id="wbSlots"></div>
      <div class="wb-pool" id="wbPool" role="group" aria-label="Пузыри с буквами"></div>
    </div>
    <div class="wb-answer-overlay" id="wbAnswer" hidden>
      <div class="wb-answer-card">
        <div class="wb-answer-emoji" id="wbAnswerEmoji">👓</div>
        <div class="wb-answer-stars" aria-hidden="true"><span>★</span><span>★</span><span>★</span></div>
        <div class="wb-answer-word" id="wbAnswerWord">ОЧКИ</div>
        <button class="btnP green" id="wbNext">Дальше →</button>
      </div>
    </div>
    <div class="oddTools">
      <button class="tool introBtn" data-game="wordbuilder" title="Кеша объяснит" aria-label="Инструкция Кеши">🦜</button>
      <button class="tool pauseBtn" title="Пауза" aria-label="Пауза">⏸</button>
      <button class="tool" id="wbRestart" title="Заново" aria-label="Заново">↻</button>
    </div>
  </div>
</section>

<section class="screen" id="screen-cabinet" hidden>
  <div class="tabs">
    <div class="tabsIn" role="navigation" aria-label="Вкладки кабинета">
      <a href="#cab-session" data-spy="cab-session" class="active">⏱ Занятие</a>
      <a href="#cab-schedule" data-spy="cab-schedule">🗓 Расписание</a>
      <a href="#cab-kids" data-spy="cab-kids">👧 Дети</a>
      <a href="#cab-journal" data-spy="cab-journal">📒 Журнал</a>
      <a href="#cab-progress" data-spy="cab-progress">📈 Прогресс</a>
      <a href="#cab-goals" data-spy="cab-goals">🎯 Цели</a>
      <a href="#cab-ach" data-spy="cab-ach">🏆 Достижения</a>
      <a href="#cab-settings" data-spy="cab-settings">⚙️ Настройки</a>
      <a href="#cab-method" data-spy="cab-method">👩‍⚕️ Методика</a>
      <a href="#cab-about" data-spy="cab-about">🪪 Обо мне</a>
    </div>
  </div>

  <div class="cabSec" id="cab-session">
    <div class="cabHead">
      <h2>⏱ Текущее занятие</h2>
      <span class="sub">Результаты игр пишутся сюда автоматически</span>
      <button class="btnP sky small" id="cabPhone" style="margin-left:auto">📲 На телефон</button>
    </div>
    <div class="panelCream green" id="sessionPanel"></div>
    <div class="recentRow" id="recentSessions"></div>
  </div>

  <div class="cabSec" id="cab-schedule">
    <div class="cabHead">
      <h2>🗓 Расписание</h2>
      <span class="sub" id="schedLabel"></span>
      <div style="margin-left:auto;display:flex;gap:8px;flex-wrap:wrap">
        <button class="btnG small" id="schedPrev">← Неделя</button>
        <button class="btnG small" id="schedToday">Сегодня</button>
        <button class="btnG small" id="schedNext">Неделя →</button>
      </div>
    </div>
    <div class="schedWrap">
      <div class="schedGrid" id="schedGrid"></div>
      <div class="schedList" id="schedList"></div>
    </div>
  </div>

  <div class="cabSec" id="cab-kids">
    <div class="cabHead">
      <h2>👧 Дети</h2>
      <span class="sub">Профиль: возраст, звуки, ДЗ, достижения, прогресс</span>
    </div>
    <div class="kidGrid" id="kidGrid"></div>
  </div>

  <div class="cabSec" id="cab-journal">
    <div id="printHead">
      <h1 id="printTitle">Журнал занятий</h1>
      <p id="printMeta"></p>
    </div>
    <div class="cabHead">
      <h2>📒 Журнал занятий</h2>
      <span class="sub" id="jCount"></span>
    </div>
    <div class="jTools">
      <input class="inp jSearch" id="jSearch" type="search" placeholder="🔍 Поиск по имени или заметке…" aria-label="Поиск по журналу">
      <select class="inp" id="jFilter" aria-label="Фильтр по ребёнку"></select>
      <select class="inp" id="jSort" aria-label="Сортировка">
        <option value="date-desc">Сначала новые</option>
        <option value="date-asc">Сначала старые</option>
        <option value="stars-desc">Больше звёзд</option>
        <option value="min-desc">Дольше занятие</option>
      </select>
      <input class="inp" id="jFrom" type="date" aria-label="Дата от">
      <input class="inp" id="jTo" type="date" aria-label="Дата до">
      <select class="inp" id="jStars" aria-label="Фильтр по звёздам">
        <option value="0">Любые звёзды</option>
        <option value="1">1★ и выше</option>
        <option value="2">2★ и выше</option>
        <option value="3">Только 3★</option>
      </select>
      <button class="btnG small" id="jCols">⚙️ Колонки</button>
      <button class="btnG small" id="jPrint">🖨 Печать</button>
      <button class="btnG small" id="jCsv">⬇ CSV</button>
      <button class="btnG small" id="jJson">⬇ JSON</button>
    </div>
    <div class="chipRow" id="jGames" style="margin-bottom:12px"></div>
    <div class="jList" id="jList"></div>
  </div>

  <div class="cabSec" id="cab-progress">
    <div class="cabHead">
      <h2>📈 Прогресс</h2>
      <span class="sub" id="chartWho"></span>
    </div>
    <div class="jTools">
      <select class="inp" id="progChild" aria-label="Ребёнок"></select>
      <select class="inp" id="progMetric" aria-label="Метрика">
        <option value="stars">Звёзды</option>
        <option value="minutes">Минуты</option>
        <option value="games">Число игр</option>
      </select>
      <select class="inp" id="progPeriod" aria-label="Период">
        <option value="7">7 дней</option>
        <option value="30" selected>30 дней</option>
        <option value="all">Всё время</option>
      </select>
      <button class="btnG small" id="progSvg">⬇ SVG</button>
      <button class="btnP small sky" id="progReport">📄 Отчёт</button>
    </div>
    <div id="chartHost"></div>
    <div class="heat" id="heatHost"></div>
  </div>

  <div class="cabSec" id="cab-goals">
    <div class="cabHead">
      <h2>🎯 Цели на месяц</h2>
      <span class="sub">Прогресс отмечается вручную</span>
      <div style="margin-left:auto;display:flex;gap:8px;flex-wrap:wrap">
        <select class="inp" id="goalChild" aria-label="Ребёнок"></select>
        <button class="btnP small green" id="goalAdd">＋ Цель</button>
      </div>
    </div>
    <div id="goalList"></div>
  </div>

  <div class="cabSec" id="cab-ach">
    <div class="cabHead">
      <h2>🏆 Достижения</h2>
      <span class="sub" id="achStats"></span>
      <div style="margin-left:auto;display:flex;gap:8px;flex-wrap:wrap">
        <select class="inp" id="achChild" aria-label="Ребёнок"></select>
        <button class="btnP small berry" id="achGift">🎁 Подарить</button>
      </div>
    </div>
    <div class="achGrid" id="achGrid"></div>
  </div>

  <div class="cabSec" id="cab-settings">
    <div class="cabHead">
      <h2>⚙️ Настройки</h2>
      <span class="sub">Применяются сразу и сохраняются в базе</span>
    </div>
    <div id="settingsHost"></div>
  </div>

  <div class="cabSec" id="cab-method">
    <div class="cabHead">
      <h2>👩‍⚕️ Методика и советы</h2>
      <span class="sub">Цели упражнений к каждой игре</span>
    </div>
    <div class="panelCream gold">
      <p class="methodLead">Игры дополняют занятие, а не заменяют его. Оптимально — 10–15 минут и 2–3 игры за сеанс. Микрофон ловит только поток воздуха: перечёркнутый 🎤 означает «это голос, а нужен выдох». Перед дыхательными играми нажмите 🎚️ «Калибровка» в тишине.</p>
      <div class="methodGrid" id="methodGrid"></div>
    </div>
  </div>

  <div class="cabSec" id="cab-about">
    <div class="cabHead">
      <h2>👩‍⚕️ Обо мне</h2>
      <span class="sub">Профиль специалиста — виден родителям в профиле ребёнка</span>
    </div>
    <div class="panelCream gold" id="aboutMeForm"></div>
  </div>
</section>

</main>

<button id="kidFab" aria-label="Добавить ребёнка">＋</button>

<!-- ==================== GAME TUTORIAL OVERLAY ==================== -->
<div class="scrim" id="tutorial" hidden>
  <div class="panel tutPanel" role="dialog" aria-modal="true" aria-labelledby="tutTitle">
    <button class="xBtn" id="tutSkip" aria-label="Пропустить инструкцию">✕</button>
    <div class="tutMascot" id="tutMascot">
      <svg viewBox="0 0 260 244" role="img" aria-label="Кеша объясняет игру">
        <g stroke="#33200F" stroke-width="3" stroke-linecap="round" fill="none">
          <path d="M96 208q-14 22-30 26" stroke="#0E7DC2" stroke-width="10"/>
          <path d="M116 214q-6 22-16 30" stroke="#FFC53D" stroke-width="10"/>
          <path d="M136 216q2 20-2 28" stroke="#E8332F" stroke-width="10"/>
        </g>
        <rect x="52" y="226" width="156" height="12" rx="6" fill="#8A4B2A" stroke="#33200F" stroke-width="3"/>
        <ellipse cx="130" cy="158" rx="72" ry="66" fill="#E8332F" stroke="#33200F" stroke-width="4"/>
        <ellipse cx="132" cy="178" rx="36" ry="32" fill="#FFC53D"/>
        <ellipse cx="132" cy="184" rx="24" ry="22" fill="#FFE9A8"/>
        <path d="M196 130q26 22 14 62q-20-6-30-30q-4-20 16-32z" fill="#0E7DC2" stroke="#33200F" stroke-width="3.5"/>
        <path class="tutWing" d="M64 130q-26 22-14 62q20-6 30-30q4-20-16-32z" fill="#0E7DC2" stroke="#33200F" stroke-width="3.5"/>
        <g stroke="#33200F" stroke-width="3" fill="none" stroke-linecap="round">
          <path d="M108 218q-4 8 2 12"/>
          <path d="M114 218q-2 8 4 12"/>
          <path d="M146 218q-4 8 2 12"/>
          <path d="M152 218q-2 8 4 12"/>
        </g>
        <g stroke="#33200F" stroke-width="3">
          <path d="M112 52q-10-26 4-38q6 16 8 34z" fill="#FFC53D"/>
          <path d="M128 46q-2-30 14-38q2 18-2 38z" fill="#FF7A1A"/>
          <path d="M144 50q8-24 24-26q-4 16-12 30z" fill="#FFC53D"/>
        </g>
        <circle cx="130" cy="102" r="60" fill="#E8332F" stroke="#33200F" stroke-width="4"/>
        <ellipse cx="130" cy="116" rx="46" ry="38" fill="#FFF6E3" stroke="#33200F" stroke-width="3"/>
        <g stroke="#E8332F" stroke-width="1.6" opacity=".5" fill="none">
          <path d="M96 128q10 4 20 2"/>
          <path d="M144 130q10 2 18-2"/>
        </g>
        <circle cx="104" cy="100" r="15" fill="#FFFDF5" stroke="#33200F" stroke-width="3"/>
        <circle cx="156" cy="100" r="15" fill="#FFFDF5" stroke="#33200F" stroke-width="3"/>
        <circle cx="105" cy="102" r="7.5" fill="#33200F"/>
        <circle cx="108" cy="99" r="2.6" fill="#FFFFFF"/>
        <circle cx="155" cy="102" r="7.5" fill="#33200F"/>
        <circle cx="158" cy="99" r="2.6" fill="#FFFFFF"/>
        <path d="M112 116q-12 4-10 18q2 12 14 16q-4-12 2-24z" fill="#6B4E33" stroke="#33200F" stroke-width="3"/>
        <path class="tutBeak" d="M118 112q26-4 30 16q2 18-16 30q-8 4-12-2q8-14 2-30q-2-8-4-14z" fill="#E8D9B8" stroke="#33200F" stroke-width="3"/>
        <path d="M132 152q-2 8-10 10q6 2 12-2z" fill="#33200F"/>
        <circle cx="122" cy="120" r="2.4" fill="#33200F"/>
      </svg>
    </div>
    <h2 id="tutTitle">Кеша объясняет</h2>
    <div class="tutBubble"><p id="tutText"></p></div>
    <div class="resBtns">
      <button class="btnP green" id="tutPlay">▶ Играть</button>
      <button class="btnG" id="tutRepeat">🔊 Повторить</button>
    </div>
    <p class="tutHint keyHint">Enter — играть, Esc — пропустить</p>
  </div>
</div>

<!-- ==================== RESULT ==================== -->
<div class="scrim" id="result" hidden>
  <div class="panel paperScroll" role="dialog" aria-modal="true" aria-labelledby="resTitle">
    <div id="resEmoji">🎉</div>
    <h2 id="resTitle">Молодец!</h2>
    <div id="resStars"><span>★</span><span>★</span><span>★</span></div>
    <div id="resLines"></div>
    <div class="resBtns">
      <button class="btnP" id="resReplay">↻ Ещё раз</button>
      <button class="btnP sky" id="resCab">📊 В кабинет</button>
      <button class="btnG" id="resHub">🪶 К играм</button>
    </div>
  </div>
</div>

<!-- ==================== PAUSE ==================== -->
<div class="scrim" id="pause" hidden>
  <div class="panel" role="dialog" aria-modal="true" aria-labelledby="pauseTitle">
    <div style="font-size:52px">⏸</div>
    <h2 id="pauseTitle">Пауза</h2>
    <p>Отдохни, попей воды — и продолжим 🌿</p>
    <div class="resBtns">
      <button class="btnP green" id="pauseResume">▶ Продолжить</button>
      <button class="btnG" id="pauseRestart">↻ Заново</button>
      <button class="btnG" id="pauseExit">🪶 К играм</button>
    </div>
  </div>
</div>

<!-- ==================== PHONE / QR ==================== -->
<div class="scrim" id="phone" hidden>
  <div class="panel paperScroll" role="dialog" aria-modal="true" aria-labelledby="phoneTitle">
    <button class="xBtn" id="phClose" aria-label="Закрыть">✕</button>
    <h2 id="phoneTitle">📲 Открыть на телефоне</h2>
    <p class="lead">Отправь ссылку, покажи QR-код или поставь иконку на домашний экран.</p>
    <div id="phStatus"></div>
    <div class="urlRow">
      <input class="inp" id="phUrl" readonly aria-label="Ссылка на приложение">
      <button class="btnP sky small" id="phCopy">📋 Копировать</button>
      <button class="btnP green small" id="phShare">📤 Отправить</button>
    </div>
    <div class="qrWrap">
      <canvas id="phQr" width="210" height="210" aria-label="QR-код ссылки"></canvas>
      <div class="qrSide">
        <h4>Наведи камеру 📷</h4>
        <p id="phQrNote">QR строится прямо в браузере, без интернета и внешних сервисов.</p>
      </div>
    </div>
    <div class="phBlock">
      <h3>👩 Как пользоваться маме</h3>
      <ol class="steps">
        <li>Открыть ссылку или навести камеру на QR-код.</li>
        <li>Нажать <b>«🎤 ВКЛ»</b> и разрешить микрофон.</li>
        <li>Дуть в <b>нижний край телефона</b>. Перечёркнутый 🎤 — это голос, нужен выдох.</li>
        <li>Меню браузера → <b>«На экран Домой»</b>.</li>
      </ol>
    </div>
    <div class="phBlock" id="phPublish">
      <h3>🚀 Как получить ссылку</h3>
      <ol class="steps">
        <li>Положи папку проекта (<span class="codeTag">index.html</span>, <span class="codeTag">styles.css</span>, <span class="codeTag">app.js</span>, <span class="codeTag">assets</span>) на компьютер.</li>
        <li>Открой <b>app.netlify.com/drop</b>.</li>
        <li>Перетащи папку — получишь ссылку с https, микрофон заработает.</li>
      </ol>
    </div>
  </div>
</div>

<!-- ==================== ONBOARDING ==================== -->
<div class="scrim" id="onboard" hidden>
  <div class="panel paperScroll" role="dialog" aria-modal="true" aria-label="Знакомство с Кешей">
    <div class="obDots" id="obDots"><i class="on"></i><i></i><i></i></div>
    <div id="obBody"></div>
  </div>
</div>

<!-- ==================== CABINET PIN ==================== -->
<div class="scrim" id="pin" hidden>
  <div class="panel" role="dialog" aria-modal="true" aria-labelledby="pinTitle">
    <h2 id="pinTitle">🔒 Кабинет закрыт</h2>
    <p class="lead">Введите PIN специалиста (4 цифры).</p>
    <div class="field">
      <input class="inp" id="pinInput" type="password" inputmode="numeric" maxlength="4" autocomplete="off" aria-label="PIN">
    </div>
    <p class="err" id="pinErr"></p>
    <div class="dActions" style="justify-content:center">
      <button class="btnP" id="pinGo">Открыть</button>
      <button class="btnG" id="pinCancel">К играм</button>
    </div>
    <p class="lead" style="margin-top:12px">PIN снимается в настройках кабинета или полным сбросом данных.</p>
  </div>
</div>

<!-- ==================== SIDE DRAWER ==================== -->
<div id="drawer" hidden>
  <div class="dScrim" id="dScrim"></div>
  <div class="dPanel paperScroll" id="dPanel" role="dialog" aria-modal="true"></div>
</div>

<!-- ==================== KESHA SPEECH BUBBLE ==================== -->
<div id="keshaSays" hidden aria-live="polite">
  <svg class="ksHead" viewBox="0 0 48 48" aria-hidden="true">
    <g stroke="#33200F" stroke-width="2">
      <path d="M20 6q-2-5 2-6q1 4 2 6z" fill="#FFC53D"/>
      <path d="M25 6q1-6 5-5q-1 4-2 6z" fill="#FF7A1A"/>
      <circle cx="24" cy="22" r="15" fill="#E8332F"/>
      <ellipse cx="24" cy="27" rx="10" ry="8" fill="#FFF6E3"/>
      <path class="ksBeak" d="M22 25q8 0 8 7q0 6-7 8q3-7-1-15z" fill="#E8D9B8"/>
    </g>
    <circle cx="18" cy="20" r="3.4" fill="#FFFFFF"/>
    <circle cx="18.6" cy="20.4" r="1.8" fill="#33200F"/>
    <circle cx="30" cy="20" r="3.4" fill="#FFFFFF"/>
    <circle cx="30.6" cy="20.4" r="1.8" fill="#33200F"/>
  </svg>
  <span class="ksText" id="ksText"></span>
  <button class="ksBtn" id="ksBtn" hidden></button>
</div>

<div id="toasts" aria-live="polite"></div>
<div id="giftOverlay" hidden></div>
<canvas id="fx"></canvas>

<script>
/* Регистрация Service Worker (PWA + офлайн). Работает только по https или localhost. */
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('sw.js').catch(function (e) { console.warn('SW не зарегистрирован', e); });
  });
}
</script>
</body>
</html>
```

## `manifest.json`

```json
{
  "id": "./",
  "name": "Игры Попугая — логопедический комплекс",
  "short_name": "Игры Попугая",
  "description": "7 логопедических мини-игр с попугаем Кешей: речевое дыхание, логика, ритм, слоги и счёт. Кабинет специалиста и дневник занятий.",
  "lang": "ru",
  "dir": "ltr",
  "start_url": "./index.html",
  "scope": "./",
  "display": "standalone",
  "orientation": "portrait",
  "theme_color": "#0C3A33",
  "background_color": "#0C3A33",
  "categories": ["education", "kids", "games"],
  "icons": [
    { "src": "assets/icons/icon.svg", "sizes": "any", "type": "image/svg+xml" },
    { "src": "assets/icons/icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "assets/icons/icon-512.png", "sizes": "512x512", "type": "image/png" },
    { "src": "assets/icons/icon-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ]
}
```

## `sw.js`

```javascript
/* sw.js — Игры Попугая: офлайн-кэш (cache-first).
   ПРАВИЛО РЕЛИЗА: при любом изменении js/css/html/иконок — поднять VERSION,
   иначе клиенты останутся на старом кэше. Список PRECACHE обязан совпадать
   с фактическими подключениями в index.html (см. tools/split.sh). */
var VERSION = 'kesha-v2.0.3';
var CORE = VERSION + '-core';
var RUNTIME = VERSION + '-runtime';

/* Ядро: пре-кэш при установке */
var PRECACHE = [
  './',
  './index.html',
  './manifest.json',
  /* css */
  './css/base.css', './css/background.css', './css/hub.css', './css/games.css',
  './css/cabinet.css', './css/overlays.css', './css/toast.css', './css/profile.css', './css/zones.css', './css/responsive.css',
  './css/a11y.css', './css/print.css',
  /* js */
  './js/adapters.js', './js/utils.js', './js/core.js', './js/store.js',
  './js/audio-fx.js', './js/kesha-voice.js', './js/music.js', './js/recorder.js', './js/mic.js', './js/achievements.js',
  './js/ui/toast.js', './js/ui/mascot.js', './js/ui/hub.js', './js/ui/screens.js',
  './js/games/ship.js', './js/games/balloon.js', './js/games/odd.js',
  './js/games/rhythm.js', './js/games/hard.js', './js/games/syll.js',
  './js/games/math.js', './js/games/scales.js', './js/games/maze.js', './js/games/logic.js', './js/games/paint.js', './js/games/wordbuilder.js', './js/games/registry.js',
  './js/ui/cabinet.js', './js/ui/streak.js', './js/ui/profile.js', './js/wiring.js', './js/boot.js',
  /* иконки */
  './assets/icons/icon.svg', './assets/icons/icon-192.png',
  './assets/icons/icon-512.png', './assets/icons/icon-maskable-512.png'
];

/* Шрифты Google Fonts и озвучки Кеши кэшируются по требованию (runtime),
   не пре-кэшем — они большие и не нужны для первого запуска. */
var RUNTIME_HOSTS = [/fonts\.googleapis\.com/, /fonts\.gstatic\.com/];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CORE)
      .then(function (c) {
        return c.addAll(PRECACHE.map(function (u) { return new Request(u, { cache: 'reload' }); }));
      })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys.map(function (k) {
          if (k !== CORE && k !== RUNTIME) return caches.delete(k);
        }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('message', function (e) { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  var sameOrigin = url.origin === location.origin;
  if (!sameOrigin && !RUNTIME_HOSTS.some(function (re) { return re.test(url.host); })) return;

  /* Навигация: офлайн отдаём закэшированную оболочку */
  if (req.mode === 'navigate') {
    e.respondWith(
      caches.match('./index.html').then(function (hit) { return hit || fetch(req); })
    );
    return;
  }

  /* Ассеты: cache-first, промах -> сеть -> кладём в кэш */
  e.respondWith(
    caches.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(sameOrigin ? CORE : RUNTIME).then(function (c) { c.put(req, copy); });
        }
        return res;
      });
    })
  );
});
```

## `css/base.css`

```css
/* css/base.css — механический сплит из styles.css, секции: шапка/:root/base + header + screens. */
/* ============================================================
   Игры Попугая — styles.css
   Themes: jungle (default) / light / dark via html[data-theme]
   ============================================================ */

:root{
  --tiger:#FF7A1A; --tiger-deep:#E85D04; --tiger-soft:#FFA63E;
  --leaf:#7ED321; --leaf-deep:#4CA818; --math:#0C8A5A;
  --sky:#29B6E8; --sea:#0E7DC2; --gold:#FFC53D; --coral:#FF4D5E;
  --berry:#E84393; --plum:#7A2E5E; --scarlet:#E8332F; --info:#37C4F0;

  --bg-a:#0B332E; --bg-b:#12523C; --bg-c:#1E6E46;
  --text:#FFF6E3; --text-dim:#9FCDB0;
  --surface:#FFF6E3; --surface2:#FFEFD2; --surface3:#FFFBF0;
  --ink:#33200F; --ink-soft:#6B4E33; --line:#E8D9B8; --star-ink:#B8860B;
  --hdr-bg:rgba(9,38,31,.92);
  --chip-bg:rgba(255,246,227,.10); --chip-line:rgba(255,246,227,.22);
  --scrim:rgba(7,26,20,.78); --track:#071E18;
  --panel-bg:rgba(7,30,24,.60); --panel-line:rgba(255,246,227,.20);

  --ease:cubic-bezier(.22,1,.36,1); --pop:cubic-bezier(.34,1.56,.64,1); --t:.3s;
  --safeT:env(safe-area-inset-top,0px); --safeB:env(safe-area-inset-bottom,0px);
  --hdr:64px; --hdrT:calc(var(--hdr) + var(--safeT)); --tabs:52px;
  --rad:22px; --dockH:0px; --mx:-100px; --my:-100px;
  --disp:'Comfortaa',system-ui,sans-serif; --body:'Nunito',system-ui,sans-serif;

  --curFeather:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='36' height='36'%3E%3Cpath d='M6 6C15 7.5 24 15 27 27 15 24 7.5 15 6 6Z' fill='%23FF7A1A' stroke='%2333200F' stroke-width='2.2'/%3E%3Cpath d='M9 9L24 24' stroke='%23FFF6E3' stroke-width='1.8' stroke-linecap='round'/%3E%3C/svg%3E") 6 6, auto;
  --curWing:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='36' height='36'%3E%3Cpath d='M5 10C14 4 26 7 32 18 21 19.5 12 19.5 5 10Z' fill='%23FFC53D' stroke='%2333200F' stroke-width='2.2'/%3E%3Cpath d='M8 11L27 15' stroke='%2333200F' stroke-width='1.6' stroke-linecap='round'/%3E%3C/svg%3E") 5 10, pointer;
  --curEye:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='32'%3E%3Cpath d='M3 16C7 9 12 6 16 6s9 3 13 10c-4 7-9 10-13 10S7 23 3 16Z' fill='%23FFF6E3' stroke='%2333200F' stroke-width='2'/%3E%3Ccircle cx='16' cy='16' r='5.4' fill='%230E7DC2'/%3E%3Ccircle cx='16' cy='16' r='2.4' fill='%2333200F'/%3E%3Ccircle cx='18' cy='14' r='1.3' fill='%23fff'/%3E%3C/svg%3E") 16 16, help;
  --curNo:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='32'%3E%3Ccircle cx='16' cy='16' r='11' fill='%23FFE9EB' stroke='%23FF4D5E' stroke-width='3'/%3E%3Cpath d='M9 9L23 23' stroke='%23FF4D5E' stroke-width='3.4' stroke-linecap='round'/%3E%3C/svg%3E") 16 16, not-allowed;
}

html[data-cursor-size="large"]{
  --curFeather:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='48' height='48'%3E%3Cpath d='M8 8C20 10 32 20 36 36 20 32 10 20 8 8Z' fill='%23FF7A1A' stroke='%2333200F' stroke-width='2.6'/%3E%3Cpath d='M12 12L32 32' stroke='%23FFF6E3' stroke-width='2.2' stroke-linecap='round'/%3E%3C/svg%3E") 8 8, auto;
  --curWing:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='48' height='48'%3E%3Cpath d='M7 13C19 5 35 9 43 24 28 26 16 26 7 13Z' fill='%23FFC53D' stroke='%2333200F' stroke-width='2.6'/%3E%3Cpath d='M11 15L36 20' stroke='%2333200F' stroke-width='2' stroke-linecap='round'/%3E%3C/svg%3E") 7 13, pointer;
}

html[data-theme="light"]{
  --bg-a:#EAF7EE; --bg-b:#DCEFE3; --bg-c:#CFE8DA;
  --text:#123326; --text-dim:#4E7A63;
  --surface:#FFFFFF; --surface2:#F3F9F4; --surface3:#FBFDFB;
  --ink:#14301F; --ink-soft:#4B6B57; --line:#D6E7DA; --star-ink:#9A6B00;
  --hdr-bg:rgba(255,255,255,.93);
  --chip-bg:rgba(18,51,38,.06); --chip-line:rgba(18,51,38,.16);
  --scrim:rgba(20,48,31,.50); --track:#CFE8DA;
  --panel-bg:rgba(255,255,255,.72); --panel-line:rgba(18,51,38,.14);
}

html[data-theme="dark"]{
  --bg-a:#080F0D; --bg-b:#0E1A16; --bg-c:#122019;
  --text:#E8F3EC; --text-dim:#8FAE9C;
  --surface:#16241E; --surface2:#1D2F27; --surface3:#20342B;
  --ink:#EAF5EE; --ink-soft:#A9C4B4; --line:#2C4238; --star-ink:#FFC53D;
  --hdr-bg:rgba(8,16,13,.94);
  --chip-bg:rgba(232,243,236,.08); --chip-line:rgba(232,243,236,.18);
  --scrim:rgba(3,8,6,.82); --track:#0A1310;
  --panel-bg:rgba(12,24,20,.72); --panel-line:rgba(232,243,236,.14);
}

/* ---------- base ---------- */
*{margin:0;padding:0;box-sizing:border-box}
html{scroll-behavior:smooth;color-scheme:light}
body{font-family:var(--body);color:var(--text);background:var(--bg-b);min-height:100vh;overflow-x:hidden;overscroll-behavior-y:none;-webkit-tap-highlight-color:transparent;cursor:var(--curFeather)}
[hidden]{display:none!important}
button,input,select,textarea{font-family:inherit;font-size:inherit;color:inherit}
button{border:none;background:none;touch-action:manipulation;-webkit-touch-callout:none;cursor:var(--curWing)}
a,[role="button"],select,label,input[type="range"],input[type="checkbox"],input[type="file"]{cursor:var(--curWing)}
[data-cursor="eye"],.infoSec{cursor:var(--curEye)}
:disabled,.locked,[aria-disabled="true"],.locked *{cursor:var(--curNo)}
input[type="text"],input[type="search"],input[type="date"],input[type="number"],input[type="password"],textarea{cursor:text}
button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible,[tabindex]:focus-visible{outline:3px solid var(--gold);outline-offset:2px;border-radius:8px}
::selection{background:var(--tiger);color:#fff}
img,svg{max-width:100%}

body.cursor-idle,body.cursor-idle *{cursor:none!important}
body.cursor-idle::after{content:"";position:fixed;left:0;top:0;width:36px;height:36px;z-index:120;pointer-events:none;translate:var(--mx) var(--my);background-image:var(--curFeather);background-size:36px 36px;background-repeat:no-repeat;animation:curBreath 2.6s var(--ease) infinite}
@keyframes curBreath{0%,100%{scale:1}50%{scale:1.05}}

*{scrollbar-width:thin;scrollbar-color:var(--tiger) var(--track)}
::-webkit-scrollbar{width:12px;height:12px}
::-webkit-scrollbar-track{background:var(--track);border-radius:8px}
::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--tiger-soft),var(--tiger-deep));border-radius:8px;border:2px solid var(--track)}
.paperScroll{scrollbar-color:var(--tiger) var(--surface2)}
.paperScroll::-webkit-scrollbar-track{background:var(--surface2)}
.paperScroll::-webkit-scrollbar-thumb{border-color:var(--surface2)}
.screen,.panel,.dPanel,.tabsIn,#screen-odd,#screen-rhythm,#screen-hard,#screen-syll,#screen-math{-webkit-overflow-scrolling:touch}

/* ---------- header ---------- */
#hdr{position:fixed;top:0;left:0;right:0;height:var(--hdrT);padding-top:var(--safeT);z-index:60;display:flex;align-items:center;gap:8px;padding-left:clamp(8px,2.4vw,24px);padding-right:clamp(8px,2.4vw,24px);background:var(--hdr-bg);backdrop-filter:blur(12px);border-bottom:2px solid transparent;border-image:linear-gradient(90deg,var(--scarlet),var(--gold),var(--leaf)) 1}
#logoBtn{display:flex;align-items:center;gap:10px;color:var(--text)}
#logoBtn svg{width:36px;height:36px;flex:none;filter:drop-shadow(0 2px 4px rgba(0,0,0,.35));transition:transform var(--t) var(--ease)}
#logoBtn.happy svg{animation:miniHop .8s var(--ease)}
#logoBtn.double svg{animation:miniHop .55s var(--ease) 2}
#logoBtn.sad svg{transform:rotate(14deg) translateY(3px)}
#logoBtn.sleep svg{transform:rotate(8deg)}
@keyframes miniHop{30%{transform:translateY(-7px) rotate(-8deg)}60%{transform:translateY(0) rotate(5deg)}}
#logoBtn b{font-family:var(--disp);font-size:19px;white-space:nowrap}
#logoBtn b i{font-style:normal;color:var(--gold)}
#btnBack{display:flex;align-items:center;gap:6px;font-weight:900;font-size:15px;background:linear-gradient(135deg,var(--tiger),var(--tiger-deep));color:#fff;padding:9px 14px;border-radius:999px;box-shadow:0 3px 0 #9C3D02;transition:transform var(--t) var(--ease);min-height:44px}
#btnBack:active{transform:scale(.97)}
#hdrTitle{font-family:var(--disp);font-size:16px;color:var(--gold);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hnav{display:flex;gap:4px;margin-left:6px}
.hnav a{color:var(--text-dim);text-decoration:none;font-weight:800;font-size:14px;padding:9px 12px;border-radius:999px;transition:background var(--t) var(--ease),color var(--t) var(--ease)}
.hnav a.active{color:#071E18;background:var(--gold)}
#hdrSpacer{flex:1}
.chip{display:flex;align-items:center;gap:7px;background:var(--chip-bg);border:1.5px solid var(--chip-line);border-radius:999px;padding:8px 12px;font-weight:900;font-size:14px;color:var(--text);transition:background var(--t) var(--ease),transform var(--t) var(--ease),opacity .2s var(--ease);white-space:nowrap;min-height:40px}
button.chip:active{transform:scale(.97)}
#childChip{border-color:rgba(255,166,62,.55)}
#childChip.switching{opacity:0;transform:translateY(8px)}
#childAva{font-size:17px;line-height:1}
#sessChip{border-color:rgba(126,211,33,.6);background:rgba(126,211,33,.14)}
#sessChip i{width:8px;height:8px;border-radius:50%;background:var(--leaf);animation:blinkDot .9s linear infinite alternate;flex:none}
#sessChip.paused i{background:var(--gold);animation:none}
@keyframes blinkDot{to{opacity:.25}}
#bank{border-color:rgba(255,197,61,.5)}
#bankVal{color:var(--gold);min-width:36px;text-align:center}
#bank.pulse{animation:bankPulse .6s var(--ease)}
@keyframes bankPulse{30%{transform:scale(1.15);box-shadow:0 0 22px rgba(255,197,61,.7)}}
#micDot{width:9px;height:9px;border-radius:50%;background:#7A8C82;flex:none;transition:background var(--t) var(--ease)}
#micChip.on #micDot{background:var(--leaf);box-shadow:0 0 8px var(--leaf)}
#micChip.req #micDot{background:var(--gold);animation:blinkDot .7s linear infinite alternate}
#micChip.err #micDot{background:var(--coral)}
#btnSound{font-size:17px;min-width:46px;justify-content:center}
#btnSound.off{opacity:.65;border-color:rgba(255,77,94,.55)}
#btnPhone{font-size:16px;min-width:46px;justify-content:center;border-color:rgba(55,196,240,.6);background:rgba(55,196,240,.16)}
#btnCabinet{color:#071E18;background:linear-gradient(135deg,var(--gold),#F5A623);border-color:transparent;font-size:13.5px;box-shadow:0 3px 0 #B87A0A}
#btnCabinet:active{transform:scale(.97)}

/* ---------- screens ---------- */
main{position:relative;z-index:1;padding-top:var(--hdrT)}
.screen{animation:screenIn .35s var(--ease) both}
@keyframes screenIn{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
.screen.leaving{animation:screenOut .18s var(--ease) both}
@keyframes screenOut{to{opacity:0;transform:translateY(-8px)}}

```

## `css/background.css`

```css
/* css/background.css — механический сплит из styles.css, секции: ambient background (#bg, blobs, leaves, birds, grain) */
/* ---------- ambient background ---------- */
#bg{position:fixed;inset:0;z-index:0;pointer-events:none;overflow:hidden;background:linear-gradient(180deg,var(--bg-a) 0%,var(--bg-b) 46%,var(--bg-c) 100%)}
#sun{position:absolute;top:-12vmin;right:-8vmin;width:52vmin;height:52vmin;border-radius:50%;background:radial-gradient(circle,#FFE9A8 0%,rgba(255,197,61,.5) 28%,rgba(255,122,26,.16) 55%,transparent 72%);animation:sunPulse 9s cubic-bezier(.45,0,.55,1) infinite}
html[data-theme="dark"] #sun{opacity:.45}
html[data-theme="light"] #sun{opacity:.8}
@keyframes sunPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.07)}}
.blob{position:absolute;border-radius:50%;filter:blur(70px);opacity:.28}
#blobA{width:44vmax;height:44vmax;left:-14vmax;top:22vh;background:radial-gradient(circle,var(--leaf),transparent 65%);animation:driftA 26s cubic-bezier(.45,0,.55,1) infinite alternate}
#blobB{width:38vmax;height:38vmax;right:-12vmax;bottom:-10vh;background:radial-gradient(circle,var(--berry),transparent 65%);opacity:.16;animation:driftB 32s cubic-bezier(.45,0,.55,1) infinite alternate}
@keyframes driftA{to{transform:translate(9vmax,-7vh)}}
@keyframes driftB{to{transform:translate(-8vmax,-9vh)}}
.leafLayer{position:absolute;left:0;right:0;bottom:0;width:100%;height:26vh;min-height:150px}
.leafLayer svg{width:100%;height:100%;display:block}
html[data-theme="light"] .leafLayer{opacity:.35}
#grain{position:fixed;inset:0;z-index:3;pointer-events:none;opacity:.06;mix-blend-mode:overlay;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)' opacity='0.6'/%3E%3C/svg%3E")}
.leafP{position:absolute;top:-6vh;opacity:.5;animation:leafFall linear infinite}
@keyframes leafFall{0%{transform:translate(0,-6vh) rotate(0)}50%{transform:translate(6vw,50vh) rotate(160deg)}100%{transform:translate(-3vw,108vh) rotate(340deg)}}
#birdLayer{position:fixed;inset:0;z-index:2;pointer-events:none;overflow:hidden}
.bird{position:absolute;font-size:26px;animation:birdFly 9s linear forwards}
.bird span{display:inline-block;animation:flap .35s var(--ease) infinite alternate}
@keyframes birdFly{from{transform:translateX(-8vw)}to{transform:translateX(112vw)}}
@keyframes flap{to{transform:scaleY(.55)}}
.featherFx{position:fixed;z-index:121;width:28px;height:28px;pointer-events:none;animation:featherFall 1.2s var(--ease) forwards}
@keyframes featherFall{0%{opacity:1;transform:translate(0,0) rotate(0)}100%{opacity:0;transform:translate(-16px,74px) rotate(-120deg)}}

```

## `css/hub.css`

```css
/* css/hub.css — механический сплит из styles.css, секции: hero + mascot + game grid + reward shelf + about/footer */
/* ---------- hero + mascot ---------- */
.hero{max-width:1200px;margin:0 auto;padding:clamp(16px,3.2vh,36px) 22px 6px;display:flex;align-items:center;gap:clamp(14px,4vw,48px)}
.mascotWrap{flex:none;position:relative;width:clamp(168px,23vw,264px);animation:screenIn .45s var(--ease) .05s both;cursor:var(--curWing)}
.mascot{width:100%;display:block;animation:idleBob 4.5s cubic-bezier(.45,0,.55,1) infinite;filter:drop-shadow(0 14px 22px rgba(0,0,0,.3));transition:transform var(--t) var(--ease)}
@keyframes idleBob{0%,100%{transform:translateY(0) rotate(-1deg)}50%{transform:translateY(-8px) rotate(1.2deg)}}
.mascotWrap.happy .mascot{animation:parrotFly .9s var(--ease)}
@keyframes parrotFly{25%{transform:translateY(-20px) rotate(-7deg)}55%{transform:translateY(-6px) rotate(5deg)}80%{transform:translateY(-11px) rotate(-2deg)}}
.mascotWrap.chirp .mascot{animation:parrotHop .55s var(--ease)}
.mascotWrap.double .mascot{animation:parrotHop .55s var(--ease) 2}
@keyframes parrotHop{35%{transform:translateY(-13px) rotate(-5deg)}70%{transform:translateY(0) rotate(3deg)}}
#crest{transform-box:fill-box;transform-origin:bottom center;transition:transform .45s var(--ease)}
#pHead{transform-box:fill-box;transform-origin:center 80%;transition:transform .35s var(--ease)}
#wingL{transform-box:fill-box;transform-origin:top right;transition:transform var(--t) var(--ease)}
.mascotWrap.happy #wingL,.mascotWrap.chirp #wingL,.mascotWrap.double #wingL{animation:wingFlap .32s var(--ease) 2}
@keyframes wingFlap{40%{transform:rotate(-28deg)}80%{transform:rotate(7deg)}}
#beak,.tutBeak,.ksBeak{transform-box:fill-box;transform-origin:left center}
.mascotWrap.speaking #beak{animation:beakTalk .26s var(--ease) infinite alternate}
.tutMascot.speaking .tutBeak{animation:beakTalk .26s var(--ease) infinite alternate}
#keshaSays.speaking .ksBeak{animation:beakTalk .26s var(--ease) infinite alternate}
@keyframes beakTalk{from{transform:rotate(0)}to{transform:rotate(11deg) translateY(2px)}}
.mascotWrap.sad #pHead{transform:rotate(9deg) translateY(7px)}
.mascot.sleep{animation:none}
.mascot.sleep #crest{transform:rotate(26deg) translateY(7px) scaleY(.55)}
.mascot.sleep #pHead{transform:rotate(5deg) translateY(4px)}
.lid{transform-box:fill-box;transform-origin:center top;transform:scaleY(0);animation:blink 5.2s linear infinite}
@keyframes blink{0%,91%,100%{transform:scaleY(0)}93.5%,95.5%{transform:scaleY(1)}}
.mascot.sleep .lid{animation:none;transform:scaleY(1);transition:transform .45s var(--ease)}
#pupils,#miniPupils{transition:transform .18s var(--ease)}
.sleepZ{position:absolute;top:6px;right:-8px;font-size:22px;opacity:0;transition:opacity .45s var(--ease);pointer-events:none}
.mascotWrap.sleeping .sleepZ{opacity:1;animation:zFloat 2.4s cubic-bezier(.45,0,.55,1) infinite}
@keyframes zFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-8px)}}
.bubble{position:absolute;top:-14px;right:-52px;max-width:196px;background:var(--surface);color:var(--ink);font-weight:900;font-size:14px;line-height:1.3;padding:10px 14px;border-radius:16px;border:2.5px solid var(--ink);box-shadow:0 6px 0 rgba(0,0,0,.2);transition:opacity var(--t) var(--ease);pointer-events:none}
.bubble::after{content:"";position:absolute;left:18px;bottom:-11px;width:16px;height:16px;background:var(--surface);border-right:2.5px solid var(--ink);border-bottom:2.5px solid var(--ink);transform:rotate(45deg) skew(12deg,12deg)}
.heroTxt{animation:screenIn .45s var(--ease) .15s both}
.heroTxt h1{font-family:var(--disp);font-size:clamp(27px,4.1vw,43px);line-height:1.12;margin-bottom:12px;text-shadow:0 3px 0 rgba(0,0,0,.18)}
.heroTxt h1 .w1{color:var(--tiger-soft)}
.heroTxt h1 .w2{color:var(--gold)}
.heroTxt h1 .w3{color:var(--leaf)}
.heroTxt p{color:var(--text-dim);font-size:clamp(15px,1.5vw,17px);font-weight:700;max-width:56ch;margin-bottom:16px}
.heroChips{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:18px}
.heroChips span{font-size:13px;font-weight:900;background:var(--chip-bg);border:1.5px solid var(--chip-line);padding:6px 12px;border-radius:999px}
.heroBtns{display:flex;gap:12px;flex-wrap:wrap;align-items:center}
.cta{display:inline-flex;align-items:center;gap:10px;font-family:var(--disp);font-weight:700;font-size:17px;color:#fff;text-decoration:none;background:linear-gradient(135deg,var(--tiger),var(--tiger-deep) 60%,#C44B02);padding:14px 26px;border-radius:999px;box-shadow:0 6px 0 #8F3602,0 14px 30px rgba(232,93,4,.35);transition:transform var(--t) var(--ease);min-height:48px}
.cta:active{transform:scale(.97)}
.cta.alt{background:linear-gradient(135deg,var(--leaf),var(--leaf-deep) 65%,#357A0C);box-shadow:0 6px 0 #2C660A}
.cta.sky{background:linear-gradient(135deg,var(--sky),var(--sea) 65%,#0A5E96);box-shadow:0 6px 0 #063A5C}

/* ---------- section titles + game grid ---------- */
#games,#shelf,#about{scroll-margin-top:calc(var(--hdrT) + 18px)}
.sectTitle{max-width:1200px;margin:24px auto 4px;padding:0 22px;font-family:var(--disp);font-size:clamp(20px,2.5vw,27px);display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.sectTitle svg{width:26px;height:26px;flex:none}
.sectTitle small{font-family:var(--body);font-size:13px;font-weight:800;color:var(--text-dim);margin-left:auto}
.grid{max-width:1200px;margin:14px auto 0;padding:0 22px 6px;display:grid;grid-template-columns:repeat(3,1fr);gap:18px;transition:opacity .2s var(--ease),transform .2s var(--ease)}
.grid.switching,.kidGrid.switching,.shelfRow.switching{opacity:0;transform:translateY(8px)}
.gcard{position:relative;text-align:left;background:var(--surface);color:var(--ink);border-radius:var(--rad);border:3px solid var(--ac,var(--tiger));overflow:hidden;box-shadow:0 12px 28px rgba(0,0,0,.28);transition:transform var(--t) var(--ease),box-shadow var(--t) var(--ease);animation:screenIn .4s var(--ease) both;cursor:var(--curWing)}
.gcard:active{transform:scale(.97)}
.gcard::after{content:"";position:absolute;top:0;left:-80%;width:50%;height:100%;transform:skewX(-20deg);background:linear-gradient(90deg,transparent,rgba(255,255,255,.3),transparent);transition:left .45s var(--ease);pointer-events:none}
.gart{height:110px;display:flex;align-items:center;justify-content:center;background:var(--artbg,linear-gradient(160deg,#FFE9A8,#FFC53D));position:relative;overflow:hidden}
.gbody{padding:13px 15px 15px;display:block}
.gbody h3{font-family:var(--disp);font-size:17px;margin-bottom:4px}
.gbody p{font-size:12.8px;font-weight:700;color:var(--ink-soft);line-height:1.35;margin-bottom:10px;min-height:52px}
.gmeta{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.skill{font-size:10.5px;font-weight:900;text-transform:uppercase;letter-spacing:.4px;color:#fff;background:var(--ac,var(--tiger));padding:4px 10px;border-radius:999px}
.best{margin-left:auto;font-size:15px;letter-spacing:2px;color:#C9B896}
.best .lit{color:var(--gold)}
.infoBtn{position:absolute;top:10px;right:10px;z-index:2;width:40px;height:40px;border-radius:50%;font-size:15px;font-weight:900;background:var(--surface);color:var(--ink);border:2px solid var(--ink);box-shadow:0 3px 0 rgba(0,0,0,.2);transition:transform var(--t) var(--ease),background var(--t) var(--ease)}
.infoBtn:active{transform:scale(.97)}
.playTag{position:absolute;left:12px;top:10px;font-size:12px;font-weight:900;background:rgba(7,30,24,.66);color:#fff;padding:5px 11px;border-radius:999px}

/* card artwork */
.art-ship{display:block}
.art-ship svg{width:136px;animation:boatBob 3.2s cubic-bezier(.45,0,.55,1) infinite}
@keyframes boatBob{0%,100%{transform:translateY(0) rotate(-2deg)}50%{transform:translateY(-6px) rotate(2deg)}}
.art-odd{display:grid;grid-template-columns:repeat(2,46px);gap:7px}
.art-odd span{width:46px;height:46px;background:var(--surface);border:2.5px solid var(--leaf-deep);border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:25px}
.art-odd span:last-child{border-color:var(--coral);animation:oddWig 2.6s cubic-bezier(.45,0,.55,1) infinite}
@keyframes oddWig{0%,100%{transform:rotate(8deg)}50%{transform:rotate(-6deg) scale(1.08)}}
.art-bal{display:block}
.art-bal svg{width:84px;animation:balFloat 3.6s cubic-bezier(.45,0,.55,1) infinite}
@keyframes balFloat{0%,100%{transform:translateY(3px)}50%{transform:translateY(-8px)}}
.art-rhy{display:flex;gap:14px;align-items:flex-end}
.art-rhy i{border-radius:50%;display:block}
.art-rhy .d1{width:54px;height:54px;background:radial-gradient(circle at 35% 30%,var(--tiger-soft),var(--tiger-deep));border:3px solid #7A3E1F;animation:pulseA 1.2s var(--ease) infinite}
.art-rhy .d2{width:38px;height:38px;background:radial-gradient(circle at 35% 30%,#8FDBF7,var(--sea));border:3px solid #0A4E7C;animation:pulseA 1.2s var(--ease) .6s infinite}
@keyframes pulseA{0%,100%{transform:scale(1)}12%{transform:scale(1.14)}}
.art-hard{display:flex;gap:14px}
.art-hard span{width:58px;height:58px;border-radius:16px;display:flex;align-items:center;justify-content:center;font-size:29px;border:3px solid rgba(0,0,0,.22)}
.art-hard .h1{background:linear-gradient(160deg,#8FDBF7,var(--sea));animation:pulseA 1.6s var(--ease) infinite}
.art-hard .h2{background:linear-gradient(160deg,#C4E86B,var(--leaf-deep));border-radius:50% 50% 16px 16px;animation:pulseA 1.6s var(--ease) .8s infinite}
.art-syll{display:flex;gap:9px;align-items:center}
.art-syll i{width:32px;height:32px;border-radius:50%;background:radial-gradient(circle at 34% 28%,#FFE9A8,var(--tiger));border:3px solid #7A3E1F;animation:stoneBeat 1.8s var(--ease) infinite}
.art-syll i:nth-child(2){animation-delay:.3s}
.art-syll i:nth-child(3){animation-delay:.6s}
.art-syll i:nth-child(4){animation-delay:.9s}
@keyframes stoneBeat{0%,100%{transform:scale(1)}12%{transform:scale(1.22)}}
.art-math{display:flex;flex-direction:column;align-items:center;gap:6px}
.art-math .row{display:flex;gap:6px;font-size:26px}
.art-math .row span{animation:applePop 2.2s var(--ease) infinite}
.art-math .row span:nth-child(2){animation-delay:.2s}
.art-math .row span:nth-child(3){animation-delay:.4s}
@keyframes applePop{0%,100%{transform:translateY(0)}20%{transform:translateY(-7px) rotate(-8deg)}}
.art-math b{font-family:var(--disp);font-size:20px;color:#06301F;background:#FFF6E3;border-radius:999px;padding:2px 14px;border:2.5px solid #06301F}

/* ---------- reward shelf ---------- */
.shelfBox{max-width:1200px;margin:12px auto 0;padding:0 22px}
.shelfInner{background:var(--panel-bg);border:2px solid rgba(255,197,61,.35);border-radius:var(--rad);padding:18px;backdrop-filter:blur(6px)}
.shelfRow{display:flex;gap:14px;flex-wrap:wrap;justify-content:center;transition:opacity .2s var(--ease),transform .2s var(--ease)}
.sticker{position:relative;width:94px;text-align:center}
.sticker .disc{width:70px;height:70px;margin:0 auto 6px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:33px;background:radial-gradient(circle at 34% 28%,var(--surface3),var(--surface2));border:3px dashed #9E8A66;filter:grayscale(1);opacity:.5;transition:filter var(--t) var(--ease),opacity var(--t) var(--ease),transform var(--t) var(--ease)}
.sticker.on .disc{filter:none;opacity:1;border:3px solid var(--gold);background:radial-gradient(circle at 34% 28%,#FFF3C4,var(--gold));box-shadow:0 0 18px rgba(255,197,61,.5)}
.sticker.fav .disc{border-color:var(--berry);box-shadow:0 0 18px rgba(232,67,147,.5)}
.sticker.fav::before{content:"👑";position:absolute;top:-10px;left:50%;transform:translateX(-50%);font-size:16px;z-index:1}
.sticker.pop .disc{animation:starPop .6s var(--ease)}
.sticker small{display:block;font-size:11px;font-weight:900;line-height:1.25;color:var(--text-dim)}
.sticker.on small{color:var(--gold)}
.sticker .lock{position:absolute;top:42px;left:50%;transform:translateX(-50%);font-size:15px}
.shelfNote{text-align:center;font-size:12.5px;font-weight:800;color:var(--text-dim);margin-top:12px}

/* ---------- about + footer ---------- */
#about{max-width:1200px;margin:26px auto 0;padding:0 22px}
.aboutBox{background:var(--panel-bg);border:2px solid var(--panel-line);border-radius:var(--rad);padding:20px 22px;backdrop-filter:blur(6px)}
.aboutBox h3{font-family:var(--disp);font-size:18px;color:var(--gold);margin-bottom:12px}
.aboutChips{display:flex;flex-wrap:wrap;gap:10px}
.aboutChips div{flex:1 1 220px;background:var(--chip-bg);border-radius:14px;padding:12px 14px;font-size:13.5px;font-weight:700;line-height:1.4;color:var(--text)}
.aboutChips b{display:block;font-size:20px;margin-bottom:4px}
footer{position:relative;z-index:1;text-align:center;padding:24px 16px calc(30px + var(--safeB));color:var(--text-dim);font-size:13px;font-weight:700}


/* ---------- дневная цель (streak.js) ---------- */
.dailyGoal{position:relative;z-index:1;margin:18px auto 6px;width:min(560px,92vw);background:var(--panel-bg);border:2px solid var(--panel-line);border-radius:16px;padding:10px 14px;backdrop-filter:blur(6px)}
.dailyGoal .dgHead{display:flex;justify-content:space-between;align-items:baseline;font-family:var(--disp);font-size:14px;color:var(--text);margin-bottom:6px}
.dailyGoal .dgHead span{font-weight:900;color:var(--gold)}
.dailyGoal .dgBar{height:12px;border-radius:999px;background:var(--track);overflow:hidden}
.dailyGoal .dgBar i{display:block;height:100%;width:100%;transform:scaleX(0);transform-origin:left;background:linear-gradient(90deg,var(--tiger-soft),var(--gold));border-radius:999px;transition:transform .5s var(--ease)}
.dailyGoal.done .dgBar i{background:linear-gradient(90deg,var(--leaf-deep),var(--leaf))}
.dailyGoal.done .dgHead b::after{content:' ✅'}

/* ---------- Карта «Острова навыков» (вместо сетки карточек) ---------- */
.map-wrapper{position:relative;width:100%;max-width:1000px;aspect-ratio:1000/600;margin:0 auto;background:#0B332E;border-radius:30px;overflow:hidden;box-shadow:inset 0 0 50px rgba(0,0,0,.5),0 14px 34px rgba(0,0,0,.35);border:3px solid var(--panel-line)}
.map-bg,.map-trail{position:absolute;inset:0;width:100%;height:100%;display:block}
.map-trail .trailPath{filter:drop-shadow(0 2px 3px rgba(0,0,0,.4));animation:trailMove 1.6s linear infinite}
@keyframes trailMove{to{stroke-dashoffset:-40}}
.map-kesha{position:absolute;left:18%;top:26%;font-size:44px;z-index:3;pointer-events:none;filter:drop-shadow(0 6px 6px rgba(0,0,0,.45));animation:mapFly 18s ease-in-out infinite}
@keyframes mapFly{
  0%,100%{left:18%;top:24%;transform:scaleX(-1) rotate(-6deg)}
  24%{left:42%;top:8%;transform:scaleX(-1) rotate(4deg)}
  48%{left:69%;top:18%;transform:scaleX(1) rotate(-4deg)}
  70%{left:79%;top:56%;transform:scaleX(1) rotate(5deg)}
  86%{left:28%;top:62%;transform:scaleX(-1) rotate(-5deg)}
}
.map-nodes{position:absolute;inset:0;z-index:2}
.zone-cell{position:absolute;left:var(--zx);top:var(--zy);transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center}
.zone-node{position:relative;width:118px;height:118px;border-radius:50%;cursor:pointer;border:5px solid var(--zc,var(--tiger));background:radial-gradient(circle at 34% 30%,var(--surface3) 0%,var(--surface2) 46%,var(--gold) 130%);box-shadow:0 10px 0 rgba(0,0,0,.35),0 0 24px var(--zc),inset 0 -10px 16px rgba(0,0,0,.18);display:flex;align-items:center;justify-content:center;transition:transform .18s var(--ease)}
.zone-node:hover,.zone-node:focus-visible{transform:scale(1.08);animation:zonePulse 1.1s var(--ease) infinite}
.zone-node[aria-expanded="true"]{transform:scale(1.12);box-shadow:0 10px 0 rgba(0,0,0,.35),0 0 34px var(--zc)}
@keyframes zonePulse{0%,100%{box-shadow:0 10px 0 rgba(0,0,0,.35),0 0 18px var(--zc)}50%{box-shadow:0 10px 0 rgba(0,0,0,.35),0 0 44px var(--zc)}}
.zone-node .znEmoji{font-size:46px;line-height:1;filter:drop-shadow(0 3px 2px rgba(0,0,0,.25))}
.zone-cell .znName{margin-top:8px;background:var(--surface);color:var(--ink);font-weight:900;font-size:12.5px;padding:4px 12px;border-radius:999px;border:2px solid var(--ink);white-space:nowrap;box-shadow:0 3px 0 rgba(0,0,0,.3);pointer-events:none}
/* балун с играми острова — над узлом, с хвостиком */
.zone-balloon{position:absolute;bottom:calc(100% + 16px);left:50%;transform:translateX(-50%);width:min(330px,86vw);background:var(--surface);color:var(--ink);border:3px solid var(--ink);border-radius:18px;padding:12px;z-index:30;box-shadow:0 14px 30px rgba(0,0,0,.4);animation:balloonIn .22s var(--pop) both}
.zone-balloon::after{content:"";position:absolute;bottom:-14px;left:50%;transform:translateX(-50%) rotate(45deg);width:18px;height:18px;background:var(--surface);border-right:3px solid var(--ink);border-bottom:3px solid var(--ink)}
.zone-balloon[hidden]{display:none}
@keyframes balloonIn{from{opacity:0;transform:translateX(-50%) translateY(10px) scale(.9)}to{opacity:1;transform:translateX(-50%) translateY(0) scale(1)}}
.zbTitle{font-family:var(--disp);font-size:15px;color:var(--tiger-deep);margin-bottom:8px;text-align:center}
.zbCards{display:flex;flex-direction:column;gap:8px}
.mapGameCard{display:flex;align-items:center;gap:10px;background:var(--surface2);border:2.5px solid var(--ac,var(--tiger));border-radius:14px;padding:8px 10px;cursor:pointer;transition:transform .12s var(--ease)}
.mapGameCard:hover{transform:translateY(-2px)}
.mapGameCard .mgArt{flex:none;width:46px;height:46px;border-radius:12px;background:var(--ac,var(--tiger));display:flex;align-items:center;justify-content:center;font-size:26px}
.mapGameCard .mgBody{flex:1;min-width:0}
.mapGameCard .mgBody b{display:block;font-family:var(--disp);font-size:14px;line-height:1.15}
.mapGameCard .mgStars{font-size:12px;color:var(--star-ink);letter-spacing:1px}
.mapGameCard .mgPlay{flex:none;width:40px;height:40px;border-radius:50%;background:var(--leaf-deep);color:#fff;font-size:15px;cursor:pointer;display:flex;align-items:center;justify-content:center;box-shadow:0 3px 0 rgba(0,0,0,.3)}
.mapGameCard .mgInfo{flex:none;width:30px;height:30px;border-radius:50%;background:var(--sea);color:#fff;font-weight:900;font-size:13px;cursor:pointer;border:2px solid #fff}
/* мобильные: карта превращается в вертикальную тропу */
@media (max-width:700px){
  .map-wrapper{aspect-ratio:auto;min-height:520px}
  .map-bg,.map-trail{opacity:.42}
  .map-nodes{position:relative;inset:auto;display:flex;flex-direction:column;gap:18px;padding:18px 14px;align-items:center}
  .zone-cell{position:static;transform:none;width:100%;max-width:420px;flex-direction:column;gap:8px}
  .zone-node{width:104px;height:104px}
  .zone-balloon{position:static;transform:none;width:100%;animation:zoneBalloonMobile .22s var(--ease) both}
  .zone-balloon::after{display:none}
}
@keyframes zoneBalloonMobile{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){
  .map-kesha{animation:none;left:50%;top:14%}
  .map-trail .trailPath{animation:none}
}

/* ---------- экран острова (карточки игр зоны) ---------- */
.zoneCover{position:relative;z-index:1;width:min(1000px,100%);margin:14px auto 0;border-radius:26px;padding:22px 26px;background:linear-gradient(135deg,var(--zc,#E84393) 0%,#0A2C24 90%);box-shadow:0 14px 30px rgba(0,0,0,.35);color:#fff}
.zoneCover h2{font-family:var(--disp);font-size:26px}
.zoneCover .zoneCoverSub{font-size:13px;font-weight:800;opacity:.85;margin-top:4px}
#screen-zone .grid{margin-top:16px;padding-bottom:60px}

/* ---------- заметка от специалиста на главной ---------- */
.specNote{position:relative;z-index:1;display:flex;gap:14px;align-items:flex-start;width:min(760px,92vw);margin:16px auto 0;background:var(--panel-bg);border:2px solid var(--panel-line);border-left:6px solid var(--gold);border-radius:18px;padding:14px 16px;backdrop-filter:blur(6px);color:var(--text)}
.specNote .snAva{flex:none;width:58px;height:58px;border-radius:50%;background:radial-gradient(circle at 34% 28%,#FFF3C4,var(--gold));border:3px solid var(--ink);display:flex;align-items:center;justify-content:center;font-size:30px;overflow:hidden}
.specNote .snAva img{width:100%;height:100%;object-fit:cover}
.specNote .snBody{flex:1;min-width:0}
.specNote .snHead{display:flex;gap:8px;align-items:baseline;flex-wrap:wrap}
.specNote .snHead b{font-family:var(--disp);font-size:15.5px}
.specNote .snHead span{font-size:11px;font-weight:800;color:var(--text-dim)}
.specNote .snText{font-size:14px;font-weight:700;line-height:1.4;margin-top:4px}
```

## `css/games.css`

```css
/* css/games.css — механический сплит из styles.css, секции: canvas game shell + dock + 7 игр (odd/rhythm/hard/syll/math) */
/* ---------- canvas game shell ---------- */
.gameScreen{display:flex;flex-direction:column;height:calc(100vh - var(--hdrT));overscroll-behavior:none}
@supports (height:100dvh){.gameScreen{height:calc(100dvh - var(--hdrT))}}
.stage{position:relative;flex:1;min-height:200px;overflow:hidden;touch-action:none}
.stage canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.stage-hint{position:absolute;top:56px;left:50%;transform:translateX(-50%);max-width:min(92%,560px);text-align:center;background:rgba(7,30,24,.78);color:#FFF6E3;border:1.5px solid rgba(255,197,61,.5);font-weight:800;font-size:14px;padding:10px 18px;border-radius:20px;pointer-events:none;animation:hintFade 9s linear forwards;z-index:4}
@keyframes hintFade{0%,80%{opacity:1}100%{opacity:0}}
.hudTop{position:absolute;top:10px;left:12px;right:12px;display:flex;align-items:center;gap:8px;z-index:3;pointer-events:none;flex-wrap:wrap}
.progTrack{flex:1;min-width:110px;height:16px;background:rgba(7,30,24,.55);border:2px solid rgba(255,246,227,.35);border-radius:999px;position:relative}
.progFill{height:100%;width:0%;border-radius:999px;background:linear-gradient(90deg,var(--sky),var(--leaf));transition:width .25s var(--ease)}
.progMark{position:absolute;top:50%;left:0;transform:translate(-50%,-58%);font-size:22px;transition:left .25s var(--ease)}
.progEnd{position:absolute;right:-6px;top:50%;transform:translateY(-58%);font-size:22px}
.hudChip{background:rgba(7,30,24,.72);border:1.5px solid rgba(255,246,227,.3);border-radius:999px;padding:6px 12px;font-weight:900;font-size:13.5px;color:#FFF6E3;white-space:nowrap}
.hudChip b{color:var(--gold)}
.gauge{position:absolute;left:12px;bottom:12px;z-index:3;width:min(230px,44%);background:rgba(7,30,24,.74);border:1.5px solid rgba(255,246,227,.28);border-radius:16px;padding:9px 12px;pointer-events:none}
.gauge label{display:flex;justify-content:space-between;font-size:11px;font-weight:900;text-transform:uppercase;letter-spacing:.6px;color:#BFE3CC;margin-bottom:6px}
.gauge label em{font-style:normal;color:var(--gold)}
.gbar{height:12px;border-radius:999px;background:rgba(255,246,227,.14);overflow:hidden;position:relative}
.gfill{height:100%;width:100%;transform-origin:left;transform:scaleX(0);border-radius:999px;background:linear-gradient(90deg,var(--leaf),var(--gold) 60%,var(--coral))}
.gzones{position:absolute;inset:0}
.gzones i{position:absolute;top:0;bottom:0;background:rgba(126,211,33,.4);border-left:2px solid var(--leaf);border-right:2px solid var(--leaf)}
.gneedle{position:absolute;inset:0;transform-origin:left;transform:scaleX(0);background:linear-gradient(90deg,rgba(255,246,227,.95),rgba(255,246,227,.6));border-radius:999px;will-change:transform}
.gateMark{position:absolute;top:-4px;bottom:-4px;width:3px;background:var(--gold);border-radius:2px}
#shipSmooth{position:absolute;right:12px;bottom:12px;z-index:3;background:linear-gradient(135deg,var(--berry),#B0256F);color:#fff;font-weight:900;font-size:14px;padding:9px 16px;border-radius:999px;box-shadow:0 0 18px rgba(232,67,147,.6);opacity:0;transform:scale(.8);transition:opacity var(--t) var(--ease),transform var(--t) var(--ease);pointer-events:none}
#shipSmooth.show{opacity:1;transform:scale(1)}
.pacer{position:absolute;right:12px;top:58px;z-index:3;width:104px;text-align:center;pointer-events:none}
.pacer .ring{width:72px;height:72px;margin:0 auto;border-radius:50%;border:3px solid rgba(255,246,227,.4);display:flex;align-items:center;justify-content:center;background:rgba(7,30,24,.6)}
.pacer .core{width:34px;height:34px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#BFF3FF,var(--sky));transition:transform .12s linear,background var(--t) var(--ease)}
.pacer.in .core{background:radial-gradient(circle at 35% 30%,#D9FFC0,var(--leaf-deep))}
.pacer.rest .core{background:radial-gradient(circle at 35% 30%,#FFE9A8,var(--gold))}
.pacer span{display:block;margin-top:6px;font-size:11.5px;font-weight:900;background:rgba(7,30,24,.74);color:#FFF6E3;border-radius:999px;padding:4px 6px}
.restBanner{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:5;background:rgba(7,30,24,.92);border:2px solid var(--leaf);color:#FFF6E3;border-radius:20px;padding:16px 26px;text-align:center;font-weight:900;pointer-events:none;animation:screenIn .3s var(--ease) both}
.restBanner b{display:block;font-size:26px;color:var(--leaf);font-family:var(--disp)}

/* ---------- dock ---------- */
.dock{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:10px clamp(8px,2.2vw,20px);padding-bottom:max(10px,env(safe-area-inset-bottom));background:var(--hdr-bg);border-top:2px solid var(--tiger);backdrop-filter:blur(10px)}
.micGroup{flex:1 1 300px;display:flex;align-items:center;gap:9px;min-width:0;flex-wrap:wrap}
.micToggle{flex:none;display:flex;align-items:center;justify-content:center;gap:6px;font-weight:900;font-size:13px;background:var(--chip-bg);border:2px solid var(--chip-line);padding:11px 13px;border-radius:14px;transition:background var(--t) var(--ease),transform var(--t) var(--ease);white-space:nowrap;min-height:44px;color:var(--text)}
.micToggle:active{transform:scale(.97)}
.micToggle.on{background:linear-gradient(135deg,var(--leaf-deep),#3B8A10);border-color:var(--leaf);color:#fff}
.micToggle.req{background:linear-gradient(135deg,var(--gold),#F5A623);border-color:var(--gold);color:#071E18;animation:micPulse 1s linear infinite alternate}
@keyframes micPulse{to{filter:brightness(1.2)}}
.micToggle.err{background:rgba(255,77,94,.22);border-color:var(--coral);color:var(--coral)}
.micShort{display:none}
.voiceWarn{display:none;position:relative;font-size:18px;flex:none;width:36px;height:36px;align-items:center;justify-content:center;background:rgba(255,77,94,.18);border:2px solid var(--coral);border-radius:10px}
.voiceWarn.show{display:inline-flex;animation:screenIn .25s var(--ease) both}
.voiceWarn::after{content:"";position:absolute;left:3px;right:3px;top:50%;height:3px;background:var(--coral);border-radius:2px;transform:rotate(-32deg)}
.micMeter{flex:1;min-width:32px;height:12px;border-radius:999px;background:var(--chip-bg);overflow:hidden}
.micMeterFill{height:100%;width:100%;transform-origin:left;transform:scaleX(0);background:linear-gradient(90deg,var(--info),var(--leaf));border-radius:999px}
.sensWrap{flex:none;display:flex;flex-direction:column;align-items:center}
.sensWrap small{font-size:9.5px;font-weight:900;text-transform:uppercase;color:var(--text-dim)}
input[type="range"]{-webkit-appearance:none;appearance:none;width:86px;height:26px;background:transparent}
input[type="range"]::-webkit-slider-runnable-track{height:6px;border-radius:999px;background:linear-gradient(90deg,var(--leaf-deep),var(--gold))}
input[type="range"]::-webkit-slider-thumb{-webkit-appearance:none;width:22px;height:22px;margin-top:-8px;border-radius:50%;background:var(--tiger);border:2.5px solid #FFF6E3;box-shadow:0 2px 5px rgba(0,0,0,.4)}
input[type="range"]::-moz-range-track{height:6px;border-radius:999px;background:linear-gradient(90deg,var(--leaf-deep),var(--gold))}
input[type="range"]::-moz-range-thumb{width:18px;height:18px;border-radius:50%;background:var(--tiger);border:2.5px solid #FFF6E3}
.dockTools{display:flex;gap:8px;align-items:center;flex:none;flex-wrap:wrap}
.tool{width:46px;height:46px;border-radius:14px;font-size:18px;background:var(--chip-bg);border:2px solid var(--chip-line);color:var(--text);transition:background var(--t) var(--ease),transform var(--t) var(--ease);display:flex;align-items:center;justify-content:center}
.tool:active{transform:scale(.97)}
.tool.on{background:linear-gradient(135deg,var(--sky),var(--sea));border-color:#7FDBFF;color:#fff}
.selWrap{display:flex;flex-direction:column;gap:1px}
.selWrap small{font-size:9.5px;font-weight:900;text-transform:uppercase;color:var(--text-dim);padding-left:4px}
select.sel{background:var(--chip-bg);color:var(--text);border:2px solid var(--chip-line);border-radius:12px;padding:10px;font-weight:900;font-size:13px;min-height:44px}
select.sel option{background:var(--surface);color:var(--ink)}
.windBtn{flex:1 1 210px;height:60px;border-radius:18px;font-family:var(--disp);font-weight:700;font-size:17px;color:#fff;background:linear-gradient(135deg,var(--sky),var(--sea) 70%,#0A5E96);border:2.5px solid #7FDBFF;box-shadow:0 5px 0 #063A5C;position:relative;overflow:hidden;transition:transform var(--t) var(--ease),filter var(--t) var(--ease);user-select:none;-webkit-user-select:none;touch-action:none}
.windBtn small{display:block;font-family:var(--body);font-size:10.5px;font-weight:800;opacity:.85}
.windBtn::before{content:"";position:absolute;inset:0;background:repeating-linear-gradient(115deg,transparent 0 18px,rgba(255,255,255,.16) 18px 26px);opacity:0;transition:opacity var(--t) var(--ease);animation:windStripes 1s linear infinite paused}
@keyframes windStripes{to{background-position:52px 0}}
.windBtn.blowing{transform:scale(.97);filter:brightness(1.2)}
.windBtn.blowing::before{opacity:1;animation-play-state:running}

/* ---------- centered game columns ---------- */
#screen-odd,#screen-rhythm,#screen-hard,#screen-syll,#screen-math{overflow-y:auto}
.centerCol{width:min(780px,100%);margin:0 auto;padding:18px 16px calc(34px + var(--safeB));display:flex;flex-direction:column;align-items:center;gap:14px}
.roundBar{width:100%;display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.dots{display:flex;gap:6px;flex:1;min-width:80px;flex-wrap:wrap}
.dots i{width:13px;height:13px;border-radius:50%;background:var(--chip-bg);border:2px solid var(--chip-line);transition:background var(--t) var(--ease),transform var(--t) var(--ease)}
.dots i.done{background:var(--leaf);border-color:var(--leaf)}
.dots i.cur{background:var(--gold);border-color:var(--gold);transform:scale(1.25)}
.qTitle{font-family:var(--disp);font-size:clamp(19px,3vw,25px);text-align:center}
.qSub{color:var(--text-dim);font-weight:700;font-size:14px;text-align:center;margin-top:-6px}
.oddTools{display:flex;gap:10px;align-items:center;flex-wrap:wrap;justify-content:center}
.hintBtn{font-weight:900;font-size:14px;color:#071E18;background:linear-gradient(135deg,var(--gold),#F5A623);padding:12px 18px;border-radius:999px;box-shadow:0 4px 0 #B87A0A;min-height:44px;transition:transform var(--t) var(--ease),opacity var(--t) var(--ease)}
.hintBtn:active{transform:scale(.97)}
.hintBtn:disabled{opacity:.45}
.hintText{color:var(--gold);font-weight:800;font-size:14.5px;text-align:center;min-height:20px}
.banner{width:100%;background:var(--surface);color:var(--ink);border-radius:20px;border:3px solid var(--leaf);padding:18px;display:flex;flex-direction:column;gap:10px;box-shadow:0 14px 34px rgba(0,0,0,.32);animation:screenIn .35s var(--ease) both}
.banner .cat{align-self:flex-start;font-size:12px;font-weight:900;text-transform:uppercase;color:#fff;background:var(--leaf-deep);padding:5px 12px;border-radius:999px}
.banner .why{font-weight:900;font-size:16.5px;line-height:1.4}
.sayRow{display:flex;align-items:center;gap:10px;background:var(--surface2);border:2px dashed var(--tiger);border-radius:14px;padding:10px 12px}
.sayRow p{flex:1;font-weight:800;font-size:14px;line-height:1.4;color:var(--ink-soft)}
.sayRow p b{color:var(--tiger-deep)}
.sayBig{flex:none;width:46px;height:46px;border-radius:50%;font-size:19px;background:linear-gradient(135deg,var(--sky),var(--sea));border:2px solid #7FDBFF;box-shadow:0 3px 0 #063A5C;color:#fff;transition:transform var(--t) var(--ease)}
.sayBig:active{transform:scale(.97)}
.sayBig.talking{animation:talkPulse .5s linear infinite alternate}
@keyframes talkPulse{to{transform:scale(1.12)}}
.nextBtn{align-self:center;font-family:var(--disp);font-weight:700;font-size:17px;color:#fff;background:linear-gradient(135deg,var(--leaf),var(--leaf-deep));padding:14px 34px;border-radius:999px;box-shadow:0 5px 0 #2E6B0A;transition:transform var(--t) var(--ease);min-height:48px}
.nextBtn:active{transform:scale(.97)}
.parrotBig{font-size:clamp(50px,8vw,70px);line-height:1;transition:transform var(--t) var(--ease);filter:drop-shadow(0 6px 8px rgba(0,0,0,.3))}
.parrotBig.hit{transform:scale(1.18) rotate(-6deg)}
.parrotBig.speaking{animation:talkPulse .5s linear infinite alternate}
.rPhase{font-family:var(--disp);font-size:clamp(19px,3.2vw,26px);min-height:32px;text-align:center}
.rPhase.listen{color:var(--gold)}
.rPhase.go{color:var(--leaf)}
.rPhase.bad{color:var(--coral)}
.rMsg{min-height:22px;font-weight:800;font-size:15px;color:var(--text-dim);text-align:center}
.keyHint{font-size:12px;font-weight:700;color:var(--text-dim)}

/* ---------- odd one out ---------- */
.oddGrid{display:grid;grid-template-columns:repeat(2,minmax(130px,220px));gap:clamp(10px,2.4vw,20px);justify-content:center;width:100%}
.ocard{position:relative;background:var(--surface);border-radius:20px;border:3.5px solid var(--cc,var(--tiger));padding:16px 10px 12px;display:flex;flex-direction:column;align-items:center;gap:6px;box-shadow:0 8px 0 rgba(0,0,0,.22);transition:transform var(--t) var(--ease),opacity .4s var(--ease),filter .4s var(--ease);cursor:var(--curWing)}
.ocard:active{transform:scale(.97)}
.ocard .em{font-size:clamp(44px,8.6vw,64px);line-height:1.15}
.ocard .wd{font-weight:900;font-size:clamp(14px,2vw,17px);color:var(--ink);text-align:center;min-height:20px}
.ocard .wd.hidden{color:var(--ink-soft);font-style:italic;font-weight:800;font-size:13px}
.ocard .say{position:absolute;top:6px;right:6px;width:40px;height:40px;border-radius:50%;font-size:14px;background:var(--surface2);border:2px solid var(--ink-soft);color:var(--ink)}
.ocard .key{position:absolute;top:8px;left:10px;font-size:11px;font-weight:900;color:var(--ink-soft)}
.ocard.wrong{animation:shake .45s var(--ease);border-color:var(--coral)!important}
@keyframes shake{20%{transform:translateX(-9px) rotate(-2deg)}40%{transform:translateX(8px) rotate(2deg)}60%{transform:translateX(-6px)}80%{transform:translateX(5px)}}
.oddGrid.revealed .ocard{opacity:.4;filter:grayscale(.8);pointer-events:none}
.oddGrid.revealed .ocard.hit{opacity:1;filter:none;border-color:var(--leaf)!important;transform:scale(1.06);box-shadow:0 0 0 5px rgba(126,211,33,.35);animation:hitPop .5s var(--ease)}
@keyframes hitPop{40%{transform:scale(1.14) rotate(2deg)}}

/* ---------- rhythm ---------- */
.rDots{display:flex;gap:9px;min-height:28px;flex-wrap:wrap;justify-content:center}
.rDots i{width:24px;height:24px;border-radius:50%;border:3px solid var(--chip-line);transition:background var(--t) var(--ease),transform var(--t) var(--ease)}
.rDots i.low{border-color:var(--tiger-soft)}
.rDots i.high{border-color:var(--info);width:18px;height:18px;align-self:center;border-radius:6px}
.rDots i.played.low{background:var(--tiger)}
.rDots i.played.high{background:var(--info)}
.rDots i.now{animation:dotNow .5s linear infinite alternate}
@keyframes dotNow{to{transform:scale(1.3)}}
.rPads{display:flex;gap:clamp(18px,5vw,44px);align-items:center;margin-top:4px}
.pad{border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;font-family:var(--disp);font-weight:700;color:#fff;transition:transform var(--t) var(--ease),filter var(--t) var(--ease);user-select:none;-webkit-user-select:none;position:relative;touch-action:none}
.pad small{font-family:var(--body);font-size:11px;font-weight:800;opacity:.85}
.padLow{width:clamp(120px,26vw,162px);height:clamp(120px,26vw,162px);font-size:23px;background:radial-gradient(circle at 34% 28%,var(--tiger-soft),var(--tiger-deep) 70%,#B34702);border:5px solid #7A3E1F;box-shadow:0 9px 0 #5C2E12}
.padHigh{width:clamp(96px,20vw,124px);height:clamp(96px,20vw,124px);font-size:18px;background:radial-gradient(circle at 34% 28%,#8FDBF7,var(--sea) 70%,#0A5E96);border:5px solid #0A4E7C;box-shadow:0 8px 0 #063A5C}
.pad:active,.pad.flash{transform:scale(.92);filter:brightness(1.45)}
.pad.flash::after{content:"";position:absolute;inset:-14px;border-radius:50%;border:4px solid rgba(255,255,255,.75);animation:ringOut .4s var(--ease) forwards}
@keyframes ringOut{to{transform:scale(1.25);opacity:0}}
.rPads.locked .pad{opacity:.55;pointer-events:none;filter:saturate(.6)}

/* ---------- hard / soft ---------- */
.hmWord{width:min(420px,100%);background:var(--surface);color:var(--ink);border-radius:22px;border:3px solid var(--plum);padding:20px;text-align:center;box-shadow:0 12px 30px rgba(0,0,0,.3);font-family:var(--disp);font-size:clamp(25px,5vw,36px);min-height:92px;display:flex;align-items:center;justify-content:center;gap:10px}
.hmWord .mystery{color:var(--plum);letter-spacing:4px}
.hmWord b{color:var(--berry);text-decoration:underline;text-decoration-color:var(--gold);text-decoration-thickness:4px;text-underline-offset:5px}
.hmBtns{display:flex;gap:clamp(14px,4vw,30px);width:100%;justify-content:center;flex-wrap:wrap}
.hmBtn{flex:1 1 200px;max-width:280px;min-height:126px;border-radius:24px;font-family:var(--disp);font-weight:700;font-size:22px;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;transition:transform var(--t) var(--ease),filter var(--t) var(--ease)}
.hmBtn em{font-style:normal;font-size:38px}
.hmBtn small{font-family:var(--body);font-size:12px;font-weight:800;opacity:.85}
.hmBtn:active{transform:scale(.97)}
.hmBtn.hard{background:linear-gradient(160deg,#5FB9E8,var(--sea) 60%,#0A4E7C);border:4px solid #7FDBFF;border-radius:26px 26px 18px 18px;box-shadow:0 8px 0 #063A5C}
.hmBtn.soft{background:linear-gradient(160deg,#A8E05A,var(--leaf-deep) 60%,#2E6B0A);border:4px solid #C4E86B;border-radius:50% 50% 22px 22px/38% 38% 22px 22px;box-shadow:0 8px 0 #24550A}
.hmBtn.right{filter:brightness(1.25);box-shadow:0 0 0 5px rgba(126,211,33,.5),0 8px 0 #063A5C}
.hmBtn.wrongPick{animation:shake .45s var(--ease);filter:saturate(.5) brightness(.85)}
.hmBtns.locked .hmBtn{pointer-events:none}
.hmNotice{display:flex;gap:10px;align-items:center;background:rgba(255,197,61,.16);border:2px solid var(--gold);border-radius:14px;padding:10px 14px;font-weight:800;font-size:13.5px;color:var(--gold);flex-wrap:wrap}
.hmNotice button{font-weight:900;color:#071E18;background:var(--gold);padding:8px 14px;border-radius:999px;min-height:40px}

/* ---------- syllable paths ---------- */
.syllWord{display:flex;align-items:center;gap:12px;font-family:var(--disp);font-size:clamp(19px,3.2vw,26px)}
.syllWord .em{font-size:clamp(38px,7vw,54px)}
.syllTrack{display:flex;gap:clamp(10px,3vw,20px);justify-content:center;flex-wrap:wrap;padding:6px 0}
.stone{position:relative;width:clamp(60px,13vw,88px);height:clamp(60px,13vw,88px);border-radius:50%;display:flex;align-items:center;justify-content:center;font-family:var(--disp);font-weight:700;font-size:clamp(14px,2.4vw,19px);color:var(--ink);background:radial-gradient(circle at 34% 28%,var(--surface3),var(--surface2));border:4px solid #9E8A66;box-shadow:0 7px 0 rgba(0,0,0,.24);transition:background var(--t) var(--ease),border-color var(--t) var(--ease),transform var(--t) var(--ease)}
.stone::before{content:"";position:absolute;inset:-12px;border-radius:50%;border:4px solid transparent;pointer-events:none}
.stone.wave::before{animation:stoneWave .5s var(--ease) forwards}
@keyframes stoneWave{from{border-color:rgba(255,197,61,.9);transform:scale(.7)}to{border-color:rgba(255,197,61,0);transform:scale(1.35)}}
.stone.clap{background:radial-gradient(circle at 34% 28%,#FFF3C4,var(--gold));border-color:#C88A0A;transform:scale(1.12)}
.stone.ok{background:radial-gradient(circle at 34% 28%,#D9FFC0,var(--leaf));border-color:var(--leaf-deep);color:#1E4A06}
.stone.mid{background:radial-gradient(circle at 34% 28%,#FFF3C4,var(--gold));border-color:#C88A0A;color:#6B4E00}
.syllPad{width:clamp(148px,30vw,196px);height:clamp(148px,30vw,196px);border-radius:50%;font-family:var(--disp);font-weight:700;font-size:23px;color:#fff;background:radial-gradient(circle at 34% 28%,var(--tiger-soft),var(--tiger-deep) 70%,#B34702);border:6px solid #7A3E1F;box-shadow:0 10px 0 #5C2E12;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;transition:transform var(--t) var(--ease),filter var(--t) var(--ease);user-select:none;-webkit-user-select:none;touch-action:none;position:relative}
.syllPad small{font-family:var(--body);font-size:12px;font-weight:800;opacity:.85}
.syllPad:active,.syllPad.flash{transform:scale(.93);filter:brightness(1.4)}
.syllPad.beat{filter:brightness(1.3)}
.syllPad.beat::after{content:"";position:absolute;inset:-16px;border-radius:50%;border:5px solid rgba(255,197,61,.8);animation:ringOut .4s var(--ease) forwards}
.syllPad.locked{opacity:.55;pointer-events:none;filter:saturate(.6)}
.syllMic{display:flex;align-items:center;gap:8px;font-size:12.5px;font-weight:800;color:var(--text-dim);flex-wrap:wrap;justify-content:center}
.syllMic .micMeter{width:90px;flex:none}

/* ---------- math ---------- */
.mathHead{display:flex;align-items:center;gap:12px;background:var(--surface);color:var(--ink);border:3px solid var(--math);border-radius:20px;padding:12px 18px;box-shadow:0 10px 26px rgba(0,0,0,.28);max-width:100%}
.mathHead .ic{font-size:34px;line-height:1}
.mathHead .tx{font-family:var(--disp);font-size:clamp(17px,3vw,23px)}
.mathStage{width:100%;display:flex;flex-direction:column;align-items:center;gap:14px;background:var(--panel-bg);border:2px solid var(--panel-line);border-radius:22px;padding:18px 14px;min-height:150px;justify-content:center}
.mathItems{display:flex;gap:clamp(6px,2vw,16px);flex-wrap:wrap;justify-content:center}
.mathItems span{font-size:clamp(38px,8vw,56px);line-height:1;animation:applePop .5s var(--ease) both;filter:drop-shadow(0 4px 4px rgba(0,0,0,.25))}
.mathClouds{display:flex;gap:clamp(10px,3vw,26px);flex-wrap:wrap;justify-content:center;width:100%}
.mathCloud{flex:1 1 180px;max-width:300px;background:var(--surface);border:3px dashed var(--sea);border-radius:26px;padding:14px;display:flex;gap:6px;flex-wrap:wrap;justify-content:center;align-items:center;min-height:110px}
.mathCloud span{font-size:clamp(28px,5.4vw,40px);line-height:1}
.mathCloud b{width:100%;text-align:center;font-family:var(--disp);font-size:13px;color:var(--ink-soft)}
.mathRow{display:flex;gap:clamp(6px,2vw,14px);flex-wrap:wrap;justify-content:center;align-items:center}
.mathRow span{font-size:clamp(32px,6.6vw,48px);line-height:1}
.mathRow .miss{width:clamp(52px,10vw,72px);height:clamp(52px,10vw,72px);border-radius:16px;border:4px dashed var(--gold);display:flex;align-items:center;justify-content:center;font-family:var(--disp);font-size:30px;color:var(--gold);background:var(--chip-bg)}
.mathSample{display:flex;align-items:center;gap:12px;background:var(--surface);border:3px solid var(--math);border-radius:20px;padding:10px 18px}
.mathSample small{font-family:var(--disp);font-size:13px;color:var(--ink-soft)}
.mathOptions{display:flex;gap:clamp(8px,2.4vw,16px);flex-wrap:wrap;justify-content:center;width:100%}
.mathOpt{min-width:88px;min-height:88px;padding:10px 16px;border-radius:22px;background:var(--surface);color:var(--ink);border:4px solid var(--math);font-family:var(--disp);font-weight:700;font-size:34px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;box-shadow:0 7px 0 rgba(0,0,0,.24);transition:transform var(--t) var(--ease),background var(--t) var(--ease),border-color var(--t) var(--ease);position:relative}
.mathOpt small{font-family:var(--body);font-size:12px;font-weight:900;color:var(--ink-soft)}
.mathOpt .em{font-size:38px;line-height:1}
.mathOpt:active{transform:scale(.95)}
.mathOpt.right{border-color:var(--leaf-deep);background:#E9F7DA;color:#1E4A06}
.mathOpt.right::after{content:"✓";position:absolute;top:-12px;right:-10px;width:32px;height:32px;border-radius:50%;background:var(--leaf-deep);color:#fff;font-size:18px;display:flex;align-items:center;justify-content:center;border:3px solid var(--surface)}
.mathOpt.wrong{animation:shake .45s var(--ease);border-color:var(--coral)}
.mathOptions.locked .mathOpt{pointer-events:none}
.mathFeed{min-height:24px;font-weight:900;font-size:15px;color:var(--gold);text-align:center}


/* ---------- Scales: balance frame + emoji weights ---------- */
.scales-container{width:100%;max-width:640px;display:flex;flex-direction:column;align-items:center;gap:26px;margin-top:14px}
.scales-frame{position:relative;width:min(420px,90%);height:296px}
.scales-post{position:absolute;left:50%;top:28px;bottom:40px;width:13px;transform:translateX(-50%);background:#8A4B2A;border:3px solid #33200F;border-radius:7px}
.scales-knob{position:absolute;left:50%;top:10px;width:26px;height:26px;transform:translateX(-50%);background:#8A4B2A;border:3px solid #33200F;border-radius:50%;z-index:2}
.scales-base{position:absolute;left:50%;bottom:10px;width:170px;height:20px;transform:translateX(-50%);background:#8A4B2A;border:3px solid #33200F;border-radius:10px 10px 14px 14px}
.scales-base::before{content:"";position:absolute;left:50%;bottom:-10px;width:236px;height:12px;transform:translateX(-50%);background:#8A4B2A;border:3px solid #33200F;border-radius:8px}
.scales-beam{position:absolute;left:50%;top:36px;width:78%;height:11px;transform:translateX(-50%) rotate(0deg);transform-origin:center;transition:transform .45s cubic-bezier(.34,1.56,.64,1);background:#8A4B2A;border:3px solid #33200F;border-radius:8px;z-index:3}
.scales-hanger{position:absolute;top:5px;width:150px;display:flex;flex-direction:column;align-items:center;z-index:2}
.scales-hanger.left{left:-62px}
.scales-hanger.right{right:-62px}
.scales-strings{width:104px;height:42px;display:block}
.scales-bowl{position:relative;width:150px;min-height:52px;background:var(--surface);border:4px solid #33200F;border-top-width:2px;border-radius:10px 10px 90px 90px / 10px 10px 70px 70px;display:flex;flex-wrap:wrap;align-content:flex-end;justify-content:center;gap:4px;padding:2px 8px 10px}
.scales-bowl .pan-label{position:absolute;top:-22px;left:50%;transform:translateX(-50%);font-size:12px;font-weight:900;color:var(--ink-soft);white-space:nowrap}
.scales-bowl .pan-label b{font-family:var(--disp);font-size:16px;color:var(--tiger)}
.scales-pool{display:flex;gap:14px;flex-wrap:wrap;justify-content:center;padding:16px;background:var(--panel-bg);border:2px dashed var(--gold);border-radius:20px;min-height:120px;max-width:100%}
.scale-weight{position:relative;width:58px;height:58px;background:var(--surface);border:3px solid #33200F;border-radius:14px;display:flex;align-items:center;justify-content:center;cursor:grab;touch-action:none;box-shadow:0 4px 0 #33200F;padding:2px}
.scale-weight .wEmoji{font-size:14px;letter-spacing:1px;line-height:1.15;text-align:center;max-width:100%;word-break:break-all}
.scale-weight .wVal{position:absolute;right:-8px;top:-8px;width:22px;height:22px;border-radius:50%;background:var(--gold);border:2px solid #33200F;font-family:var(--disp);font-size:12px;font-weight:900;color:#071E18;display:flex;align-items:center;justify-content:center}
.scale-weight.dragging{opacity:.9;box-shadow:0 12px 24px rgba(0,0,0,.35);cursor:grabbing}
.scales-bowl .scale-weight{width:36px;height:36px;border-radius:9px;box-shadow:none;cursor:default}
.scales-bowl .scale-weight .wEmoji{font-size:10px}
.scales-bowl .scale-weight .wVal{display:none}
/* ---------- Maze: fairy maze (pointer along the path) ---------- */
#mazeCanvas{touch-action:none;cursor:crosshair}
/* ---------- Logic: logical chains ---------- */
.logic-sequence{display:flex;gap:15px;margin:30px 0;flex-wrap:wrap;justify-content:center}
.logic-item{width:70px;height:70px;background:var(--surface);border:3px solid var(--line);border-radius:16px;display:flex;align-items:center;justify-content:center;font-size:36px;box-shadow:0 4px 0 rgba(0,0,0,.2)}
.logic-miss{border:3px dashed var(--gold);color:var(--gold);font-family:var(--disp);font-size:30px;background:var(--panel-bg)}
.logic-options{display:flex;gap:20px;flex-wrap:wrap;justify-content:center}
.logic-opt{width:80px;height:80px;border-radius:20px;background:var(--surface2);border:3px solid var(--tiger);font-size:42px;display:flex;align-items:center;justify-content:center;cursor:pointer;transition:transform .1s}
.logic-opt.right{border-color:var(--leaf-deep);background:#E9F7DA}
.logic-opt.wrong{border-color:var(--coral);animation:shake .4s}

/* ---------- Paint: creative workshop ---------- */
.paint-toolbar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;justify-content:center;padding:10px 12px;background:var(--panel-bg);border-bottom:2px solid var(--panel-line)}
.paintGroup{display:flex;gap:7px;align-items:center;flex-wrap:wrap;background:rgba(255,255,255,.08);border:1.5px solid var(--panel-line);border-radius:16px;padding:7px 9px}
.colorDot{width:32px;height:32px;border-radius:50%;border:3px solid rgba(255,255,255,.5);cursor:pointer;transition:transform .12s var(--ease),border-color .12s}
.colorDot.on{border-color:var(--gold);transform:scale(1.15);box-shadow:0 0 0 3px rgba(255,197,61,.35)}
.sizeBtn{width:34px;height:34px;border-radius:10px;border:2px solid var(--panel-line);background:rgba(255,255,255,.1);display:flex;align-items:center;justify-content:center;cursor:pointer}
.sizeBtn i{display:block;border-radius:50%;background:var(--text)}
.sizeBtn.on{border-color:var(--gold);background:rgba(255,197,61,.25)}
.paintToolBtn{min-height:44px;min-width:44px}
.paintToolBtn.on{background:var(--gold);color:#071E18}
#paintCanvas{touch-action:none;cursor:crosshair;background:#FFFFFF;border-radius:0}
#paintStage{padding:0}

/* ---------- WordBuilder: собери слово ---------- */
.wb-container{width:100%;max-width:640px;display:flex;flex-direction:column;align-items:center;gap:22px;margin-top:14px}
.wb-images{display:flex;gap:14px;flex-wrap:wrap;justify-content:center}
.wb-imgCard{position:relative;width:100px;background:var(--surface);border:3px solid var(--line);border-radius:16px;padding:10px 8px 8px;text-align:center;box-shadow:0 6px 14px rgba(0,0,0,.22)}
.wb-imgCard .wbe{font-size:42px;line-height:1.15}
.wb-imgCard .wbSay{position:absolute;top:6px;right:6px;width:28px;height:28px;border-radius:50%;background:var(--sea);color:#fff;font-size:13px;cursor:pointer;display:flex;align-items:center;justify-content:center;border:2px solid #fff}
.wb-imgCard .wbPlate{margin-top:8px;height:36px;border-radius:10px;border:3px dashed var(--line);display:flex;align-items:center;justify-content:center;font-family:var(--disp);font-size:20px;color:var(--ink-soft);background:var(--surface2)}
.wb-imgCard.solved .wbPlate{border-style:solid;border-color:var(--leaf-deep);color:#071E18;background:radial-gradient(circle at 34% 28%,#FFF3C4,var(--gold))}
.wb-imgCard.solved .wbPlate span{animation:popIn .35s var(--pop) both}
.wb-slots{display:flex;gap:12px;flex-wrap:wrap;justify-content:center}
.wbSlot{width:64px;height:74px;border-radius:14px;border:3px solid var(--gold);background:var(--panel-bg);display:flex;align-items:center;justify-content:center;font-family:var(--disp);font-size:36px;color:var(--ink);box-shadow:inset 0 4px 10px rgba(0,0,0,.28)}
.wbSlot.cur{border-color:var(--sky);box-shadow:inset 0 4px 10px rgba(0,0,0,.28),0 0 0 4px rgba(41,182,232,.35)}
.wbSlot.filled{background:radial-gradient(circle at 34% 28%,#FFF3C4,var(--gold));border-color:var(--gold)}
.wbSlot.filled span{animation:popIn .35s var(--pop) both}
.wb-pool{display:flex;gap:18px;flex-wrap:wrap;justify-content:center;padding:20px;background:var(--panel-bg);border:2px dashed var(--gold);border-radius:22px;min-height:118px}
.wbBubble{width:68px;height:68px;border-radius:50%;font-family:var(--disp);font-size:31px;font-weight:900;color:#071E18;cursor:pointer;position:relative;display:flex;align-items:center;justify-content:center;border:none;touch-action:manipulation;
  background:radial-gradient(circle at 32% 24%,#FFFFFF 0%,#BFE9FF 24%,#2E9BD6 66%,#0A5E96 100%);
  box-shadow:0 8px 0 #0A4E7C,0 14px 24px rgba(0,0,0,.35),inset 0 -9px 14px rgba(0,0,0,.3),inset 0 7px 12px rgba(255,255,255,.85);
  transition:transform .15s var(--ease)}
.wbBubble:hover{transform:scale(1.14)}
.wbBubble.wrong{animation:wbShake .4s var(--ease)}
.wbBubble.used{opacity:0;transform:scale(.4);pointer-events:none;transition:transform .25s var(--ease),opacity .25s}
@keyframes wbShake{0%,100%{transform:translateX(0)}20%{transform:translateX(-8px) rotate(-5deg)}45%{transform:translateX(8px) rotate(5deg)}70%{transform:translateX(-5px)}}
@keyframes popIn{from{opacity:0;transform:scale(.3)}60%{transform:scale(1.2)}to{opacity:1;transform:scale(1)}}
.wb-answer-overlay{position:fixed;inset:0;z-index:98;background:rgba(7,26,20,.85);display:flex;align-items:center;justify-content:center;padding:16px;backdrop-filter:blur(6px)}
.wb-answer-overlay[hidden]{display:none}
.wb-answer-card{background:var(--surface);border:4px solid var(--gold);border-radius:28px;padding:28px 34px;text-align:center;color:var(--ink);box-shadow:0 26px 60px rgba(0,0,0,.5);animation:wbScaleUp .45s var(--pop) both}
@keyframes wbScaleUp{from{opacity:0;transform:scale(.55)}to{opacity:1;transform:scale(1)}}
.wb-answer-emoji{font-size:96px;line-height:1.1}
.wb-answer-word{font-family:var(--disp);font-size:42px;letter-spacing:5px;color:var(--tiger-deep);margin:8px 0 16px}
@media (prefers-reduced-motion:reduce){
  .wbSlot.filled span,.wb-answer-card,.wbBubble.wrong{animation:none}
  .wbBubble:hover{transform:none}
}

/* ---------- WordBuilder: полёт буквы и наградная сцена ---------- */
.wbFly{position:fixed;z-index:120;width:60px;height:60px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-family:var(--disp);font-size:30px;font-weight:900;color:#071E18;pointer-events:none;
  background:radial-gradient(circle at 32% 24%,#FFFFFF 0%,#BFE9FF 24%,#2E9BD6 66%,#0A5E96 100%);
  box-shadow:0 6px 0 #0A4E7C,0 12px 20px rgba(0,0,0,.35),inset 0 6px 10px rgba(255,255,255,.85)}
.wbSlot.filled span.popIn{animation:wbPopBounce .45s cubic-bezier(.2,1.6,.4,1) both}
@keyframes wbPopBounce{0%{opacity:0;transform:scale(.2)}60%{opacity:1;transform:scale(1.35)}100%{opacity:1;transform:scale(1)}}
.wb-answer-stars{font-size:34px;letter-spacing:8px;color:var(--gold);margin-bottom:6px}
.wb-answer-stars span{display:inline-block;animation:wbStarPop .5s var(--pop) both}
.wb-answer-stars span:nth-child(2){animation-delay:.15s}
.wb-answer-stars span:nth-child(3){animation-delay:.3s}
@keyframes wbStarPop{0%{opacity:0;transform:scale(0) rotate(-30deg)}70%{transform:scale(1.4) rotate(8deg)}100%{opacity:1;transform:scale(1)}}
@media (prefers-reduced-motion:reduce){.wbFly{display:none}.wbSlot.filled span.popIn,.wb-answer-stars span{animation:none}}

/* ---------- Paint v2: превью-слой фигур и тумблер заливки ---------- */
#paintStage{position:relative}
#paintPreviewCanvas{position:absolute;left:0;top:0;pointer-events:none}
#paintFillShape{font-size:22px}
#paintFillShape[aria-pressed="true"]{background:var(--gold);color:#071E18;box-shadow:0 0 0 3px rgba(255,197,61,.4)}

/* ---------- Paint: стикеры-штампы ---------- */
#paintStickers[hidden]{display:none}
#paintStickers .stkDot{width:40px;height:40px;border-radius:12px;background:var(--surface2);border:3px solid var(--line);font-size:22px;display:flex;align-items:center;justify-content:center;cursor:pointer;transition:transform .12s var(--ease),border-color .12s}
#paintStickers .stkDot:hover{transform:scale(1.1)}
#paintStickers .stkDot.on{border-color:var(--gold);background:radial-gradient(circle at 34% 28%,#FFF3C4,var(--gold));box-shadow:0 0 0 3px rgba(255,197,61,.35)}
.stickerPop{position:fixed;z-index:105;pointer-events:none;animation:stickerPop .38s cubic-bezier(.2,1.6,.4,1) both}
@keyframes stickerPop{0%{opacity:0;transform:translate(-50%,-50%) scale(.2) rotate(-20deg)}70%{opacity:1;transform:translate(-50%,-50%) scale(1.25) rotate(6deg)}100%{opacity:1;transform:translate(-50%,-50%) scale(1) rotate(0)}}
@media (prefers-reduced-motion:reduce){.stickerPop{animation:none}}
```

## `css/cabinet.css`

```css
/* css/cabinet.css — механический сплит из styles.css, секции: cabinet shell + session/schedule/kids/journal/progress/goals/achievements/settings/method */
/* ---------- cabinet shell ---------- */
#screen-cabinet{display:block;padding-bottom:calc(40px + var(--safeB))}
.tabs{position:sticky;top:var(--hdrT);z-index:40;background:var(--hdr-bg);backdrop-filter:blur(10px);border-bottom:2px solid rgba(255,197,61,.35)}
.tabsIn{max-width:1200px;margin:0 auto;padding:0 14px;display:flex;gap:6px;height:var(--tabs);align-items:center;overflow-x:auto}
.tabsIn a{flex:none;color:var(--text-dim);text-decoration:none;font-weight:900;font-size:13.5px;padding:9px 14px;border-radius:999px;transition:background var(--t) var(--ease),color var(--t) var(--ease)}
.tabsIn a.active{background:var(--gold);color:#071E18}
.cabSec{max-width:1200px;margin:0 auto;padding:22px 18px 0;scroll-margin-top:calc(var(--hdrT) + var(--tabs) + 14px)}
.cabHead{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:14px}
.cabHead h2{font-family:var(--disp);font-size:clamp(19px,2.4vw,25px)}
.cabHead .sub{font-size:13px;font-weight:800;color:var(--text-dim)}
.panelCream{background:var(--surface);color:var(--ink);border-radius:var(--rad);border:3px solid var(--tiger);padding:18px;box-shadow:0 14px 32px rgba(0,0,0,.28)}
.panelCream.green{border-color:var(--leaf-deep)}
.panelCream.gold{border-color:var(--gold)}
.methodLead{font-size:13.5px;font-weight:700;color:var(--ink-soft);line-height:1.5;margin-bottom:14px}

/* ---------- shared buttons + inputs ---------- */
.btnP{font-family:var(--disp);font-weight:700;font-size:15.5px;color:#fff;background:linear-gradient(135deg,var(--tiger),var(--tiger-deep));padding:13px 24px;border-radius:999px;box-shadow:0 5px 0 #8F3602;transition:transform var(--t) var(--ease),filter var(--t) var(--ease);min-height:46px}
.btnP:active{transform:scale(.97)}
.btnP:disabled{opacity:.45;filter:saturate(.4)}
.btnP.green{background:linear-gradient(135deg,var(--leaf),var(--leaf-deep));box-shadow:0 5px 0 #2E6B0A}
.btnP.sky{background:linear-gradient(135deg,var(--sky),var(--sea));box-shadow:0 5px 0 #063A5C}
.btnP.berry{background:linear-gradient(135deg,#FF6FB0,var(--berry));box-shadow:0 5px 0 #8F1B57}
.btnP.red{background:linear-gradient(135deg,var(--coral),#C4202C);box-shadow:0 5px 0 #7A1016}
.btnP.small{font-size:13.5px;padding:10px 18px}
.btnG{font-family:var(--disp);font-weight:700;font-size:15px;color:var(--ink);background:var(--surface2);border:2.5px solid var(--ink-soft);padding:11px 20px;border-radius:999px;transition:background var(--t) var(--ease),transform var(--t) var(--ease),color var(--t) var(--ease);min-height:46px}
.btnG:active{transform:scale(.97)}
.btnG.small{font-size:13px;padding:9px 15px;min-height:44px}
.btnG.danger{color:var(--coral);border-color:var(--coral)}
.inp{background:var(--surface3);color:var(--ink);border:2.5px solid var(--line);border-radius:14px;padding:11px 14px;font-weight:800;font-size:15px;transition:border-color var(--t) var(--ease);min-width:0;min-height:46px}
.inp:focus{border-color:var(--tiger)}
.inp::placeholder{color:var(--ink-soft);opacity:.7}
select.inp{cursor:var(--curWing)}
.field{margin-bottom:14px}
.field label{display:block;font-size:12px;font-weight:900;text-transform:uppercase;color:var(--ink-soft);margin-bottom:6px}
.field .inp{width:100%}
.field textarea.inp{min-height:74px;resize:vertical;line-height:1.45}
.err{color:var(--coral);font-weight:900;font-size:13px;min-height:18px;margin-bottom:8px}
.dActions{display:flex;gap:10px;flex-wrap:wrap;margin-top:6px}
.switch{display:inline-flex;align-items:center;gap:8px;font-weight:900;font-size:13.5px;min-height:44px}
.switch input{width:22px;height:22px;accent-color:var(--leaf-deep)}
.codeTag{display:inline-block;background:#071E18;color:var(--gold);font-family:ui-monospace,monospace;font-size:12.5px;font-weight:700;padding:2px 8px;border-radius:8px}
.empty{background:var(--panel-bg);border:2px dashed var(--panel-line);border-radius:18px;padding:26px;text-align:center;font-weight:800;color:var(--text-dim)}
.empty b{display:block;font-size:32px;margin-bottom:8px}

/* ---------- session tab ---------- */
.sessGrid{display:flex;gap:16px;flex-wrap:wrap;align-items:center}
.sessTimer{font-family:var(--disp);font-size:38px;color:var(--tiger-deep);line-height:1}
.sessMeta{font-size:13px;font-weight:800;color:var(--ink-soft)}
.sessEntries{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
.entryPill{display:flex;align-items:center;gap:6px;background:var(--surface2);border:2px solid var(--line);border-radius:999px;padding:6px 12px;font-weight:900;font-size:13px}
.entryPill b{color:var(--tiger-deep)}
.sessNote{width:100%;margin-top:12px}
.recentRow{display:flex;gap:12px;flex-wrap:wrap;margin-top:14px}
.recentCard{flex:1 1 220px;background:var(--surface);color:var(--ink);border:2.5px solid var(--line);border-radius:18px;padding:13px 15px;animation:screenIn .35s var(--ease) both}
.recentCard h4{font-family:var(--disp);font-size:15px;margin-bottom:4px}
.recentCard p{font-size:12.5px;font-weight:700;color:var(--ink-soft);line-height:1.4;margin-bottom:8px}

/* ---------- schedule ---------- */
.schedWrap{background:var(--surface);color:var(--ink);border:3px solid var(--sea);border-radius:20px;padding:14px;overflow-x:auto}
.schedGrid{display:grid;grid-template-columns:64px repeat(7,minmax(96px,1fr));gap:3px;min-width:760px}
.schedGrid .hh{font-family:var(--disp);font-size:12.5px;text-align:center;padding:6px 2px;border-radius:10px;background:var(--surface2)}
.schedGrid .hh.today{background:var(--gold);color:#071E18}
.schedGrid .tt{font-size:11px;font-weight:900;color:var(--ink-soft);display:flex;align-items:center;justify-content:flex-end;padding-right:6px}
.slot{min-height:34px;border-radius:9px;border:1.5px dashed var(--line);background:transparent;transition:background var(--t) var(--ease);display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:900;color:var(--ink-soft);padding:2px}
.slot.busy{border-style:solid;border-color:var(--kc,var(--sea));background:var(--surface2);color:var(--ink);flex-direction:column;line-height:1.15;overflow:hidden}
.slot.busy.done{opacity:.6}
.schedList{display:none;flex-direction:column;gap:10px}
.schedDay{background:var(--surface2);border:2px solid var(--line);border-radius:16px;padding:12px}
.schedDay h4{font-family:var(--disp);font-size:14.5px;margin-bottom:8px}
.schedItem{display:flex;align-items:center;gap:8px;flex-wrap:wrap;background:var(--surface);border:2px solid var(--kc,var(--line));border-radius:12px;padding:9px 11px;margin-bottom:6px;font-size:13px;font-weight:800}

/* ---------- kids ---------- */
.kidGrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(268px,1fr));gap:14px;transition:opacity .2s var(--ease),transform .2s var(--ease)}
/* ---------- kid card: strict structure (Part 1.2) ---------- */
.kidCard{background:var(--surface);border-radius:20px;border:2px solid var(--line);border-left:6px solid var(--kc,var(--tiger));padding:16px;display:flex;flex-direction:column;gap:12px;box-shadow:0 4px 12px rgba(0,0,0,.1);animation:screenIn .35s var(--ease) both}
.kidCard.current{border-color:var(--gold);box-shadow:0 0 0 4px rgba(255,197,61,.4),0 4px 12px rgba(0,0,0,.1)}
.kidTop{display:flex;align-items:flex-start;gap:12px}
.kidAva{width:56px;height:56px;border-radius:50%;background:var(--surface2);display:flex;align-items:center;justify-content:center;font-size:28px;flex-shrink:0;border:2px solid var(--line)}
.kidInfo{flex:1;min-width:0}
.kidInfo h3{font-family:var(--disp);font-size:18px;margin:0;line-height:1.2}
.kidInfo span{font-size:12px;font-weight:700;color:var(--ink-soft)}
.kidStatus{font-size:11px;font-weight:800;color:var(--leaf-deep);margin-top:4px}
.kidStatsRow{display:flex;gap:8px}
.statBlock{flex:1;background:var(--surface2);border-radius:12px;padding:8px;text-align:center}
.statBlock b{display:block;font-family:var(--disp);font-size:18px;color:var(--tiger-deep)}
.statBlock small{font-size:10px;font-weight:900;text-transform:uppercase;color:var(--ink-soft)}
.kidTags{display:flex;gap:6px;flex-wrap:wrap}
.kidTags .tag{background:var(--berry);color:#fff;font-size:11px;font-weight:900;padding:3px 8px;border-radius:6px}
.kidTags .tag.muted{background:var(--line);color:var(--ink-soft)}
.kidActions{display:flex;gap:8px}
.btnP.full{width:100%;justify-content:center;font-size:14px;padding:10px}
.iconSm{flex:none;width:38px;height:38px;border-radius:10px;background:var(--surface2);border:2px solid var(--line);font-size:16px;cursor:pointer;display:flex;align-items:center;justify-content:center}
.addCard{border:3px dashed var(--chip-line);background:var(--chip-bg);color:var(--text);border-radius:20px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;min-height:220px;font-family:var(--disp);font-weight:700;font-size:16px;transition:background var(--t) var(--ease),transform var(--t) var(--ease)}
.addCard:active{transform:scale(.97)}
.addCard b{font-size:34px}
#kidFab{display:none;position:fixed;right:16px;bottom:calc(20px + var(--safeB));z-index:55;width:60px;height:60px;border-radius:50%;font-size:30px;color:#fff;background:linear-gradient(135deg,var(--tiger),var(--tiger-deep));box-shadow:0 6px 0 #8F3602,0 12px 26px rgba(0,0,0,.4);align-items:center;justify-content:center}

/* ---------- journal ---------- */
.jTools{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:12px}
.jSearch{flex:1 1 200px}
.chipRow{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.fchip{font-size:12.5px;font-weight:900;padding:8px 12px;border-radius:999px;background:var(--chip-bg);border:2px solid var(--chip-line);color:var(--text);min-height:44px;transition:background var(--t) var(--ease),color var(--t) var(--ease)}
.fchip.on{background:var(--gold);color:#071E18;border-color:var(--gold)}
.jList{display:flex;flex-direction:column;gap:10px}
.jRow{background:var(--surface);color:var(--ink);border-radius:18px;border:2.5px solid var(--line);padding:13px 16px;display:flex;align-items:center;gap:12px;flex-wrap:wrap;animation:screenIn .3s var(--ease) both;transition:border-color var(--t) var(--ease);cursor:var(--curWing)}
.jDate{font-family:var(--disp);font-size:14px;color:var(--tiger-deep);min-width:92px}
.jDate small{display:block;font-family:var(--body);font-size:11px;color:var(--ink-soft);font-weight:800}
.jKid{display:flex;align-items:center;gap:7px;font-weight:900;font-size:14px;min-width:110px}
.jGames{display:flex;gap:5px;flex-wrap:wrap}
.jGames span{font-size:12px;font-weight:900;background:var(--surface2);border:2px solid var(--line);border-radius:999px;padding:3px 9px}
.jStars{font-weight:900;color:var(--star-ink);font-size:15px}
.jNote{flex:1 1 160px;font-size:12.5px;font-weight:700;color:var(--ink-soft);line-height:1.35}
.jBtns{display:flex;gap:6px;margin-left:auto}
.iconSm{width:44px;height:44px;border-radius:12px;font-size:15px;background:var(--surface2);border:2px solid var(--line);color:var(--ink);display:flex;align-items:center;justify-content:center;transition:background var(--t) var(--ease),color var(--t) var(--ease)}
.iconSm.del{color:var(--coral)}

/* ---------- progress ---------- */
.chartBox{background:var(--surface);border-radius:var(--rad);border:3px solid var(--sea);padding:16px;box-shadow:0 14px 32px rgba(0,0,0,.28);color:var(--ink)}
.chartBox svg{width:100%;height:auto;display:block}
.legend{display:flex;gap:12px;flex-wrap:wrap;margin-top:10px;justify-content:center}
.legend div{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:900;color:var(--ink)}
.legend i{width:16px;height:16px;border-radius:5px;border:2px solid rgba(0,0,0,.2);flex:none}
.statRow{display:flex;gap:10px;flex-wrap:wrap;margin-top:12px}
.statRow div{flex:1 1 104px;background:var(--surface2);border:2px solid var(--line);border-radius:14px;padding:10px 12px;text-align:center}
.statRow b{display:block;font-family:var(--disp);font-size:19px;color:var(--tiger-deep)}
.statRow small{font-size:10.5px;font-weight:900;color:var(--ink-soft);text-transform:uppercase}
.heat{margin-top:14px;overflow-x:auto}
.heat table{border-collapse:collapse;width:100%;min-width:520px}
.heat th,.heat td{padding:5px;text-align:center;font-size:11.5px;font-weight:900;color:var(--ink)}
.heat th:first-child,.heat td:first-child{text-align:left;white-space:nowrap}
.heat td i{display:block;height:26px;border-radius:7px;border:1.5px solid rgba(0,0,0,.12)}

/* ---------- goals ---------- */
.goalCard{background:var(--surface);color:var(--ink);border:2.5px solid var(--line);border-radius:18px;padding:14px 16px;margin-bottom:10px;animation:screenIn .3s var(--ease) both}
.goalCard.done{border-color:var(--leaf-deep);background:var(--surface2)}
.goalTop{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px}
.goalTop h4{font-family:var(--disp);font-size:15.5px;flex:1;min-width:160px}
.goalTop .snd{font-size:11.5px;font-weight:900;color:#fff;background:var(--berry);border-radius:8px;padding:3px 8px}
.goalTop .dl{font-size:11.5px;font-weight:800;color:var(--ink-soft)}
.gbarWrap{height:14px;border-radius:999px;background:var(--surface2);border:2px solid var(--line);overflow:hidden;margin-bottom:8px}
.gbarFill{height:100%;background:linear-gradient(90deg,var(--leaf),var(--leaf-deep));transition:width .35s var(--ease)}
.goalBtns{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.goalBtns b{font-family:var(--disp);font-size:15px;color:var(--tiger-deep);min-width:64px;text-align:center}

/* ---------- achievements ---------- */
.achGrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px}
.achCard{position:relative;background:var(--surface);color:var(--ink);border:2.5px solid var(--line);border-radius:18px;padding:14px;display:flex;gap:12px;align-items:flex-start;text-align:left;transition:transform var(--t) var(--ease),border-color var(--t) var(--ease);animation:screenIn .35s var(--ease) both}
.achCard.on{border-color:var(--gold);box-shadow:0 0 0 3px rgba(255,197,61,.2)}
.achCard.off{opacity:.72}
.achCard > span:not(.em){display:block;flex:1;min-width:0}
.achCard .em{width:46px;height:46px;flex:none;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:24px;background:var(--surface2);border:2.5px solid var(--line)}
.achCard.on .em{background:radial-gradient(circle at 34% 28%,#FFF3C4,var(--gold));border-color:#C88A0A}
.achCard.off .em{filter:grayscale(1)}
.achCard h4{font-family:var(--disp);font-size:14.5px;margin-bottom:4px}
.achCard p{font-size:12px;font-weight:700;color:var(--ink-soft);line-height:1.35}
.achCard .lockTag{position:absolute;top:10px;right:12px;font-size:14px}
.achCard .dateTag{display:block;margin-top:6px;font-size:11px;font-weight:900;color:var(--star-ink)}

/* ---------- settings ---------- */
.setSec{background:var(--surface);color:var(--ink);border:2.5px solid var(--line);border-radius:20px;padding:16px 18px;margin-bottom:14px}
.setSec h3{font-family:var(--disp);font-size:17px;margin-bottom:12px;display:flex;align-items:center;gap:8px}
.setRow{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:9px 0;border-bottom:1.5px dashed var(--line)}
.setRow:last-child{border-bottom:none}
.setRow label{font-size:13.5px;font-weight:800;color:var(--ink-soft);flex:1 1 190px}
.setRow .inp,.setRow select.inp{flex:0 1 230px}
.setRow input[type="range"]{width:170px}
.setRow .val{font-family:var(--disp);font-size:14px;color:var(--tiger-deep);min-width:52px;text-align:right}
.setHint{font-size:12.5px;font-weight:800;color:var(--star-ink);background:var(--surface2);border:2px dashed var(--gold);border-radius:12px;padding:9px 12px;width:100%;margin-top:8px;line-height:1.45}

/* ---------- method ---------- */
.methodGrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px}
.infoSec{border:2.5px solid var(--line);border-radius:18px;padding:14px 16px;background:var(--surface3);scroll-margin-top:calc(var(--hdrT) + var(--tabs) + 20px)}
.infoSec h3{font-family:var(--disp);font-size:16px;margin-bottom:8px;display:flex;align-items:center;gap:8px;flex-wrap:wrap;color:var(--ink)}
.infoSec h3 .tag{font-size:10.5px;font-family:var(--body);font-weight:900;color:#fff;background:var(--sec,var(--leaf-deep));padding:3px 9px;border-radius:999px;text-transform:uppercase}
.infoSec p{font-size:13px;font-weight:700;line-height:1.5;color:var(--ink-soft);margin-bottom:6px}
.infoSec p b{color:var(--ink)}
#printHead{display:none}

```

## `css/overlays.css`

```css
/* css/overlays.css — механический сплит из styles.css, секции: overlays + Kesha bubble/toasts/fx */
/* ---------- overlays ---------- */
.scrim{position:fixed;inset:0;z-index:80;background:var(--scrim);backdrop-filter:blur(5px);display:flex;align-items:center;justify-content:center;padding:calc(14px + var(--safeT)) 14px calc(14px + var(--safeB));animation:fadeIn .25s var(--ease) both}
@keyframes fadeIn{from{opacity:0}}
.panel{background:var(--surface);color:var(--ink);border-radius:26px;border:3px solid var(--tiger);width:min(560px,100%);max-height:100%;overflow-y:auto;padding:24px;position:relative;box-shadow:0 30px 70px rgba(0,0,0,.55);animation:panelIn .4s var(--ease) both}
@keyframes panelIn{from{opacity:0;transform:translateY(24px) scale(.95)}}
.lead{font-size:13px;font-weight:800;color:var(--ink-soft);margin-bottom:14px;line-height:1.45}
.xBtn{position:absolute;top:16px;right:16px;width:44px;height:44px;border-radius:50%;font-size:16px;font-weight:900;background:var(--surface2);border:2.5px solid var(--ink);color:var(--ink);transition:transform var(--t) var(--ease),background var(--t) var(--ease),color var(--t) var(--ease);z-index:2}
.resBtns{display:flex;gap:10px;justify-content:center;flex-wrap:wrap}

#tutorial{z-index:88}
.tutPanel{border-color:var(--gold);text-align:center;width:min(520px,100%)}
.tutMascot{width:min(210px,52vw);margin:0 auto 4px;animation:parrotHop 1.6s var(--ease) infinite}
.tutMascot svg{width:100%;display:block;filter:drop-shadow(0 12px 18px rgba(0,0,0,.3))}
.tutWing{transform-box:fill-box;transform-origin:top right;animation:wingFlap 1.6s var(--ease) infinite}
#tutTitle{font-family:var(--disp);font-size:22px;color:var(--tiger-deep);margin-bottom:10px}
.tutBubble{position:relative;background:var(--surface2);border:3px solid var(--ink);border-radius:20px;padding:16px 18px;margin-bottom:16px}
.tutBubble::after{content:"";position:absolute;left:50%;top:-13px;margin-left:-10px;width:20px;height:20px;background:var(--surface2);border-left:3px solid var(--ink);border-top:3px solid var(--ink);transform:rotate(45deg)}
.tutBubble p{font-family:var(--disp);font-size:clamp(15px,2.4vw,18px);line-height:1.45;color:var(--ink)}
.tutHint{margin-top:10px}

#result .panel{text-align:center;border-color:var(--gold)}
#resEmoji{font-size:60px;line-height:1.1;animation:resBounce 1s var(--ease) both}
@keyframes resBounce{from{transform:scale(0) rotate(-30deg)}60%{transform:scale(1.2)}}
#resTitle{font-family:var(--disp);font-size:26px;margin:8px 0 4px;color:var(--tiger-deep)}
#resStars{display:flex;justify-content:center;gap:12px;font-size:44px;margin:6px 0 12px}
#resStars span{color:#D8C9A8;transform:scale(.7);transition:transform var(--t) var(--ease),color var(--t) var(--ease);filter:grayscale(1)}
#resStars span.lit{color:var(--gold);transform:scale(1);filter:none;text-shadow:0 0 18px rgba(255,197,61,.8);animation:starPop .45s var(--ease)}
@keyframes starPop{50%{transform:scale(1.4) rotate(12deg)}}
#resLines{display:flex;flex-direction:column;gap:6px;margin-bottom:18px}
#resLines div{font-weight:800;font-size:14.5px;color:var(--ink-soft);background:var(--surface2);border-radius:12px;padding:8px 14px}
#resLines div.log{background:rgba(126,211,33,.18);color:var(--leaf-deep);border:2px solid var(--leaf)}

#pause .panel{text-align:center;border-color:var(--sky);width:min(420px,100%)}
#pause h2{font-family:var(--disp);font-size:26px;color:var(--sea);margin-bottom:6px}
#pause p{font-weight:800;color:var(--ink-soft);font-size:14px;margin-bottom:18px}

#phone .panel,#pin .panel{border-color:var(--info)}
#phone h2,#pin h2{font-family:var(--disp);font-size:22px;color:var(--sea);margin-bottom:4px;padding-right:46px}
.phStatus{display:flex;gap:10px;align-items:flex-start;border-radius:16px;padding:12px 14px;font-weight:800;font-size:13.5px;line-height:1.45;margin-bottom:14px;border:2.5px solid}
.phStatus b{font-size:22px;line-height:1}
.phStatus.ok{background:rgba(126,211,33,.18);border-color:var(--leaf);color:var(--leaf-deep)}
.phStatus.warn{background:rgba(255,197,61,.18);border-color:var(--gold);color:var(--star-ink)}
.phStatus.bad{background:rgba(255,77,94,.16);border-color:var(--coral);color:var(--coral)}
.phStatus.info{background:rgba(55,196,240,.16);border-color:var(--info);color:var(--sea)}
.urlRow{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}
.urlRow .inp{flex:1 1 200px;font-size:13.5px;font-family:ui-monospace,monospace}
.qrWrap{display:flex;gap:16px;align-items:center;flex-wrap:wrap;justify-content:center;background:var(--surface3);border:2.5px dashed var(--sea);border-radius:18px;padding:14px;margin-bottom:14px}
#phQr{width:210px;height:210px;border-radius:12px;background:#FFF6E3;border:3px solid #33200F;image-rendering:pixelated}
.qrSide{flex:1 1 180px;min-width:170px}
.qrSide h4{font-family:var(--disp);font-size:15px;margin-bottom:6px}
.qrSide p{font-size:12.5px;font-weight:700;color:var(--ink-soft);line-height:1.45}
.phBlock{border:2.5px solid var(--line);border-radius:18px;padding:14px 16px;margin-bottom:12px;background:var(--surface3)}
.phBlock h3{font-family:var(--disp);font-size:15.5px;margin-bottom:10px;display:flex;align-items:center;gap:8px}
.steps{list-style:none;display:grid;gap:9px;counter-reset:s}
.steps li{position:relative;padding-left:38px;font-size:13.5px;font-weight:700;line-height:1.45;color:var(--ink-soft);counter-increment:s}
.steps li::before{content:counter(s);position:absolute;left:0;top:-2px;width:26px;height:26px;border-radius:50%;background:linear-gradient(135deg,var(--tiger),var(--tiger-deep));color:#fff;font-weight:900;font-size:13px;display:flex;align-items:center;justify-content:center}
.steps li b{color:var(--ink)}

/* drawer → модальное окно; на узких экранах — bottom-sheet */
#drawer{position:fixed;inset:0;z-index:85;display:flex;align-items:center;justify-content:center;padding:16px}
#drawer .dScrim{position:absolute;inset:0;background:var(--scrim);backdrop-filter:blur(4px);animation:fadeIn .25s var(--ease) both}
.dPanel{position:relative;width:min(540px,100%);max-height:calc(90vh - var(--safeT) - var(--safeB));background:var(--surface);color:var(--ink);border-radius:24px;border:3px solid var(--gold);padding:calc(22px + var(--safeT)) 22px calc(22px + var(--safeB));overflow-y:auto;box-shadow:0 20px 50px rgba(0,0,0,.5);animation:modalIn .3s var(--pop) both}
.dPanel.wide{width:min(760px,100%)}
@keyframes modalIn{from{opacity:0;transform:translateY(20px) scale(.95)}to{opacity:1;transform:translateY(0) scale(1)}}
@keyframes sheetIn{from{transform:translateY(100%)}to{transform:translateY(0)}}
@media (max-width:600px){
  #drawer{align-items:flex-end;padding:0}
  .dPanel{width:100%;max-height:92vh;border-radius:24px 24px 0 0;border-bottom:none;animation:sheetIn .3s var(--ease) both}
}
.dPanel h2{font-family:var(--disp);font-size:21px;color:var(--tiger-deep);margin-bottom:4px;padding-right:44px}
.dPanel .xBtn{top:calc(16px + var(--safeT))}
/* секции формы внутри модалки */
.formSection{background:var(--surface2);border:2px solid var(--line);border-radius:16px;padding:14px;margin-bottom:14px}
.formSection label{display:block;font-size:12px;font-weight:900;color:var(--ink-soft);text-transform:uppercase;margin-bottom:6px}
.modalActions{display:flex;gap:10px;justify-content:flex-end;margin-top:20px}
.pickRow{display:flex;gap:7px;flex-wrap:wrap}
.pick{width:46px;height:46px;border-radius:14px;font-size:22px;background:var(--surface2);border:2.5px solid var(--line);transition:border-color var(--t) var(--ease),background var(--t) var(--ease),transform var(--t) var(--ease)}
.pick:active{transform:scale(.97)}
.pick.on{border-color:var(--tiger);background:var(--gold)}
.pickS{padding:10px 14px;border-radius:999px;font-weight:900;font-size:14px;background:var(--surface2);border:2.5px solid var(--line);color:var(--ink);min-height:44px;transition:background var(--t) var(--ease),color var(--t) var(--ease)}
.pickS.on{border-color:var(--berry);background:var(--berry);color:#fff}
.pickS.add{border-style:dashed;color:var(--ink-soft)}
.detailList{display:flex;flex-direction:column;gap:10px;margin-bottom:14px}
.detailItem{background:var(--surface3);border:2.5px solid var(--line);border-radius:16px;padding:12px 14px}
.detailItem h4{font-family:var(--disp);font-size:15px;display:flex;align-items:center;gap:8px;margin-bottom:6px}
.detailItem h4 span{margin-left:auto;color:var(--star-ink);font-size:15px}
.detailItem ul{list-style:none;display:grid;gap:3px}
.detailItem li{font-size:12.5px;font-weight:700;color:var(--ink-soft)}
.kidPickRow{display:flex;align-items:center;gap:10px;background:var(--surface2);border:2.5px solid var(--line);border-radius:16px;padding:11px 13px;margin-bottom:8px;width:100%;text-align:left;color:var(--ink);font-weight:900;transition:border-color var(--t) var(--ease);min-height:56px}
.kidPickRow.on{border-color:var(--gold);background:var(--gold);color:#071E18}
.kidPickRow .av{font-size:24px}
.kidPickRow small{margin-left:auto;font-size:12px;font-weight:800;opacity:.8}

#onboard .panel,#pin .panel{width:min(440px,100%);text-align:center}
#onboard .panel{border-color:var(--leaf)}
.obDots{display:flex;gap:8px;justify-content:center;margin-bottom:16px}
.obDots i{width:12px;height:12px;border-radius:50%;background:var(--line);transition:background var(--t) var(--ease),transform var(--t) var(--ease)}
.obDots i.on{background:var(--leaf-deep);transform:scale(1.25)}
#obBody h2{font-family:var(--disp);font-size:22px;color:var(--tiger-deep);margin-bottom:8px}
#obBody p{font-size:14px;font-weight:700;color:var(--ink-soft);line-height:1.45;margin-bottom:14px}
#obBody .pickRow{justify-content:center}
#pinInput{font-family:var(--disp);font-size:30px;letter-spacing:12px;text-align:center;width:100%}

/* ---------- Kesha bubble, toasts, fx ---------- */
#keshaSays{position:fixed;right:22px;bottom:22px;z-index:78;width:min(330px,calc(100vw - 32px));background:var(--surface);color:var(--ink);border:3px solid var(--ink);border-radius:22px;padding:14px 16px;display:flex;align-items:center;gap:12px;box-shadow:0 12px 0 rgba(0,0,0,.18),0 20px 40px rgba(0,0,0,.3);opacity:0;transform:translateY(20px);pointer-events:none;transition:opacity .25s var(--ease)}
#keshaSays.show{opacity:1;transform:none;pointer-events:auto;animation:ksIn .4s var(--pop) both}
@keyframes ksIn{from{opacity:0;transform:translateY(20px) scale(.9)}to{opacity:1;transform:none}}
#keshaSays::after{content:"";position:absolute;right:34px;bottom:-13px;width:20px;height:20px;background:var(--surface);border-right:3px solid var(--ink);border-bottom:3px solid var(--ink);transform:rotate(45deg) skew(10deg,10deg)}
#keshaSays .ksHead{width:48px;height:48px;flex:none}
#keshaSays .ksText{font-family:var(--disp);font-size:15px;line-height:1.3;flex:1}
#keshaSays .ksBtn{font-weight:900;font-size:12.5px;color:#071E18;background:var(--gold);padding:8px 12px;border-radius:999px;min-height:40px}
/* базовые стили .toast перенесены в css/toast.css (модуль Toast) */
#fx{position:fixed;inset:0;z-index:100;pointer-events:none}


/* ============================================================
   ПОДАРОК ЗА ЗАНЯТИЕ: праздничный оверлей (блёстки, коробка,
   shake, конфетти через UI.confetti.rain, вылет конфетки).
   Момент запускается действием ребёнка — остальное тихо.
   ============================================================ */
#giftOverlay{position:fixed;inset:0;z-index:98;background:rgba(7,26,20,.85);display:flex;align-items:center;justify-content:center;padding:16px;backdrop-filter:blur(6px)}
#giftOverlay[hidden]{display:none}
.giftCard{position:relative;width:min(460px,94vw);max-height:92vh;overflow-y:auto;background:var(--surface);color:var(--ink);border:4px solid var(--gold);border-radius:28px;padding:26px 22px;text-align:center;box-shadow:0 26px 60px rgba(0,0,0,.5);animation:giftIn .35s var(--pop) both}
@keyframes giftIn{from{opacity:0;transform:translateY(18px) scale(.92)}to{opacity:1;transform:none}}
.giftCard::before{ /* блёстки */
  content:"";position:absolute;inset:0;pointer-events:none;opacity:.8;
  background-image:
    radial-gradient(circle at 14% 22%,rgba(255,197,61,.6) 0 3px,transparent 5px),
    radial-gradient(circle at 84% 16%,rgba(255,122,26,.5) 0 3px,transparent 5px),
    radial-gradient(circle at 72% 84%,rgba(232,67,147,.45) 0 3px,transparent 5px),
    radial-gradient(circle at 22% 78%,rgba(14,125,194,.45) 0 3px,transparent 5px),
    radial-gradient(circle at 50% 8%,rgba(76,168,24,.4) 0 2px,transparent 4px),
    radial-gradient(circle at 92% 52%,rgba(255,197,61,.5) 0 2px,transparent 4px);
}
.giftCard > *{position:relative}
.giftCard h2{font-family:var(--disp);font-size:21px;color:var(--tiger-deep);margin:6px 0 2px}
.giftCard .gLead{font-size:15px;font-weight:900;color:var(--ink-soft);margin-bottom:16px}
.gKesha{font-size:54px;line-height:1;animation:keshaBob 2.2s var(--ease) infinite}
@keyframes keshaBob{0%,100%{transform:translateY(0) rotate(-3deg)}50%{transform:translateY(-7px) rotate(3deg)}}
/* коробка с бантом */
.giftBoxArt{position:relative;width:160px;height:150px;margin:8px auto 12px}
.giftBoxArt .gbBody{position:absolute;bottom:0;left:20px;right:20px;height:88px;background:linear-gradient(180deg,#FF7A1A,#C24E03);border:3px solid #33200F;border-radius:10px;transition:transform .45s var(--ease),opacity .45s}
.giftBoxArt .gbRibbon{position:absolute;left:50%;top:0;bottom:0;width:24px;transform:translateX(-50%);background:#FFC53D;border-left:3px solid #33200F;border-right:3px solid #33200F}
.giftBoxArt .gbLid{position:absolute;top:34px;left:6px;right:6px;height:32px;background:#E84393;border:3px solid #33200F;border-radius:8px;transition:transform .5s var(--pop),opacity .5s}
.giftBoxArt .gbBow{position:absolute;top:16px;left:50%;transform:translateX(-50%);width:56px;height:22px;z-index:2;transition:transform .5s var(--pop),opacity .5s}
.giftBoxArt .gbBow::before,.giftBoxArt .gbBow::after{content:"";position:absolute;top:0;width:24px;height:20px;background:#FFC53D;border:3px solid #33200F;border-radius:50% 50% 45% 45%}
.giftBoxArt .gbBow::before{left:0;transform:rotate(-24deg)}
.giftBoxArt .gbBow::after{right:0;transform:rotate(24deg)}
.giftBoxArt.shaking{animation:giftShake .5s ease-in-out 2}
@keyframes giftShake{0%,100%{transform:rotate(0)}25%{transform:rotate(-7deg) translateY(-5px)}75%{transform:rotate(7deg) translateY(-5px)}}
.giftBoxArt.opened .gbLid{transform:translateY(-64px) rotate(-16deg);opacity:0}
.giftBoxArt.opened .gbBow{transform:translateX(-50%) translateY(-64px);opacity:0}
.giftBoxArt.opened .gbBody{transform:scale(.15);opacity:0}
/* конфетка и финал */
.gCandy{font-size:92px;line-height:1;margin:4px 0 6px;filter:drop-shadow(0 10px 14px rgba(0,0,0,.3));animation:candyPop .7s cubic-bezier(.2,1.6,.4,1) both}
@keyframes candyPop{0%{transform:scale(0) translateY(34px) rotate(-40deg)}60%{transform:scale(1.28) rotate(9deg)}100%{transform:scale(1) rotate(0)}}
.gNote{font-size:14px;font-weight:900;color:var(--ink-soft);background:var(--surface2);border:2px dashed var(--gold);border-radius:14px;padding:10px 12px;margin:0 0 14px;animation:giftIn .4s var(--ease) both}
#giftOverlay .btnP.gold{background:var(--gold);color:#071E18;box-shadow:0 5px 0 #B8860B}
#giftOverlay .btnP,#giftOverlay .gCandy,#giftOverlay .gNote{animation:giftIn .35s var(--ease) both}
@media (prefers-reduced-motion:reduce){
  .gKesha,.giftBoxArt.shaking,.gCandy,.giftCard,.giftCard::before{animation:none!important}
  .giftBoxArt.opened .gbLid{opacity:0}
}
```

## `css/toast.css`

```css
/* css/toast.css — уведомления. База перенесена из styles.css (секция «Kesha bubble, toasts, fx»),
   расширена под модуль Toast (js/ui/toast.css): типы, эмодзи-слот, акценты. */
#toasts{position:fixed;top:calc(var(--hdrT) + 12px);left:50%;transform:translateX(-50%);z-index:95;display:flex;flex-direction:column;gap:8px;align-items:center;pointer-events:none;width:min(92vw,520px)}
.toast{display:flex;align-items:center;gap:10px;background:var(--hdr-bg);border:2px solid var(--gold);border-left:6px solid var(--tc,var(--gold));color:var(--text);font-weight:800;font-size:14px;padding:10px 16px;border-radius:18px;box-shadow:0 10px 26px rgba(0,0,0,.45);animation:toastIn .3s var(--ease) both;text-align:left;pointer-events:auto;cursor:pointer}
.toast.act{pointer-events:auto}
.toast button{font-weight:900;font-size:13px;color:#071E18;background:var(--gold);padding:8px 14px;border-radius:999px;white-space:nowrap;min-height:40px;cursor:pointer}
.toast.out{animation:toastOut .3s var(--ease) forwards}
@keyframes toastIn{from{opacity:0;transform:translateY(-16px) scale(.85)}}
@keyframes toastOut{to{opacity:0;transform:translateY(-12px) scale(.9)}}

/* типы уведомлений */
.t-reward{--tc:#FFC53D}
.t-stars{--tc:#FFC53D}
.t-streak{--tc:#FF7A1A}
.t-info{--tc:#37C4F0}
.t-warn{--tc:#FF4D5E}
.tEmoji{font-size:22px;line-height:1;flex:none}
.tBody{display:flex;flex-direction:column;gap:2px;min-width:0}
.tBody b{font-family:var(--disp);font-size:14.5px}
.tBody span{font-size:13px;font-weight:700;opacity:.85;overflow:hidden;text-overflow:ellipsis}

@media (prefers-reduced-motion:reduce){
  .toast{animation:none}
  .toast.out{animation:none;opacity:0}
}
```

## `css/profile.css`

```css
/* css/profile.css — экран «Профиль ребёнка»: обложка + аватар-эволюция + 3 линзы. */

/* ---------- обложка ---------- */
#screen-profile{padding-bottom:90px}
.profCover{position:relative;z-index:1;margin:14px auto 0;width:min(760px,94vw);border-radius:22px;background:linear-gradient(135deg,var(--pc,#FF7A1A) 0%,#0C3A33 88%);padding:20px 20px 16px;box-shadow:0 14px 30px rgba(0,0,0,.35);color:var(--text)}
.profCover .profPrint{position:absolute;top:14px;right:14px;font-weight:900;font-size:12.5px;color:#071E18;background:var(--gold);padding:8px 12px;border-radius:999px;min-height:40px;cursor:pointer}
.profAvaRow{display:flex;align-items:flex-end;gap:14px}
.profAva{position:relative;display:inline-flex;align-items:center;justify-content:center;width:96px;height:96px;border-radius:50%;background:var(--surface);font-size:54px;border:4px solid rgba(255,255,255,.55);box-shadow:0 8px 18px rgba(0,0,0,.35)}
.profLvBadge{position:absolute;right:-6px;bottom:-6px;width:38px;height:38px;border-radius:50%;background:var(--gold);border:3px solid #071E18;display:flex;align-items:center;justify-content:center;font-size:19px}
.profAvaSide{flex:1;min-width:0}
.profKids{display:flex;gap:8px;flex-wrap:wrap}
.profKid{width:44px;height:44px;border-radius:50%;background:rgba(255,255,255,.14);border:2px solid rgba(255,255,255,.3);font-size:22px;cursor:pointer;display:flex;align-items:center;justify-content:center}
.profKid.on{border-color:var(--gold);background:rgba(255,197,61,.28)}
.profLevelName{margin-top:6px;font-weight:900;font-size:13px;opacity:.9}
.profName{font-family:var(--disp);font-size:26px;margin-top:12px}
.profName small{font-size:14px;font-weight:700;opacity:.85}

/* ---------- линзы ---------- */
.profTabs{position:relative;z-index:1;display:flex;gap:8px;justify-content:center;margin:14px auto 0;width:min(760px,94vw)}
.profTabs [role="tab"]{flex:1;max-width:220px;min-height:46px;border-radius:14px;font-weight:900;font-size:14px;background:var(--panel-bg);border:2px solid var(--panel-line);color:var(--text);cursor:pointer}
.profTabs [role="tab"][aria-selected="true"]{background:var(--gold);border-color:var(--gold);color:#071E18}
.profBody{position:relative;z-index:1;width:min(760px,94vw);margin:14px auto 0;display:flex;flex-direction:column;gap:14px}

/* ---------- карточки и общие ---------- */
.profCard,.profStatus,.profGoal,.profLevelBar,.profGrid,.profFeed,.profDiary,.profStats,.profHeat,.profLock{background:var(--panel-bg);border:2px solid var(--panel-line);border-radius:16px;padding:14px;backdrop-filter:blur(6px);color:var(--text)}
.profH3{font-family:var(--disp);font-size:17px;color:var(--text);margin:6px 4px 0}
.profHint{font-size:12.5px;color:var(--text-dim);margin:-4px 4px 0}
.profEmpty{padding:14px;text-align:center;color:var(--text-dim);font-weight:700}

/* ---------- линза ребёнка ---------- */
.profStatus{display:flex;justify-content:space-around;font-size:15px}
.profGrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}
.profTile{display:flex;flex-direction:column;align-items:center;gap:4px;padding:14px 8px;border-radius:14px;background:var(--ac,#0E7DC2);color:#fff;font-weight:900;cursor:pointer;box-shadow:0 6px 14px rgba(0,0,0,.3);min-height:96px;justify-content:center}
.profTile .ptEmoji{font-size:30px}
.profTile .ptStars{color:var(--gold);letter-spacing:2px;font-size:15px}
.profFeed{display:flex;flex-direction:column;gap:8px}
.profFeedRow{display:flex;gap:10px;align-items:baseline;font-size:14px}
.profFeedRow small{flex:none;color:var(--text-dim);font-size:11.5px}

/* ---------- линза родителя ---------- */
.profCard .profHw{width:100%;margin-bottom:10px}
.profDiary{display:flex;flex-direction:column;gap:10px}
.profDiaryRow{border:1px solid var(--panel-line);border-radius:12px;padding:10px 12px}
.pdrDate{font-weight:900;font-size:13.5px}
.pdrDate small{margin-left:8px;font-weight:700;color:var(--text-dim)}
.pdrGames{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
.pdrGames span{background:rgba(255,255,255,.1);border-radius:999px;padding:4px 10px;font-size:12.5px;font-weight:700}
.pdrNote{margin-top:6px;font-size:13px;color:var(--text-dim)}

/* ---------- линза специалиста ---------- */
.profLock{text-align:center;padding:26px}
.profLockIcon{font-size:44px}
.profPin{width:120px;text-align:center;font-size:22px;letter-spacing:8px;margin:10px auto;display:block}
.profPinErr{color:var(--coral);font-weight:900;font-size:13px;margin-top:8px;min-height:18px}
.profStats{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px}
.statTile{text-align:center;padding:12px 6px}
.statTile b{display:block;font-family:var(--disp);font-size:22px}
.statTile span{font-size:12px;color:var(--text-dim);font-weight:700}
.profHeat{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px}
.heatTile{border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:4px;border:2px solid transparent}
.heatTile b{font-size:13.5px}
.heatTile span{font-family:var(--disp);font-size:20px}
.heatTile.good{background:rgba(78,168,24,.25);border-color:var(--leaf-deep)}
.heatTile.mid{background:rgba(255,197,61,.22);border-color:var(--gold)}
.heatTile.bad{background:rgba(232,51,47,.26);border-color:var(--coral)}
.heatTile.none{background:rgba(255,255,255,.07);border-color:var(--panel-line);color:var(--text-dim)}
.profClips{display:flex;flex-direction:column;gap:8px;background:var(--panel-bg);border:2px solid var(--panel-line);border-radius:16px;padding:12px}
.clipRow{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.clipRow small{flex:none;color:var(--text-dim)}
.clipRow audio{flex:1;min-width:200px;height:36px}

@media (prefers-reduced-motion:reduce){
  .profCover,.profTabs [role="tab"],.profTile{transition:none;animation:none}
}

/* ---------- gallery of drawings (VK wall style) ---------- */
.profGallery{display:grid;grid-template-columns:repeat(auto-fill,minmax(100px,1fr));gap:10px;background:var(--panel-bg);border:2px solid var(--panel-line);border-radius:16px;padding:12px}
.drawingCard{background:var(--surface);border:3px solid var(--line);border-radius:14px;padding:6px;display:flex;flex-direction:column;gap:5px;cursor:pointer;transition:transform .15s var(--ease),border-color .15s}
.drawingCard:hover{transform:translateY(-3px);border-color:var(--gold)}
.drawingCard img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:9px;background:#fff;display:block}
.drawingCard span{font-size:10.5px;font-weight:800;color:var(--ink-soft);line-height:1.25;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
@media print{.profGallery{display:none!important}}

/* ---------- награды в линзах и динамика ---------- */
.rewardGrid{display:flex;gap:12px;flex-wrap:wrap;background:var(--panel-bg);border:2px solid var(--panel-line);border-radius:16px;padding:14px;justify-content:flex-start}
.rewardGrid .sticker{width:92px}
.rwDate{display:block;font-size:10px;font-weight:800;color:var(--text-dim);font-style:normal;margin-top:2px}
.calGrid{display:grid;grid-template-columns:repeat(7,1fr);gap:6px}
.calGrid i{font-style:normal;min-height:40px;border-radius:10px;background:rgba(255,255,255,.08);display:flex;flex-direction:column;align-items:center;justify-content:center;font-weight:900;font-size:13px;color:var(--text)}
.calGrid i.calW{min-height:22px;font-size:10.5px;color:var(--text-dim);background:none}
.calGrid i.calDay b{font-size:10px;color:var(--text)}
.calGrid i.played{background:rgba(76,168,24,.35)}
.calGrid i.goal{background:radial-gradient(circle at 34% 28%,#FFF3C4,var(--gold));color:#071E18}
.calGrid i.goal b{color:#071E18}
.calGrid i.today{outline:3px solid var(--sky);outline-offset:-2px}
.profGallery .profEmpty{grid-column:1/-1}
```

## `css/zones.css`

```css
/* css/zones.css — биомы островов «Островов навыков» и стеклянные карточки.
   Тема включается классом .theme-<зона> на #screen-zone (UI.openZone в hub.js).
   Все фоны — CSS-градиенты и мелкие inline-SVG (никаких тяжёлых картинок). */

#screen-zone{min-height:100vh;padding-bottom:70px;transition:background .5s var(--ease)}
#screen-zone .zoneCover{backdrop-filter:blur(6px);background:linear-gradient(135deg,var(--zc,#E84393) 0%,rgba(10,44,36,.92) 90%);border:3px solid rgba(255,255,255,.35)}
#screen-zone .grid{margin-top:18px}

/* стеклянные карточки: текст не сливается с биомом (обложка остаётся цветной зоны) */
#screen-zone.theme-breath .gcard,
#screen-zone.theme-sounds .gcard,
#screen-zone.theme-rhythm .gcard,
#screen-zone.theme-logic .gcard,
#screen-zone.theme-creativity .gcard{
  background:rgba(255,253,246,.86);
  backdrop-filter:blur(10px) saturate(1.15);
  -webkit-backdrop-filter:blur(10px) saturate(1.15);
  border:2.5px solid rgba(255,255,255,.65);
  box-shadow:0 14px 34px rgba(0,0,0,.28),inset 0 1px 0 rgba(255,255,255,.8);
}
/* обложка всегда в цвете зоны — поверх любого биома */
#screen-zone .zoneCover{
  background:linear-gradient(135deg,var(--zc,#E84393) 0%,rgba(10,44,36,.92) 90%);
  border:3px solid rgba(255,255,255,.4);
}
#screen-zone .gcard .gart{opacity:.94}
#screen-zone .gcard:hover{transform:translateY(-4px) scale(1.01)}

/* ---------- 🌊 ДЫХАНИЕ: море, волны, облака ---------- */
.theme-breath{
  background:
    radial-gradient(circle at 12% 16%,rgba(255,255,255,.85) 0 46px,transparent 60px),
    radial-gradient(circle at 30% 9%,rgba(255,255,255,.7) 0 34px,transparent 48px),
    radial-gradient(circle at 74% 12%,rgba(255,255,255,.8) 0 52px,transparent 66px),
    radial-gradient(circle at 92% 22%,rgba(255,255,255,.65) 0 38px,transparent 52px),
    linear-gradient(180deg,#BFE7FF 0%,#7FCBf2 44%,#2E9BD6 78%,#0E7DC2 100%);
}
.theme-breath::before{ /* волны у горизонта и внизу */
  content:"";position:absolute;inset:0;pointer-events:none;
  background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='240' height='120' viewBox='0 0 240 120'%3E%3Cg fill='none' stroke='%23ffffff' stroke-opacity='.5' stroke-width='5' stroke-linecap='round'%3E%3Cpath d='M0 30q30 -18 60 0t60 0t60 0t60 0'/%3E%3Cpath d='M-30 86q30 -18 60 0t60 0t60 0t60 0'/%3E%3C/g%3E%3C/svg%3E");
  background-size:260px 130px;background-repeat:repeat-x;
  background-position:0 30%,0 92%;opacity:.8;
}
.theme-breath::after{ /* солнце */
  content:"";position:absolute;top:6%;right:7%;width:110px;height:110px;border-radius:50%;pointer-events:none;
  background:radial-gradient(circle,#FFF3B0 0%,#FFE066 55%,rgba(255,224,102,.25) 72%,transparent 78%);
}

/* ---------- 🌿 ЗВУКИ: лесная чаща, изумруд ---------- */
.theme-sounds{
  background:
    radial-gradient(circle at 82% 20%,rgba(255,255,255,.22) 0 60px,transparent 78px),
    radial-gradient(circle at 14% 30%,rgba(255,255,255,.16) 0 46px,transparent 64px),
    linear-gradient(180deg,#8FD08A 0%,#2E8B57 46%,#14603C 82%,#0A2C24 100%);
}
.theme-sounds::before{ /* шелест листьев */
  content:"";position:absolute;inset:0;pointer-events:none;opacity:.55;
  background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180' viewBox='0 0 180 180'%3E%3Cg fill='%23071E18' fill-opacity='.55'%3E%3Cpath d='M30 40q18 -20 40 -8q-16 22 -40 8Z'/%3E%3Cpath d='M120 100q20 -14 38 2q-18 18 -38 -2Z'/%3E%3Cpath d='M60 140q16 -18 36 -6q-14 20 -36 6Z'/%3E%3Cpath d='M150 30q16 -12 28 4q-14 14 -28 -4Z'/%3E%3C/g%3E%3C/svg%3E");
  background-size:220px 220px;
}

/* ---------- 🥁 РИТМ: музыкальная долина, ноты ---------- */
.theme-rhythm{
  background:
    radial-gradient(circle at 50% 108%,rgba(255,122,26,.55) 0 220px,transparent 240px),
    linear-gradient(180deg,#FFE59A 0%,#FFC53D 40%,#FF9A3D 78%,#E85D04 100%);
}
.theme-rhythm::before{ /* разбросанные ноты */
  content:"";position:absolute;inset:0;pointer-events:none;opacity:.5;
  background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='160' viewBox='0 0 200 160'%3E%3Cg fill='%23071E18' fill-opacity='.5' font-family='serif' font-size='34'%3E%3Ctext x='18' y='60'%3E%E2%99%AA%3C/text%3E%3Ctext x='110' y='40'%3E%E2%99%AB%3C/text%3E%3Ctext x='60' y='130'%3E%E2%99%AA%3C/text%3E%3Ctext x='150' y='120'%3E%E2%99%AB%3C/text%3E%3C/g%3E%3C/svg%3E");
  background-size:240px 190px;
}
.theme-rhythm::after{ /* холмы долины */
  content:"";position:absolute;left:0;right:0;bottom:0;height:120px;pointer-events:none;
  background:radial-gradient(circle at 20% 130%,#B35C04 0 120px,transparent 130px),radial-gradient(circle at 62% 140%,#E85D04 0 150px,transparent 160px),radial-gradient(circle at 96% 132%,#B35C04 0 120px,transparent 130px);
  opacity:.85;
}

/* ---------- 🧠 ЛОГИКА: космос, неоновые горы ---------- */
.theme-logic{
  background:
    radial-gradient(circle at 20% 22%,rgba(255,255,255,.9) 0 2px,transparent 3px),
    radial-gradient(circle at 68% 12%,rgba(255,255,255,.8) 0 2px,transparent 3px),
    radial-gradient(circle at 84% 34%,rgba(255,255,255,.7) 0 2px,transparent 3px),
    radial-gradient(circle at 36% 40%,rgba(255,255,255,.7) 0 2px,transparent 3px),
    radial-gradient(circle at 55% 26%,rgba(255,255,255,.6) 0 1.5px,transparent 3px),
    radial-gradient(circle at 8% 52%,rgba(255,255,255,.6) 0 1.5px,transparent 3px),
    radial-gradient(circle at 92% 58%,rgba(255,255,255,.6) 0 1.5px,transparent 3px),
    radial-gradient(circle at 78% 8%,rgba(168,85,247,.5) 0 46px,transparent 58px),
    linear-gradient(180deg,#241457 0%,#3B1F7A 44%,#6B2FA0 82%,#8E44AD 100%);
}
.theme-logic::before{ /* неоновые горы с сеткой-горизонтом */
  content:"";position:absolute;left:0;right:0;bottom:0;height:190px;pointer-events:none;
  background:
    linear-gradient(transparent 0 62%,rgba(0,255,208,.35) 62% 64%,transparent 64%),
    conic-gradient(from 200deg at 30% 100%,#241457 0 70deg,transparent 70deg) bottom/50% 130px no-repeat,
    conic-gradient(from -20deg at 74% 100%,#2E1A6E 0 70deg,transparent 70deg) bottom right/46% 150px no-repeat,
    conic-gradient(from 240deg at 55% 100%,#4A2A8A 0 60deg,transparent 60deg) bottom center/40% 100px no-repeat;
  filter:drop-shadow(0 0 12px rgba(140,80,255,.55));
}
.theme-logic::after{ /* планета */
  content:"";position:absolute;top:9%;left:12%;width:74px;height:74px;border-radius:50%;pointer-events:none;
  background:radial-gradient(circle at 32% 30%,#C9A0F0,#8E44AD 62%,#5B1E8E);
  box-shadow:0 0 26px rgba(168,85,247,.6),inset -8px -6px 0 rgba(0,0,0,.25);
}

/* ---------- 🎨 ТВОРЧЕСТВО: холст с красками, радуга ---------- */
.theme-creativity{
  background:
    radial-gradient(circle at 10% 18%,rgba(232,67,147,.4) 0 54px,transparent 70px),
    radial-gradient(circle at 26% 74%,rgba(76,168,24,.38) 0 60px,transparent 78px),
    radial-gradient(circle at 88% 30%,rgba(14,125,194,.4) 0 56px,transparent 74px),
    radial-gradient(circle at 76% 80%,rgba(255,197,61,.45) 0 62px,transparent 80px),
    radial-gradient(circle at 50% 52%,rgba(142,68,173,.28) 0 46px,transparent 62px),
    linear-gradient(180deg,#FFF8EC 0%,#FFEDF4 50%,#EFE6FF 100%);
}
.theme-creativity::before{ /* радуга */
  content:"";position:absolute;top:-70px;right:-60px;width:300px;height:300px;border-radius:50%;pointer-events:none;
  background:conic-gradient(from 180deg,#FF4D5E 0 40deg,#FF9A3D 40deg 80deg,#FFC53D 80deg 120deg,#4CA818 120deg 160deg,#0E7DC2 160deg 200deg,transparent 200deg);
  -webkit-mask:radial-gradient(circle,transparent 0 92px,#000 94px 118px,#000 118px);
  mask:radial-gradient(circle,transparent 0 92px,#000 94px 118px);
  opacity:.85;
}
.theme-creativity::after{ /* мазки кисти */
  content:"";position:absolute;inset:0;pointer-events:none;opacity:.5;
  background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='160' viewBox='0 0 220 160'%3E%3Cg stroke-width='10' stroke-linecap='round' fill='none'%3E%3Cpath d='M20 30q40 14 80 6' stroke='%23FF4D5E' stroke-opacity='.45'/%3E%3Cpath d='M120 110q40 -18 78 -4' stroke='%230E7DC2' stroke-opacity='.4'/%3E%3Cpath d='M40 130q30 12 60 4' stroke='%234CA818' stroke-opacity='.4'/%3E%3C/g%3E%3C/svg%3E");
  background-size:260px 190px;
}

/* биом не должен вылезать за скруглённые углы карточек в шапке экрана */
#screen-zone{position:relative;overflow:hidden}
#screen-zone::before,#screen-zone::after{z-index:0}
#screen-zone > *{position:relative;z-index:1}

@media (prefers-reduced-motion:reduce){#screen-zone{transition:none}}

/* ============================================================
   ЖИВЫЕ БИОМЫ: слой частиц (.bg-animation-layer, 10–15 штук).
   Только transform/opacity; декорация — aria-hidden; на coarse-
   указателях частиц меньше; reduced-motion гасит всё.
   ============================================================ */
.bg-animation-layer{position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:0}
.pLeaf,.pNote,.pBubble,.pStar{position:absolute;pointer-events:none;will-change:transform,opacity}
.pLeaf{top:-9%;font-size:var(--fs,22px);opacity:.75;animation:leafFall var(--dur,9s) linear infinite;animation-delay:var(--del,0s)}
@keyframes leafFall{
  0%{transform:translate3d(0,-12%,0) rotate(0deg)}
  25%{transform:translate3d(26px,28vh,0) rotate(85deg)}
  50%{transform:translate3d(-18px,52vh,0) rotate(170deg)}
  75%{transform:translate3d(22px,80vh,0) rotate(255deg)}
  100%{transform:translate3d(-12px,115vh,0) rotate(340deg)}
}
.pNote{bottom:-6%;font-size:var(--fs,26px);color:rgba(7,30,24,.6);opacity:0;animation:noteFloat var(--dur,11s) ease-in-out infinite;animation-delay:var(--del,0s)}
@keyframes noteFloat{
  0%{transform:translate3d(0,0,0) rotate(-8deg);opacity:0}
  12%{opacity:.62}
  50%{transform:translate3d(30px,-48vh,0) rotate(10deg)}
  88%{opacity:.5}
  100%{transform:translate3d(-16px,-102vh,0) rotate(-8deg);opacity:0}
}
.pBubble{bottom:-6%;width:var(--fs,18px);height:var(--fs,18px);border-radius:50%;border:2px solid rgba(255,255,255,.85);background:rgba(255,255,255,.25);opacity:0;animation:noteFloat var(--dur,10s) ease-in-out infinite;animation-delay:var(--del,0s)}
.pStar{color:#FFF;opacity:0;font-size:var(--fs,18px);animation:starTwinkle var(--dur,4s) ease-in-out infinite;animation-delay:var(--del,0s)}
@keyframes starTwinkle{
  0%,100%{opacity:.15;transform:scale(.8) rotate(0deg)}
  50%{opacity:.9;transform:scale(1.25) rotate(40deg)}
}
@media (prefers-reduced-motion:reduce){
  .pLeaf,.pNote,.pBubble,.pStar{animation:none;opacity:.22;transform:none}
}


/* ============================================================
   БИОМ ВНУТРИ ИГР: слой #bg перекрашивается под остров
   (body.theme-* ставит Screens.go → syncGameTheme).
   Джунглевые декорации прячутся — они спорят с биомом.
   ============================================================ */
body[class*='theme-'] #sun,
body[class*='theme-'] .blob,
body[class*='theme-'] .leafLayer,
body[class*='theme-'] #birdLayer{display:none}
body.theme-breath #bg{background:linear-gradient(180deg,#BFE7FF 0%,#7FCBF2 44%,#2E9BD6 78%,#0E7DC2 100%)}
body.theme-sounds #bg{background:linear-gradient(180deg,#8FD08A 0%,#2E8B57 46%,#14603C 82%,#0A2C24 100%)}
body.theme-rhythm #bg{background:linear-gradient(180deg,#FFE59A 0%,#FFC53D 40%,#FF9A3D 78%,#E85D04 100%)}
body.theme-logic #bg{background:linear-gradient(180deg,#241457 0%,#3B1F7A 44%,#6B2FA0 82%,#8E44AD 100%)}
body.theme-creativity #bg{background:linear-gradient(180deg,#FFF8EC 0%,#FFEDF4 50%,#EFE6FF 100%)}
/* паттерн биома */
body.theme-breath #bg::before{
  content:"";position:absolute;inset:0;pointer-events:none;opacity:.8;
  background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='240' height='120' viewBox='0 0 240 120'%3E%3Cg fill='none' stroke='%23ffffff' stroke-opacity='.5' stroke-width='5' stroke-linecap='round'%3E%3Cpath d='M0 30q30 -18 60 0t60 0t60 0t60 0'/%3E%3Cpath d='M-30 86q30 -18 60 0t60 0t60 0t60 0'/%3E%3C/g%3E%3C/svg%3E");
  background-size:260px 130px;background-repeat:repeat-x;background-position:0 26%,0 94%;
}
body.theme-sounds #bg::before{
  content:"";position:absolute;inset:0;pointer-events:none;opacity:.5;
  background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180' viewBox='0 0 180 180'%3E%3Cg fill='%23071E18' fill-opacity='.55'%3E%3Cpath d='M30 40q18 -20 40 -8q-16 22 -40 8Z'/%3E%3Cpath d='M120 100q20 -14 38 2q-18 18 -38 -2Z'/%3E%3Cpath d='M60 140q16 -18 36 -6q-14 20 -36 6Z'/%3E%3Cpath d='M150 30q16 -12 28 4q-14 14 -28 -4Z'/%3E%3C/g%3E%3C/svg%3E");
  background-size:220px 220px;
}
body.theme-rhythm #bg::before{
  content:"";position:absolute;inset:0;pointer-events:none;opacity:.45;
  background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='160' viewBox='0 0 200 160'%3E%3Cg fill='%23071E18' fill-opacity='.5' font-family='serif' font-size='34'%3E%3Ctext x='18' y='60'%3E%E2%99%AA%3C/text%3E%3Ctext x='110' y='40'%3E%E2%99%AB%3C/text%3E%3Ctext x='60' y='130'%3E%E2%99%AA%3C/text%3E%3Ctext x='150' y='120'%3E%E2%99%AB%3C/text%3E%3C/g%3E%3C/svg%3E");
  background-size:240px 190px;
}
body.theme-creativity #bg::before{
  content:"";position:absolute;inset:0;pointer-events:none;opacity:.45;
  background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='160' viewBox='0 0 220 160'%3E%3Cg stroke-width='10' stroke-linecap='round' fill='none'%3E%3Cpath d='M20 30q40 14 80 6' stroke='%23FF4D5E' stroke-opacity='.45'/%3E%3Cpath d='M120 110q40 -18 78 -4' stroke='%230E7DC2' stroke-opacity='.4'/%3E%3Cpath d='M40 130q30 12 60 4' stroke='%234CA818' stroke-opacity='.4'/%3E%3C/g%3E%3C/svg%3E");
  background-size:260px 190px;
}
/* ключевой объект биома */
body.theme-breath #bg::after{
  content:"";position:absolute;top:5%;right:6%;width:100px;height:100px;border-radius:50%;pointer-events:none;
  background:radial-gradient(circle,#FFF3B0 0%,#FFE066 55%,rgba(255,224,102,.25) 72%,transparent 78%);
}
body.theme-logic #bg::after{
  content:"";position:absolute;top:8%;left:10%;width:66px;height:66px;border-radius:50%;pointer-events:none;
  background:radial-gradient(circle at 32% 30%,#C9A0F0,#8E44AD 62%,#5B1E8E);
  box-shadow:0 0 22px rgba(168,85,247,.55),inset -7px -5px 0 rgba(0,0,0,.25);
}
body.theme-rhythm #bg::after{
  content:"";position:absolute;left:0;right:0;bottom:0;height:110px;pointer-events:none;
  background:radial-gradient(circle at 18% 135%,#B35C04 0 110px,transparent 120px),radial-gradient(circle at 60% 145%,#E85D04 0 140px,transparent 150px),radial-gradient(circle at 96% 138%,#B35C04 0 110px,transparent 120px);
  opacity:.85;
}
/* мягкая тёмная подложка под контентом игры — читаемость на светлых биомах */
body[class*='theme-'] .centerCol{position:relative}
body[class*='theme-'] .centerCol::before{
  content:"";position:absolute;inset:-22px -16px;z-index:-1;pointer-events:none;border-radius:26px;
  background:radial-gradient(ellipse at 50% 28%,rgba(7,26,20,.4) 0%,rgba(7,26,20,.16) 55%,transparent 78%);
}
/* немного частиц и в играх — тише, чем на острове */
.game-particles{opacity:.6}

/* читаемость заголовков игр на светлых биомах (контраст был 1.21:1) */
body[class*='theme-'] .qTitle{color:#FFF6E3;text-shadow:0 2px 6px rgba(7,26,20,.9),0 0 16px rgba(7,26,20,.7)}
body[class*='theme-'] .qSub,body[class*='theme-'] .hudChip{text-shadow:0 1px 4px rgba(7,26,20,.8)}
body[class*='theme-'] .centerCol::before{
  background:radial-gradient(ellipse at 50% 26%,rgba(7,26,20,.55) 0%,rgba(7,26,20,.28) 55%,transparent 80%);
}
```

## `css/responsive.css`

```css
/* css/responsive.css — механический сплит из styles.css, секции: hover-only + responsive */
/* ---------- hover only where a real pointer exists ---------- */
@media (hover:hover){
  ::-webkit-scrollbar-thumb:hover{background:linear-gradient(180deg,var(--gold),var(--tiger))}
  button.chip:hover{background:var(--chip-line)}
  #btnBack:hover{transform:translateY(-2px)}
  .hnav a:hover{color:var(--text);background:var(--chip-bg)}
  .cta:hover{transform:translateY(-2px)}
  .gcard:hover{transform:translateY(-2px) rotate(-.3deg);box-shadow:0 18px 36px rgba(0,0,0,.36)}
  .gcard:hover::after{left:130%}
  .infoBtn:hover{background:var(--gold);transform:translateY(-2px)}
  .mascotWrap:hover #wingL{transform:rotate(-10deg)}
  .sticker.on:hover .disc{transform:scale(1.08) rotate(-5deg)}
  .micToggle:hover{background:var(--chip-line)}
  .tool:hover{background:var(--tiger);border-color:var(--gold);color:#fff}
  .hintBtn:hover,.nextBtn:hover,.btnP:hover,.sayBig:hover{transform:translateY(-2px);filter:brightness(1.06)}
  .btnG:hover{background:var(--gold);border-color:var(--ink);color:#071E18}
  .btnG.danger:hover{background:var(--coral);color:#fff;border-color:var(--coral)}
  .kidCard:hover{transform:translateY(-2px)}
  .addCard:hover{background:var(--chip-line);border-color:var(--gold)}
  .jRow:hover{border-color:var(--tiger)}
  .iconSm:hover{background:var(--gold);color:#071E18}
  .iconSm.del:hover{background:var(--coral);color:#fff}
  .xBtn:hover{background:var(--coral);color:#fff;transform:rotate(90deg)}
  .tabsIn a:hover{background:var(--chip-bg);color:var(--text)}
  .ocard:hover{transform:translateY(-2px) scale(1.02)}
  .mathOpt:hover{transform:translateY(-2px);background:var(--surface2)}
  .hmBtn:hover{transform:translateY(-2px);filter:brightness(1.08)}
  .slot:hover{background:var(--chip-bg)}
  .pick:hover,.achCard:hover{transform:translateY(-2px)}
  .achCard:hover{border-color:var(--tiger)}
  .fchip:hover{background:var(--chip-line)}
  .kidAch:hover{border-color:var(--gold)}
  .kidPickRow:hover{border-color:var(--tiger)}
}

/* ---------- responsive ---------- */
@media (max-width:1100px){
  .grid{grid-template-columns:repeat(2,1fr)}
  .gbody p{min-height:40px}
}
@media (max-width:900px){
  .hnav{display:none}
  #logoBtn b{display:none}
  .hero{flex-direction:column;text-align:center;padding-top:20px;gap:8px}
  .bubble{right:-14px;top:-18px;max-width:160px;font-size:12.5px}
  .heroBtns,.heroChips{justify-content:center}
  .schedGrid{display:none}
  .schedList{display:flex}
}
@media (max-width:640px){
  .grid{grid-template-columns:1fr}
  .gbody p{min-height:0}
}
@media (max-width:600px){
  :root{--hdr:56px;--tabs:46px}
  #hdr{gap:5px;padding-left:7px;padding-right:7px}
  .chip{padding:8px 9px;font-size:12.5px;gap:5px}
  #childName,#btnCabinet span{display:none}
  #hdrTitle{font-size:13px;max-width:64px}
  #btnBack{padding:9px 10px;font-size:13px}
  #bank{padding:8px}
  #bankVal{min-width:30px}
  .oddGrid{grid-template-columns:repeat(2,minmax(118px,1fr))}
  .micGroup{order:-2;flex-basis:100%;gap:8px}
  .micToggle{flex:1 1 100%;order:-1;min-height:56px;font-size:15px}
  .micLong{display:none}
  .micShort{display:inline}
  .windBtn{order:-1;flex-basis:100%;height:56px}
  .dock{gap:8px}
  .dockTools{flex:1 1 100%;order:1;justify-content:space-between;gap:8px}
  .tool{min-width:44px;min-height:44px}
  .stage-hint{font-size:12px;top:50px;padding:8px 14px}
  .gauge{width:46%;padding:7px 10px}
  .pacer{width:82px;top:50px}
  .pacer .ring{width:56px;height:56px}
  .pacer .core{width:26px;height:26px}
  .cabSec{padding:18px 14px 0}
  .grid,.shelfBox,#about,.sectTitle,.hero{padding-left:14px;padding-right:14px}
  .jNote{flex-basis:100%;order:5}
  .jBtns{margin-left:auto}
  .sticker{width:76px}
  .sticker .disc{width:58px;height:58px;font-size:27px}
  .panel{padding:18px;border-radius:20px}
  #phQr{width:176px;height:176px}
  .kidGrid,.achGrid{grid-template-columns:1fr}
  .hmBtn{min-height:108px;font-size:19px}
  #kidFab{display:flex}
  #keshaSays{right:50%;translate:50% 0;bottom:calc(var(--dockH) + 14px + var(--safeB));width:min(360px,calc(100vw - 24px))}
  #keshaSays::after{right:50%;margin-right:-10px}
  .blob{filter:none;opacity:.16}
  #hdr,.dock,.tabs,.shelfInner,.aboutBox,.scrim,#drawer .dScrim{backdrop-filter:none}
  .featherFx{display:none}
  .tutMascot{width:min(160px,44vw)}
  .setRow .inp,.setRow select.inp{flex:1 1 100%}
}
@media (max-height:520px) and (orientation:landscape){
  .stage-hint{display:none}
  .windBtn{height:46px;font-size:15px}
  .micToggle{min-height:44px}
  .dock{gap:6px;padding-top:6px}
  .tool{width:42px;height:42px;font-size:16px}
  .pacer{display:none}
  .hero{padding-top:10px}
  .mascotWrap{width:128px}
  .tutMascot{width:110px}
}
@media (hover:none){
  body,button,a,[role="button"],select,input,.gcard,.ocard,.pick,.pickS,.sticker,.mathOpt,.slot,.achCard,label,[data-cursor="eye"],.infoSec,.jRow{cursor:auto}
  body.cursor-idle::after{display:none}
  .keyHint,.ocard .key,.tutHint{display:none}
}

```

## `css/a11y.css`

```css
/* css/a11y.css — механический сплит из styles.css, секции: reduced motion */
/* ---------- reduced motion ---------- */
html[data-motion="reduced"] *,html[data-motion="reduced"] *::before,html[data-motion="reduced"] *::after{animation-duration:.01s!important;animation-iteration-count:1!important;transition-duration:.01s!important}
html[data-motion="reduced"] .leafP,html[data-motion="reduced"] #birdLayer,html[data-motion="reduced"] .featherFx{display:none}
@media (prefers-reduced-motion:reduce){
  *,*::before,*::after{animation-duration:.01s!important;animation-iteration-count:1!important;transition-duration:.01s!important;scroll-behavior:auto!important}
  .leafP,#birdLayer,.featherFx{display:none}
}

```

## `css/print.css`

```css
/* css/print.css — механический сплит из styles.css, секции: print: journal only (последняя строка 923 без \\n) */
/* ---------- print: journal only ---------- */
@media print{
  body{background:#fff!important;color:#000!important;cursor:auto}
  #bg,#grain,#birdLayer,#hdr,#toasts,#fx,#keshaSays,.featherFx,.scrim,#drawer,#kidFab{display:none!important}
  main{padding:0!important}
  .screen{display:none!important;animation:none!important}
  #screen-cabinet{display:block!important;padding:0!important}
  .tabs,.cabSec{display:none!important}
  #cab-journal{display:block!important;padding:0!important;max-width:none}
  .jTools,.jBtns,.cabHead .sub,#jCount,.chipRow{display:none!important}
  #printHead{display:block!important;margin-bottom:12px;border-bottom:2px solid #000;padding-bottom:8px}
  #printHead h1{font-size:18px;font-family:var(--disp);color:#000}
  #printHead p{font-size:12px;color:#000}
  .cabHead h2{color:#000}
  .jRow{background:#fff!important;color:#000!important;border:1px solid #666!important;break-inside:avoid;box-shadow:none!important;animation:none!important}
  .jGames span,.jDate,.jDate small,.jStars,.jNote,.jKid{color:#000!important;background:#fff!important;border-color:#999!important}
  .empty{color:#000!important;border-color:#999!important;background:#fff!important}
}

/* ---------- print: профиль ребёнка (режим включается классом body.print-profile) ---------- */
@media print{
  body.print-profile{background:#fff!important;color:#000!important;cursor:auto}
  body.print-profile #bg,body.print-profile #grain,body.print-profile #birdLayer,body.print-profile #hdr,
  body.print-profile #toasts,body.print-profile #fx,body.print-profile #keshaSays,body.print-profile .featherFx,
  body.print-profile .scrim,body.print-profile #drawer,body.print-profile #kidFab{display:none!important}
  body.print-profile main{padding:0!important}
  body.print-profile .screen{display:none!important}
  body.print-profile #screen-profile{display:block!important;padding:0!important;max-width:none}
  body.print-profile .profTabs,body.print-profile .profPrint,body.print-profile .profKids{display:none!important}
  body.print-profile .profCover{background:#fff!important;color:#000!important;box-shadow:none!important;border-bottom:3px solid #000;border-radius:0}
  body.print-profile .profName,body.print-profile .profLevelName{color:#000!important}
  body.print-profile .profAva{background:#fff!important;border-color:#000!important}
  body.print-profile .profBody{color:#000!important}
  body.print-profile .profCard,body.print-profile .profStatus,body.print-profile .profGoal,body.print-profile .profLevelBar,
  body.print-profile .profGrid,body.print-profile .profFeed,body.print-profile .profDiary,body.print-profile .profStats,
  body.print-profile .profHeat,body.print-profile .profClips{background:#fff!important;border:1px solid #666!important;color:#000!important;break-inside:avoid;box-shadow:none!important;backdrop-filter:none!important}
  body.print-profile .profTile,body.print-profile .heatTile,body.print-profile .statTile{background:#fff!important;border:1px solid #666!important;color:#000!important;box-shadow:none!important}
  body.print-profile .pdrGames span{background:#fff!important;border:1px solid #999!important;color:#000!important}
  body.print-profile .profFeedRow small,body.print-profile .pdrDate small,body.print-profile .profHint{color:#000!important}
}
```

## `js/adapters.js`

```javascript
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

```

## `js/utils.js`

```javascript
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

```

## `js/core.js`

```javascript
/* js/core.js — механический сплит из app.js, секции: Core: pure data + rules. Контракт: глобалы в window. */
'use strict';
/* ==================== Core: pure data + rules ==================== */
var Core = {};

Core.GAMES = {
  ship: { id: 'ship', zone: 'breath', name: 'Кораблик и ветер', emoji: '⛵', color: '#0E7DC2', skill: 'речевое дыхание', desc: 'Дуй в микрофон — ветер наполнит парус. Проплывай звёздные ворота, не прерывая выдох.' },
  odd: { id: 'odd', zone: 'sounds', name: 'Четвёртый лишний', emoji: '🧩', color: '#4CA818', skill: 'логика и речь', desc: 'Найди лишнюю картинку и объясни почему. 20 наборов, звуки [Р][Л][С][Ш], озвучка.' },
  balloon: { id: 'balloon', zone: 'breath', name: 'Воздушный шарик', emoji: '🎈', color: '#E84393', skill: 'плавный выдох', desc: 'Надуй шарик плавным выдохом до метки и удержи. Дунешь слишком сильно — лопнет.' },
  rhythm: { id: 'rhythm', zone: 'rhythm', name: 'Повтори ритм', emoji: '🥁', color: '#F5A623', skill: 'слух и ритм', desc: 'Кеша стучит: БУМ и ТИК. Послушай узор и повтори без ошибок — до 8 узоров.' },
  hard: { id: 'hard', zone: 'sounds', name: 'Твёрдый или мягкий?', emoji: '🪨', color: '#7A2E5E', skill: 'фонематика', desc: 'Кеша говорит слог: [ла] или [ля]? Положи на синий камень или зелёную травку.' },
  syll: { id: 'syll', zone: 'rhythm', name: 'Дорожки слогов', emoji: '👏', color: '#E85D04', skill: 'слоговая структура', desc: 'Кеша хлопает: ма-ма, со-ба-ка… Повтори голосом или пробелом точно в такт.' },
  math: { id: 'math', zone: 'logic', name: 'Кеша считает', emoji: '🐛', color: '#0C8A5A', skill: 'математика и логика', desc: 'Сколько яблок? Где больше? Что дальше? Найди такой же. Для 4–5 лет, без чтения.' },
  scales: { id: 'scales', zone: 'logic', name: 'Математические весы', emoji: '⚖️', color: '#1F8A70', skill: 'счёт и композиция числа', desc: 'Перетаскивай предметы на правую чашу, чтобы сумма совпала с весом на левой.' },
  maze: { id: 'maze', zone: 'creativity', name: 'Сказочный лабиринт', emoji: '🌀', color: '#B8860B', skill: 'моторика и самоконтроль', desc: 'Веди Кешу по золотой дорожке от старта к трофею — не выходи за край.' },
  logic: { id: 'logic', zone: 'logic', name: 'Логические цепочки', emoji: '🧠', color: '#8E44AD', skill: 'закономерности', desc: 'Найди закономерность в ряду фигур и выбери, какая фигура будет следующей.' },
  paint: { id: 'paint', zone: 'creativity', name: 'Творческая мастерская', emoji: '🎨', color: '#A83279', skill: 'творчество', desc: 'Нарисуй свой шедевр и сохрани его в профиль — он появится в галерее.' },
  wordbuilder: { id: 'wordbuilder', zone: 'sounds', name: 'Собери слово', emoji: '🔤', color: '#0E7DC2', skill: 'чтение и звуковой анализ', desc: 'Картинки подскажут буквы — собери из них секретное слово!' }
};

/* ---- данные «Собери слово»: первые буквы картинок складываются в слово ----
   name — для озвучки Кешей ( 🔊 на карточке картинки ) */
Core.WORDBUILDER_DATA = [
  { word: 'ОЧКИ', answerEmoji: '👓', letters: [
    { char: 'О', emoji: '🫏', name: 'осел' },
    { char: 'Ч', emoji: '🫖', name: 'чайник' },
    { char: 'К', emoji: '🐔', name: 'курица' },
    { char: 'И', emoji: '🧸', name: 'игрушки' }
  ] },
  { word: 'ЛУНА', answerEmoji: '🌕', letters: [
    { char: 'Л', emoji: '🍋', name: 'лимон' },
    { char: 'У', emoji: '🐌', name: 'улитка' },
    { char: 'Н', emoji: '🔪', name: 'нож' },
    { char: 'А', emoji: '🍊', name: 'апельсин' }
  ] },
  { word: 'СЛОН', answerEmoji: '🐘', letters: [
    { char: 'С', emoji: '☀️', name: 'солнце' },
    { char: 'Л', emoji: '🦊', name: 'лиса' },
    { char: 'О', emoji: '☁️', name: 'облако' },
    { char: 'Н', emoji: '👃', name: 'нос' }
  ] },
  { word: 'КОТ', answerEmoji: '🐱', letters: [
    { char: 'К', emoji: '🧁', name: 'кекс' },
    { char: 'О', emoji: '🥒', name: 'огурец' },
    { char: 'Т', emoji: '🪓', name: 'топор' }
  ] },
  { word: 'МЯЧ', answerEmoji: '⚽', letters: [
    { char: 'М', emoji: '🐻', name: 'медведь' },
    { char: 'Я', emoji: '🍎', name: 'яблоко' },
    { char: 'Ч', emoji: '⌚', name: 'часы' }
  ] },
  { word: 'ДОМ', answerEmoji: '🏠', letters: [
    { char: 'Д', emoji: '🐬', name: 'дельфин' },
    { char: 'О', emoji: '☁️', name: 'облако' },
    { char: 'М', emoji: '⚽', name: 'мяч' }
  ] },
  { word: 'ЛУНА', answerEmoji: '🌙', letters: [
    { char: 'Л', emoji: '🦊', name: 'лиса' },
    { char: 'У', emoji: '🦆', name: 'утка' },
    { char: 'Н', emoji: '🦏', name: 'носорог' },
    { char: 'А', emoji: '🍉', name: 'арбуз' }
  ] },
  { word: 'РАК', answerEmoji: '🦞', letters: [
    { char: 'Р', emoji: '🤖', name: 'робот' },
    { char: 'А', emoji: '🍍', name: 'ананас' },
    { char: 'К', emoji: '🧁', name: 'кекс' }
  ] },
  { word: 'СЛОН', answerEmoji: '🐘', letters: [
    { char: 'С', emoji: '🐶', name: 'собака' },
    { char: 'Л', emoji: '🦁', name: 'лев' },
    { char: 'О', emoji: '👓', name: 'очки' },
    { char: 'Н', emoji: '✂️', name: 'ножницы' }
  ] },
  { word: 'ЗИМА', answerEmoji: '❄️', letters: [
    { char: 'З', emoji: '🦓', name: 'зебра' },
    { char: 'И', emoji: '🦃', name: 'индюк' },
    { char: 'М', emoji: '🐭', name: 'мышка' },
    { char: 'А', emoji: '🍊', name: 'апельсин' }
  ] },
  { word: 'МАМА', answerEmoji: '👩', letters: [
    { char: 'М', emoji: '🐻', name: 'медведь' },
    { char: 'А', emoji: '🍉', name: 'арбуз' },
    { char: 'М', emoji: '🍦', name: 'мороженое' },
    { char: 'А', emoji: '🍊', name: 'апельсин' }
  ] },
  { word: 'СОВА', answerEmoji: '🦉', letters: [
    { char: 'С', emoji: '🐶', name: 'собака' },
    { char: 'О', emoji: '☁️', name: 'облако' },
    { char: 'В', emoji: '🍒', name: 'вишня' },
    { char: 'А', emoji: '🍍', name: 'ананас' }
  ] },
  { word: 'КИТ', answerEmoji: '🐳', letters: [
    { char: 'К', emoji: '🧁', name: 'кекс' },
    { char: 'И', emoji: '🦃', name: 'индюк' },
    { char: 'Т', emoji: '🪓', name: 'топор' }
  ] },
  { word: 'ЛИСА', answerEmoji: '🦊', letters: [
    { char: 'Л', emoji: '🍋', name: 'лимон' },
    { char: 'И', emoji: '🦃', name: 'индюк' },
    { char: 'С', emoji: '🐶', name: 'собака' },
    { char: 'А', emoji: '🍍', name: 'ананас' }
  ] }
];

/* ---- зоны карты «Островов навыков» ----
   x/y — позиция острова в процентах карты (совпадают с координатами пунктирного пути в index.html) */
Core.ZONES = {
  breath:     { name: 'Дыхание',    emoji: '🫁', color: '#0E7DC2', x: 18, y: 32 },
  sounds:     { name: 'Звуки',      emoji: '👂', color: '#4CA818', x: 42, y: 16 },
  rhythm:     { name: 'Ритм',       emoji: '🥁', color: '#F5A623', x: 69, y: 26 },
  logic:      { name: 'Логика',     emoji: '🧠', color: '#8E44AD', x: 79, y: 62 },
  creativity: { name: 'Творчество', emoji: '🎨', color: '#E84393', x: 28, y: 70 }
};
Core.GAME_KEYS = Object.keys(Core.GAMES);

Core.DIFF = {
  ship: { easy: { goal: 80, count: 6, gate: .18, drag: 1.5 }, norm: { goal: 120, count: 8, gate: .26, drag: 1.8 }, hard: { goal: 165, count: 10, gate: .33, drag: 2.1 } },
  balloon: { easy: { tol: 16, hold: 1.2, pop: 44, rounds: 3 }, norm: { tol: 11, hold: 1.6, pop: 34, rounds: 3 }, hard: { tol: 7, hold: 2, pop: 26, rounds: 4 } },
  odd: { easy: { rounds: 6, words: true, freeHint: true }, norm: { rounds: 8, words: true, freeHint: false }, hard: { rounds: 10, words: false, freeHint: false } },
  rhythm: { easy: { step: 640, count: 4 }, norm: { step: 520, count: 6 }, hard: { step: 420, count: 8 } },
  hard: { easy: { n: 6, rate: .7, noise: false, pool: 'syl' }, norm: { n: 8, rate: .85, noise: false, pool: 'word' }, hard: { n: 10, rate: 1, noise: true, pool: 'complex' } },
  syll: { easy: { tempo: 700, accel: 0, pool: 'easy' }, norm: { tempo: 600, accel: 0, pool: 'norm' }, hard: { tempo: 520, accel: 30, pool: 'hard' } },
  math: {
    easy: { n: 6, max: 3, rate: .7, modes: ['count', 'compare'], pattern: 'AB', twoFeatures: false },
    norm: { n: 8, max: 5, rate: .85, modes: ['count', 'compare', 'pattern', 'shape'], pattern: 'AB', twoFeatures: false },
    hard: { n: 10, max: 7, rate: 1, modes: ['count', 'compare', 'pattern', 'shape'], pattern: 'AAB', twoFeatures: true }
  }
};
Core.DIFF_NAME = { easy: 'Легко', norm: 'Норма', hard: 'Сложно' };
Core.AVATARS = ['🦜', '🦚', '🦉', '🐦', '🦆', '🦢', '🐧', '🐤', '🦅', '🦃', '🐔', '🦩', '🦤', '🕊️', '🐣', '🐦‍🔥'];
Core.COLORS = ['#FF7A1A', '#E84393', '#0E7DC2', '#4CA818', '#F5A623', '#7A2E5E', '#0C8A5A', '#E8332F'];
Core.SOUNDS = ['Р', 'Л', 'С', 'Ш', 'Ж', 'Ч', 'Щ', 'З', 'Ц', 'К', 'Г', 'Х'];

Core.INTRO = {
  ship: 'Дуй в микрофон — ветер надует парус. Проплывай через звёздные ворота и не переставай дуть.',
  odd: 'Найди картинку, которая не подходит к остальным. Нажми на неё и объясни свой выбор.',
  balloon: 'Дуй плавно и мягко. Надуй шарик до золотой метки и удерживай. Слишком сильно — лопнет.',
  rhythm: 'Слушай, как Кеша стучит: БУМ и ТИК. Потом повтори узор на кнопках.',
  hard: 'Кеша скажет слог или слово. Твёрдый звук — клади на синий камень, мягкий — на зелёную травку.',
  syll: 'Кеша прохлопает слово по слогам. Повтори голосом или нажимай на кнопку в такт.',
  math: 'Будем считать. Слушай задание и выбирай правильный ответ кнопкой.',
  scales: 'Перетаскивай гири на правую чашу весов. Сумма чисел должна совпасть с весом слева!',
  maze: 'Поставь палец на синий кружок и веди Кешу по дорожке до красного трофея. Не съезжай с дорожки!',
  logic: 'Посмотри на ряд фигур: что будет дальше? Выбери правильную фигуру из трёх вариантов.',
  paint: 'Выбери цвет и кисть, рисуй пальцем или мышкой по белому холсту. Сохрани рисунок — он попадёт в твой профиль!',
  wordbuilder: 'Посмотри на картинки и назови их вслух. Первые буквы названий — это секретное слово! Выбирай буквы по порядку.'
};
Core.HINTS = {
  ship: 'Если микрофон не работает, держи кнопку Ветер или пробел.',
  balloon: 'Без микрофона держи кнопку Ветер — шарик надуется так же.',
  odd: 'Кнопка с динамиком на картинке прочитает слово вслух.',
  rhythm: 'Играть можно клавишами 1 и 2 или стрелками.',
  hard: 'Кнопка «Повтори» повторяет слово без штрафа.',
  syll: 'Хлопать можно пробелом, кнопкой или голосом в микрофон.',
  math: 'Отвечать можно клавишами 1–7. Ошибка не штрафуется — пробуй ещё.'
};
Core.OUTRO = {
  ship: 'Кораблик доплыл до острова! Отличный выдох.',
  odd: 'Все картинки разобраны! Ты хорошо объясняешь.',
  balloon: 'Все шарики готовы и улетели к облакам!',
  rhythm: 'Ты мастер ритма! Кеша хлопает крыльями.',
  hard: 'Отличная тренировка слуха! Ты слышишь разницу.',
  syll: 'Дорожка слогов пройдена! Ритм речи становится ровнее.',
  math: 'Гусеница гордится тобой! Счёт отличный.',
  scales: 'Весы уравновешены! Ты настоящий математик.',
  maze: 'Кеша добрался до трофея! Рука твёрдая, как у орла.',
  logic: 'Все закономерности разгаданы! Умница.',
  paint: 'Какой красивый шедевр! Кеша в восторге.',
  wordbuilder: 'Ты собрал слово по буквам! Чародей чтения!'
};

Core.METHOD = {
  ship: { tag: 'дыхание', goal: 'Сильная целенаправленная воздушная струя, дифференциация ротового и носового выдоха.', how: 'Спокойный вдох носом и длинный выдох в микрофон. Звезда засчитывается, только если ребёнок дует у ворот.', tip: '3–5 повторов с паузами. Щёки не надуваются, губы «трубочкой». Игра напомнит отдохнуть после 6 выдохов.' },
  odd: { tag: 'речь', goal: 'Классификация, обобщающие слова, доказательная фраза «лишний …, потому что …».', how: 'Ребёнок выбирает лишнюю картинку, объясняет выбор и проговаривает фразу-образец.', tip: 'Принимайте только полный ответ с обобщающим словом. Фильтр по звуку подбирает материал под этап автоматизации.' },
  balloon: { tag: 'дыхание', goal: 'Длительный плавный выдох и дозирование силы струи.', how: 'Мягким выдохом надуваем шарик до метки и удерживаем. Перебор — хлопок, тренируется самоконтроль.', tip: 'Идеал — все шарики без хлопков. Между раундами спокойный вдох носом.' },
  rhythm: { tag: 'слух', goal: 'Слуховое внимание, память, воспроизведение ритмического рисунка.', how: 'Кеша стучит узор из БУМ и ТИК, ребёнок повторяет. Ошибка — узор играется заново.', tip: 'Параллельно отстукивайте ладонью по столу или проговаривайте «бум-бум-тик».' },
  hard: { tag: 'фонематика', goal: 'Различение твёрдых и мягких согласных, профилактика дисграфии.', how: 'Кеша произносит слог или слово, ребёнок кладёт его на камень 🪨 или травку 🌿. «Повтори» без штрафа.', tip: 'Просите объяснить: язык у зубов — твёрдый, к нёбу — мягкий. Три звезды только без ошибок.' },
  syll: { tag: 'слоги', goal: 'Слоговая структура слова и ритм речи без пропусков и перестановок.', how: 'Кеша хлопает слово по слогам, ребёнок повторяет голосом или пробелом. ±120 мс — точное попадание.', tip: 'Сначала проговорите слово вместе, затем хлопки. На сложном уровне темп ускоряется.' },
  math: { tag: 'логика', goal: 'Счёт, сравнение множеств, закономерности и соотнесение признаков для 4–5 лет.', how: 'Четыре режима без чтения: вопрос звучит голосом, ответы — крупные кнопки. Ошибка не штрафуется.', tip: 'Просите пересчитать пальцем вслух. Для сравнения используйте приём наложения: по одному предмету из каждой группы.' },
  scales: { tag: 'математика', goal: 'Композиция числа: из каких частей складывается целое.', how: 'Ребёнок перетаскивает гири на правую чашу, подбирая сумму к числу слева. Перебор виден сразу — весы качаются.', tip: 'Проговаривайте вслух: «3 да 2 — будет 5». Попросите найти другой набор гирь для той же суммы.' },
  maze: { tag: 'моторика', goal: 'Зрительно-моторная координация, плавная линия, самоконтроль.', how: 'Ведём линию от старта к трофею, не выходя за края дорожки. Выход за линию — старт заново.', tip: 'Ладонь не касается экрана — только палец. Начинайте с медленного ведения, скорость придёт сама.' },
  logic: { tag: 'логика', goal: 'Поиск закономерности (паттерна) и продолжение последовательности.', how: 'Рассматриваем ряд фигур, находим повторяющийся узор и выбираем следующую фигуру из трёх вариантов.', tip: 'Спросите: «Что повторяется? Какая фигура идёт после красной?». Проговаривание узора вслух ускоряет решение.' },
  paint: { tag: 'творчество', goal: 'Свободное творчество: снятие напряжения, развитие воображения и мелкой моторики.', how: 'Ребёнок рисует цветными кистями на белом холсте и сохраняет рисунок в свой профиль — галерея видна специалисту и родителю.', tip: 'Просите рассказать, что нарисовано и почему. Готовые работы — отличный повод для фразы-образца: «Я нарисовал …».' },
  wordbuilder: { tag: 'чтение', goal: 'Звуковой анализ слова: выделение первого звука в слове и соединение букв в целое слово.', how: 'Называем каждую картинку, выделяем первый звук, находим соответствующую букву в пузыре и собираем слово по порядку.', tip: 'Произносите слово целиком, растягивая первый звук: «СССЛОН». Если ребёнок ошибся — вернитесь к картинкам и проговорите их заново.' }
};

Core.PRAISE = {
  round: ['Молодец!', 'Отлично!', 'Так держать!', 'Супер!', 'Вот это да!', 'Здорово!', 'Умница!', 'Класс!', 'Получилось!', 'Браво!', 'Ты справился!', 'Ловко!'],
  streak: ['Три подряд — вау!', 'Кеша в восторге!', 'Ты на волне!', 'Серия из трёх!', 'Не остановить!', 'Три звезды подряд!', 'Кеша хлопает крыльями!', 'Вот это темп!', 'Ты как ракета!', 'Три из трёх!', 'Птичий восторг!', 'Так держать серию!'],
  perfect: ['Идеально! Ни одной ошибки!', 'Кеша аплодирует!', 'Безупречно!', 'Ни одного промаха!', 'Кеша танцует от радости!', 'Чистая работа!', 'Идеальный раунд!', 'Ты мастер!', 'Все ответы верные!', 'Кеша в шоке — всё верно!', 'Высший пилотаж!', 'Просто идеально!'],
  gameWin: ['Игра пройдена!', 'Кеша гордится тобой!', 'Победа!', 'Ты чемпион!', 'Ура, финиш!', 'Отличная игра!', 'Кеша поёт от радости!', 'Так играть — одно удовольствие!', 'Ты сделал это!', 'Полный успех!', 'Кеша дарит перо!', 'Игра покорена!']
};

/* ---- game content ---- */
Core.ODD_DATA = [
  { it: [['🍎', 'яблоко'], ['🍐', 'груша'], ['🍌', 'банан'], ['🥕', 'морковь']], cat: 'фрукты', snd: 'Р', why: 'Морковь — овощ, а яблоко, груша и банан — фрукты.', say: 'Лишняя морковь. Морковь — овощ, а остальные — фрукты.', hint: 'Три из них — фрукты.' },
  { it: [['🐱', 'кошка'], ['🐶', 'собака'], ['🐭', 'мышка'], ['🐦', 'птица']], cat: 'звери', snd: 'Ш', why: 'У птицы перья и крылья, а кошка, собака и мышка — звери.', say: 'Лишняя птица. У птицы перья, а кошка, собака и мышка — звери.', hint: 'У одного — перья и крылья.' },
  { it: [['🚗', 'машина'], ['🚌', 'автобус'], ['🚲', 'велосипед'], ['✈️', 'самолёт']], cat: 'наземный транспорт', snd: 'С', why: 'Самолёт летает, а остальные ездят по земле.', say: 'Лишний самолёт. Самолёт летает, а остальные ездят по земле.', hint: 'Три ездят по дороге.' },
  { it: [['🍓', 'клубника'], ['🍒', 'вишня'], ['🍇', 'виноград'], ['🍄', 'гриб']], cat: 'ягоды', snd: 'Р', why: 'Гриб — не ягода, а остальные — ягоды.', say: 'Лишний гриб. Гриб — не ягода, а остальные — ягоды.', hint: 'Из трёх варят компот.' },
  { it: [['👕', 'футболка'], ['👖', 'штаны'], ['🧢', 'кепка'], ['🥄', 'ложка']], cat: 'одежда', snd: 'Л', why: 'Ложка — посуда, а остальные — одежда.', say: 'Лишняя ложка. Ложка — посуда, а остальные — одежда.', hint: 'Три можно надеть.' },
  { it: [['🪑', 'стул'], ['🛋️', 'диван'], ['🛏️', 'кровать'], ['🌳', 'дерево']], cat: 'мебель', snd: 'Р', why: 'Дерево растёт на улице, а остальные — мебель.', say: 'Лишнее дерево. Дерево растёт на улице, а остальные — мебель.', hint: 'На трёх сидят или лежат дома.' },
  { it: [['🥁', 'барабан'], ['🎸', 'гитара'], ['🎺', 'труба'], ['🍕', 'пицца']], cat: 'инструменты', snd: 'Р', why: 'Пицца — еда, а остальные — музыкальные инструменты.', say: 'Лишняя пицца. Пицца — еда, а остальные — музыкальные инструменты.', hint: 'На трёх играют музыку.' },
  { it: [['🦋', 'бабочка'], ['🐝', 'пчела'], ['🐞', 'божья коровка'], ['🐟', 'рыба']], cat: 'насекомые', snd: 'Р', why: 'Рыба живёт в воде, а остальные — насекомые.', say: 'Лишняя рыба. Рыба живёт в воде, а остальные — насекомые.', hint: 'У трёх шесть ног.' },
  { it: [['⛄', 'снеговик'], ['🎄', 'ёлка'], ['🎿', 'лыжи'], ['🍉', 'арбуз']], cat: 'зима', snd: 'Р', why: 'Арбуз поспевает летом, а остальные — зимние.', say: 'Лишний арбуз. Арбуз летом, а остальные — зимой.', hint: 'Три бывают зимой.' },
  { it: [['🥛', 'молоко'], ['🧃', 'сок'], ['☕', 'чай'], ['🍕', 'пицца']], cat: 'напитки', snd: 'С', why: 'Пиццу едят, а молоко, сок и чай пьют.', say: 'Лишняя пицца. Пиццу едят, а остальные пьют.', hint: 'Три наливают в чашку.' },
  { it: [['🐘', 'слон'], ['🦁', 'лев'], ['🐯', 'тигр'], ['🐔', 'курица']], cat: 'дикие звери', snd: 'Р', why: 'Курица — домашняя птица, а остальные — дикие звери.', say: 'Лишняя курица. Курица домашняя, а остальные — дикие звери.', hint: 'Три живут в саванне и джунглях.' },
  { it: [['🚗', 'машина'], ['✈️', 'самолёт'], ['🚢', 'корабль'], ['🪑', 'стул']], cat: 'транспорт', snd: 'Л', why: 'Стул — мебель, а остальные — транспорт.', say: 'Лишний стул. Стул — мебель, а остальные — транспорт.', hint: 'На трёх ездят, летают и плавают.' },
  { it: [['🍅', 'помидор'], ['🥒', 'огурец'], ['🥕', 'морковь'], ['🍋', 'лимон']], cat: 'овощи', snd: 'Л', why: 'Лимон — фрукт, а остальные — овощи.', say: 'Лишний лимон. Лимон — фрукт, а остальные — овощи.', hint: 'Три растут на грядке.' },
  { it: [['🍞', 'хлеб'], ['🧀', 'сыр'], ['🍕', 'пицца'], ['🧼', 'мыло']], cat: 'еда', snd: 'Л', why: 'Мыло не едят, а остальные — еда.', say: 'Лишнее мыло. Мыло не едят, а остальные — еда.', hint: 'Три можно съесть.' },
  { it: [['🥄', 'ложка'], ['🍴', 'вилка'], ['🍽️', 'тарелка'], ['👗', 'платье']], cat: 'посуда', snd: 'Л', why: 'Платье — одежда, а остальные — посуда.', say: 'Лишнее платье. Платье — одежда, а остальные — посуда.', hint: 'Из трёх едят.' },
  { it: [['🥄', 'ложка'], ['🍴', 'вилка'], ['🔪', 'нож'], ['🧀', 'сыр']], cat: 'приборы', snd: 'С', why: 'Сыр — еда, а остальные — столовые приборы.', say: 'Лишний сыр. Сыр — еда, а остальные — приборы.', hint: 'Тремя едят.' },
  { it: [['✏️', 'карандаш'], ['🖊️', 'ручка'], ['📏', 'линейка'], ['🍎', 'яблоко']], cat: 'школьное', snd: 'Ш', why: 'Яблоко — еда, а остальные — школьные принадлежности.', say: 'Лишнее яблоко. Яблоко — еда, а карандаш, ручка и линейка — школьные принадлежности.', hint: 'Три лежат в пенале.' },
  { it: [['🎈', 'шар'], ['🧸', 'мишка'], ['🪆', 'матрёшка'], ['🥒', 'огурец']], cat: 'игрушки', snd: 'Ш', why: 'Огурец — овощ, а остальные — игрушки.', say: 'Лишний огурец. Огурец — овощ, а остальные — игрушки.', hint: 'Тремя играют.' },
  { it: [['👜', 'сумка'], ['🎒', 'рюкзак'], ['👝', 'кошелёк'], ['🧦', 'носок']], cat: 'сумки', snd: 'С', why: 'Носок — одежда, а остальные — сумки.', say: 'Лишний носок. Носок — одежда, а остальные — сумки.', hint: 'В трёх носят вещи.' },
  { it: [['🧥', 'шуба'], ['👗', 'платье'], ['👖', 'штаны'], ['🍦', 'мороженое']], cat: 'одежда', snd: 'Ш', why: 'Мороженое — еда, а остальные — одежда.', say: 'Лишнее мороженое. Мороженое — еда, а шуба, платье и штаны — одежда.', hint: 'Три надевают на себя.' }
];
Core.HARD_POOLS = {
  syl: [{ t: 'ла', soft: false, c: 'л' }, { t: 'ля', soft: true, c: 'л' }, { t: 'но', soft: false, c: 'н' }, { t: 'нё', soft: true, c: 'н' }, { t: 'ру', soft: false, c: 'р' }, { t: 'рю', soft: true, c: 'р' }, { t: 'мы', soft: false, c: 'м' }, { t: 'ми', soft: true, c: 'м' }, { t: 'та', soft: false, c: 'т' }, { t: 'тя', soft: true, c: 'т' }, { t: 'бы', soft: false, c: 'б' }, { t: 'би', soft: true, c: 'б' }, { t: 'со', soft: false, c: 'с' }, { t: 'сё', soft: true, c: 'с' }, { t: 'зу', soft: false, c: 'з' }, { t: 'зю', soft: true, c: 'з' }],
  word: [{ t: 'лук', soft: false, c: 'л' }, { t: 'люк', soft: true, c: 'л' }, { t: 'рад', soft: false, c: 'р' }, { t: 'ряд', soft: true, c: 'р' }, { t: 'выл', soft: false, c: 'л' }, { t: 'вил', soft: true, c: 'л' }, { t: 'мыл', soft: false, c: 'л' }, { t: 'мил', soft: true, c: 'л' }, { t: 'нос', soft: false, c: 'н' }, { t: 'нёс', soft: true, c: 'н' }, { t: 'вол', soft: false, c: 'л' }, { t: 'вёл', soft: true, c: 'л' }, { t: 'мал', soft: false, c: 'л' }, { t: 'мял', soft: true, c: 'л' }, { t: 'ток', soft: false, c: 'т' }, { t: 'тёк', soft: true, c: 'т' }],
  complex: [{ t: 'пыл', soft: false, c: 'л' }, { t: 'пыль', soft: true, c: 'л' }, { t: 'мол', soft: false, c: 'л' }, { t: 'моль', soft: true, c: 'л' }, { t: 'кров', soft: false, c: 'в' }, { t: 'кровь', soft: true, c: 'в' }, { t: 'угол', soft: false, c: 'л' }, { t: 'уголь', soft: true, c: 'л' }, { t: 'мел', soft: false, c: 'л' }, { t: 'мель', soft: true, c: 'л' }, { t: 'ел', soft: false, c: 'л' }, { t: 'ель', soft: true, c: 'л' }, { t: 'банка', soft: false, c: 'н' }, { t: 'банька', soft: true, c: 'н' }, { t: 'галка', soft: false, c: 'л' }, { t: 'галька', soft: true, c: 'л' }, { t: 'полка', soft: false, c: 'л' }, { t: 'полька', soft: true, c: 'л' }, { t: 'горка', soft: false, c: 'р' }, { t: 'горька', soft: true, c: 'р' }]
};
Core.SYLL_POOLS = {
  easy: [{ w: 'ма-ма', em: '👩' }, { w: 'па-па', em: '👨' }, { w: 'во-да', em: '💧' }, { w: 'ры-ба', em: '🐟' }, { w: 'ко-за', em: '🐐' }, { w: 'му-му', em: '🐄' }, { w: 'со-ба-ка', em: '🐶' }, { w: 'ко-ро-ва', em: '🐮' }, { w: 'ма-ши-на', em: '🚗' }],
  norm: [{ w: 'со-ба-ка', em: '🐶' }, { w: 'ко-ро-ва', em: '🐮' }, { w: 'ма-ши-на', em: '🚗' }, { w: 'ра-ду-га', em: '🌈' }, { w: 'ба-боч-ка', em: '🦋' }, { w: 'ка-ран-даш', em: '✏️' }, { w: 'че-ре-па-ха', em: '🐢' }, { w: 'ку-ку-ру-за', em: '🌽' }, { w: 'об-ез-ья-на', em: '🐵' }],
  hard: [{ w: 'че-ре-па-ха', em: '🐢' }, { w: 'ку-ку-ру-за', em: '🌽' }, { w: 'об-ез-ья-на', em: '🐵' }, { w: 'ве-ло-си-пед', em: '🚲' }, { w: 'би-бли-о-те-ка', em: '📚' }, { w: 'у-чи-тель-ни-ца', em: '👩‍🏫' }, { w: 'ми-ли-ци-о-нер', em: '👮' }, { w: 'а-ри-фме-ти-ка', em: '➗' }]
};
Core.RHY_PATTERNS = [[0, 0, 1], [0, 1, 0], [0, 0, 1, 1], [0, 1, 1, 0], [0, 0, 1, 0, 1], [1, 0, 0, 1, 1, 0], [0, 1, 0, 1, 1, 0, 1], [1, 1, 0, 1, 0, 0, 1, 1]];
Core.MATH_OBJ = ['🍎', '🍐', '🍊', '🐛', '🌸', '⭐', '🔵', '🔺'];
Core.MATH_NAMES = { '🍎': 'яблок', '🍐': 'груш', '🍊': 'апельсинов', '🐛': 'гусениц', '🌸': 'цветов', '⭐': 'звёзд', '🔵': 'кругов', '🔺': 'треугольников' };
Core.SHAPES = [{ e: '🔵', n: 'синий круг' }, { e: '🔺', n: 'красный треугольник' }, { e: '⭐', n: 'жёлтая звезда' }, { e: '🌸', n: 'розовый цветок' }];

/* Deterministic math round: same (mode, diff, seed) -> identical round. */
Core.generateMathRound = function (mode, diff, seed) {
  var rng = mulberry32(seed), c = Core.DIFF.math[diff];
  function pick(a) { return a[Math.floor(rng() * a.length)]; }
  function int(a, b) { return a + Math.floor(rng() * (b - a + 1)); }
  var m = mode;
  if (mode === 'mix') m = c.modes[Math.floor(rng() * c.modes.length)];
  if (diff === 'easy' && (m === 'pattern' || m === 'shape')) m = rng() < .5 ? 'count' : 'compare';
  if (m === 'count') {
    var n = int(1, c.max), emoji = pick(Core.MATH_OBJ.slice(0, 6)), opts = [], i, items = [];
    for (i = 1; i <= c.max; i++) opts.push({ label: String(i), value: i });
    for (i = 0; i < n; i++) items.push(emoji);
    return { mode: 'count', icon: '🔢', prompt: 'Сколько предметов?', speak: 'Сколько ' + Core.MATH_NAMES[emoji] + '? Посчитай и нажми цифру.', items: items, options: opts, correctIndex: n - 1 };
  }
  if (m === 'compare') {
    var a = int(1, c.max), b = int(1, c.max);
    if (rng() < .28) b = a;
    var em = pick(Core.MATH_OBJ.slice(0, 6));
    return {
      mode: 'compare', icon: '⚖', prompt: 'Где больше?', speak: 'Посмотри на два облачка. Где больше: слева, справа или поровну?',
      groups: [{ emoji: em, n: a, label: 'Слева' }, { emoji: em, n: b, label: 'Справа' }],
      options: [{ label: '⬅', sub: 'Больше слева' }, { label: '➡', sub: 'Больше справа' }, { label: '🟰', sub: 'Поровну' }],
      correctIndex: a > b ? 0 : (a < b ? 1 : 2)
    };
  }
  if (m === 'pattern') {
    var pool = shuffle(Core.MATH_OBJ.slice(0, 6), rng).slice(0, 2), A = pool[0], B = pool[1];
    var unit = c.pattern === 'AAB' ? [A, A, B] : (rng() < .5 ? [A, B, B] : [A, A, B]);
    var len = diff === 'hard' ? 6 : 5, seq = [], k;
    for (k = 0; k < len; k++) seq.push(unit[k % unit.length]);
    var answer = unit[len % unit.length];
    var distr = shuffle(Core.MATH_OBJ.filter(function (e) { return e !== answer; }), rng).slice(0, 2);
    var options = shuffle([answer].concat(distr), rng).map(function (e) { return { emoji: e, label: '' }; });
    var ci = 0;
    options.forEach(function (o, i) { if (o.emoji === answer) ci = i; });
    return { mode: 'pattern', icon: '🔁', prompt: 'Что дальше?', speak: 'Посмотри на ряд. Что будет дальше? Выбери картинку.', sequence: seq, options: options, correctIndex: ci };
  }
  var sample = pick(Core.SHAPES), big = rng() < .5, variants = [];
  Core.SHAPES.forEach(function (s) { [true, false].forEach(function (bz) { variants.push({ e: s.e, big: bz, n: s.n }); }); });
  var wrong = shuffle(variants.filter(function (v) {
    if (v.e === sample.e && v.big === big) return false;
    return c.twoFeatures ? true : v.e !== sample.e;
  }), rng).slice(0, 3);
  var all = shuffle([{ e: sample.e, big: big, n: sample.n }].concat(wrong), rng), idx = 0;
  all.forEach(function (o, i) { if (o.e === sample.e && o.big === big) idx = i; });
  return {
    mode: 'shape', icon: '🔷', prompt: 'Найди такой же', speak: 'Найди такой же: ' + (big ? 'большой ' : 'маленький ') + sample.n + '.',
    sample: { emoji: sample.e, big: big }, options: all.map(function (o) { return { emoji: o.e, big: o.big, label: '' }; }), correctIndex: idx
  };
};

Core.starsFor = function (game, m) {
  if (game === 'ship') return m.collected === m.total ? 3 : (m.collected >= Math.ceil(m.total * .65) ? 2 : 1);
  if (game === 'balloon') return m.pops === 0 ? 3 : (m.pops <= 2 ? 2 : 1);
  if (game === 'odd') return m.total >= m.max * .83 ? 3 : (m.total >= m.max * .55 ? 2 : 1);
  if (game === 'rhythm') return m.first >= m.count - 1 ? 3 : (m.first >= Math.ceil(m.count / 2) ? 2 : 1);
  if (game === 'hard' || game === 'math') return m.errors === 0 ? 3 : (m.errors <= 2 ? 2 : 1);
  if (game === 'syll') return m.perfect >= 5 ? 3 : (m.perfect >= 3 ? 2 : 1);
  return 1;
};
Core.ageFromBirth = function (birthDate, fallbackAge, nowMs) {
  if (!birthDate) return fallbackAge || 5;
  var t = new Date(birthDate).getTime();
  if (isNaN(t)) return fallbackAge || 5;
  return Math.max(0, Math.floor(((nowMs || 0) - t) / YEAR_MS));
};
Core.bankTotal = function (p) { return Core.GAME_KEYS.reduce(function (a, k) { return a + ((p.best && p.best[k]) || 0); }, 0); };
Core.sessionStars = function (s) { return s.entries.reduce(function (a, e) { return a + e.stars; }, 0); };
Core.lastVisitDays = function (state, pid, nowMs) {
  var ss = state.sessions.filter(function (s) { return s.pid === pid; });
  if (!ss.length) return null;
  var last = Math.max.apply(null, ss.map(function (s) { return new Date(s.date).getTime(); }));
  return Math.floor((nowMs - last) / DAY_MS);
};
Core.sparkPoints = function (state, pid, count) {
  var ss = state.sessions.filter(function (s) { return s.pid === pid; })
    .sort(function (a, b) { return new Date(a.date) - new Date(b.date); }).slice(-(count || 5));
  return ss.map(function (s, i) {
    return { x: ss.length > 1 ? 4 + i * (72 / (ss.length - 1)) : 40, y: 20 - (Core.sessionStars(s) / 21) * 16, v: Core.sessionStars(s) };
  });
};
Core.metricValue = function (s, metric) {
  if (metric === 'minutes') return s.minutes;
  if (metric === 'games') return s.entries.length;
  return Core.sessionStars(s);
};
Core.filterSessions = function (state, f, nowMs) {
  var list = state.sessions.slice(), q = (f.q || '').trim().toLowerCase();
  if (f.pid && f.pid !== 'all') list = list.filter(function (s) { return s.pid === f.pid; });
  if (f.games && f.games.length) list = list.filter(function (s) { return s.entries.some(function (e) { return f.games.indexOf(e.game) >= 0; }); });
  if (f.from) list = list.filter(function (s) { return new Date(s.date) >= new Date(f.from + 'T00:00:00'); });
  if (f.to) list = list.filter(function (s) { return new Date(s.date) <= new Date(f.to + 'T23:59:59'); });
  if (f.stars) list = list.filter(function (s) { return s.entries.some(function (e) { return e.stars >= f.stars; }); });
  if (f.period && f.period !== 'all') list = list.filter(function (s) { return nowMs - new Date(s.date).getTime() <= Number(f.period) * DAY_MS; });
  if (q) list = list.filter(function (s) {
    var p = state.profiles.filter(function (x) { return x.id === s.pid; })[0];
    return (p && p.name.toLowerCase().indexOf(q) >= 0) || (s.note || '').toLowerCase().indexOf(q) >= 0 ||
      s.entries.some(function (e) { return Core.GAMES[e.game].name.toLowerCase().indexOf(q) >= 0; });
  });
  var cmp = {
    'date-desc': function (a, b) { return new Date(b.date) - new Date(a.date); },
    'date-asc': function (a, b) { return new Date(a.date) - new Date(b.date); },
    'stars-desc': function (a, b) { return Core.sessionStars(b) - Core.sessionStars(a); },
    'min-desc': function (a, b) { return b.minutes - a.minutes; }
  };
  return list.sort(cmp[f.sort] || cmp['date-desc']);
};
Core.gameAverages = function (sessions) {
  return Core.GAME_KEYS.map(function (k) {
    var vals = [];
    sessions.forEach(function (s) { s.entries.forEach(function (e) { if (e.game === k) vals.push(e.stars); }); });
    return { key: k, n: vals.length, avg: vals.length ? vals.reduce(function (a, b) { return a + b; }, 0) / vals.length : 0 };
  }).filter(function (x) { return x.n; }).sort(function (a, b) { return b.avg - a.avg; });
};
Core.buildReport = function (state, opt, nowMs) {
  var list = Core.filterSessions(state, { pid: opt.pid, period: opt.period }, nowMs);
  var who = opt.pid === 'all' ? 'все дети' : (state.profiles.filter(function (p) { return p.id === opt.pid; })[0] || {}).name;
  var mins = list.reduce(function (a, s) { return a + s.minutes; }, 0);
  var stars = list.reduce(function (a, s) { return a + Core.sessionStars(s); }, 0);
  var byGame = Core.gameAverages(list);
  var period = opt.period === 'all' ? 'всё время' : 'последние ' + opt.period + ' дней';
  var goals = state.goals.filter(function (g) { return opt.pid === 'all' || g.pid === opt.pid; });
  var done = goals.filter(function (g) { return g.progress >= g.target; }).length;
  var praises = opt.pid === 'all' ? state.profiles.reduce(function (a, p) { return a + (p.praises || 0); }, 0)
    : ((state.profiles.filter(function (p) { return p.id === opt.pid; })[0] || {}).praises || 0);
  var lines = ['ОТЧЁТ • ' + state.settings.specialist.cabinetName, 'Специалист: ' + state.settings.specialist.name,
    'Дата: ' + new Date(nowMs).toLocaleString('ru-RU'), 'Ребёнок: ' + who, 'Период: ' + period, '',
    'За ' + period + ': ' + list.length + ' ' + plural(list.length, ['занятие', 'занятия', 'занятий']) + ', ' + mins + ' минут, ' + stars + ' звёзд.',
    byGame[0] ? 'Лучший прогресс в игре «' + Core.GAMES[byGame[0].key].name + '» — средний балл ' + byGame[0].avg.toFixed(1) + '★.' : 'Игр пока не было.',
    byGame.length > 1 ? 'Требует внимания: «' + Core.GAMES[byGame[byGame.length - 1].key].name + '» — ' + byGame[byGame.length - 1].avg.toFixed(1) + '★.' : '',
    'Похвал от Кеши: ' + praises + '.', 'Цели: ' + done + ' из ' + goals.length + ' выполнено.', '', 'По играм:'];
  byGame.forEach(function (x) { lines.push('• ' + Core.GAMES[x.key].name + ': ' + x.n + ' ' + plural(x.n, ['раунд', 'раунда', 'раундов']) + ', средний ' + x.avg.toFixed(1) + '★'); });
  lines.push('', 'Рекомендация: продолжать дыхательные упражнения с паузами, закреплять успешные игры и усложнять режим там, где 3★ стабильно.');
  return lines.filter(function (x) { return x !== ''; }).join('\n');
};

/* ---- state shape, defaults, normalization ---- */
Core.emptyBest = function () { return Core.GAME_KEYS.reduce(function (a, k) { a[k] = 0; return a; }, {}); };
/* дневная цель: столько звёзд нужно набрать за день, чтобы закрыть цель */
Core.GOAL_STARS = 5;
/* уровни аватара для экрана профиля */
Core.LEVELS = [
  { min: 0, emoji: '🥚', name: 'Новичок' },
  { min: 10, emoji: '🐣', name: 'Ученик' },
  { min: 30, emoji: '🦜', name: 'Говорун' },
  { min: 60, emoji: '🏆', name: 'Мастер' }
];
Core.levelOf = function (totalStars) {
  var lv = Core.LEVELS[0];
  for (var i = 0; i < Core.LEVELS.length; i++) { if ((totalStars || 0) >= Core.LEVELS[i].min) lv = Core.LEVELS[i]; }
  return lv;
};
Core.defaultSettings = function () {
  return {
    theme: 'jungle', cursorSize: 'normal', motion: 'full', sound: true, volume: .9, music: true,
    voice: { enabled: true, engine: 'neural', voiceId: '', rate: .85 },
    mic: { defaultSens: 1.6, airOnly: true, autoCalibrate: true },
    difficulty: { ship: 'norm', odd: 'norm', balloon: 'norm', rhythm: 'norm', hard: 'norm', syll: 'norm', math: 'norm' },
    specialist: { name: 'Мама-логопед', cabinetName: 'Кабинет Кеши', avatar: '👩‍⚕️' },
    access: { pinHash: null, autoLockMin: 5 },
    tutorial: 'once', oddSound: 'all', mathMode: 'mix', pacer: false,
    journalCols: { date: true, kid: true, games: true, stars: true, note: true }
  };
};
Core.normalizeProfile = function (p, nowMs) {
  var achievements = [];
  if (Array.isArray(p.achievements)) achievements = p.achievements.slice();
  else if (p.stickers && typeof p.stickers === 'object') achievements = Object.keys(p.stickers).filter(function (k) { return p.stickers[k]; });
  var legacyMap = { logic: 'perfect-odd', rhythm: 'rhythm-master', smooth: 'ship-smooth', quiet: 'balloon-gold', caterpillar: 'math-caterpillar', crown: 'explorer', regular: 'first', marathon: 'explorer', first: 'first' };
  achievements = achievements.map(function (a) { return legacyMap[a] || a; }).filter(function (a, i, arr) { return arr.indexOf(a) === i; });
  var streak = (p.streak && typeof p.streak === 'object') ? p.streak : { current: p.perfectStreak || 0, best: p.perfectStreak || 0 };
  return {
    id: p.id || uid(),
    name: p.name || 'Ребёнок',
    avatar: p.avatar || p.ava || '🦜',
    color: p.color || '#FF7A1A',
    birthDate: p.birthDate || p.birth || null,
    targetSounds: (p.targetSounds || p.sounds || []).slice(),
    homework: p.homework || '',
    specialistNote: p.specialistNote || p.note || '',
    favoriteReward: p.favoriteReward || p.favSticker || null,
    createdAt: p.createdAt || new Date(nowMs).toISOString(),
    lastSessionAt: p.lastSessionAt || null,
    totalMinutes: p.totalMinutes || 0,
    totalStars: p.totalStars || 0,
    achievements: achievements,
    achievementLog: p.achievementLog || [],
    streak: { current: streak.current || 0, best: streak.best || 0 },
    daily: (function () {
      var d = (p.daily && typeof p.daily === 'object') ? p.daily : {};
      return { lastDay: d.lastDay || null, current: d.current || 0, best: d.best || 0, days: Object.assign({}, d.days || {}) };
    })(),
    praises: p.praises || 0,
    best: Object.assign(Core.emptyBest(), p.best || {}),
    gamesOpened: p.gamesOpened || [],
    listened: p.listened || [],
    tutorialCounts: p.tutorialCounts || {},
    gifts: p.gifts || []
  };
};
Core.normalize = function (raw, nowMs) {
  var base = Core.seed(nowMs), d = Object.assign({}, base, raw || {});
  var s = Core.defaultSettings(), rs = (raw && raw.settings) || {};
  d.settings = Object.assign({}, s, rs);
  d.settings.voice = Object.assign({}, s.voice, rs.voice || {});
  if (rs.tts !== undefined && rs.voice === undefined) d.settings.voice.enabled = !!rs.tts;
  if (rs.ttsRate !== undefined && rs.voice === undefined) d.settings.voice.rate = rs.ttsRate;
  if (rs.ttsVoice !== undefined && rs.voice === undefined) d.settings.voice.voiceId = rs.ttsVoice || '';
  d.settings.mic = Object.assign({}, s.mic, rs.mic || {});
  if (rs.sens !== undefined && rs.mic === undefined) d.settings.mic.defaultSens = rs.sens;
  if (rs.strict !== undefined && rs.mic === undefined) d.settings.mic.airOnly = !!rs.strict;
  if (rs.autoCal !== undefined && rs.mic === undefined) d.settings.mic.autoCalibrate = !!rs.autoCal;
  d.settings.difficulty = Object.assign({}, s.difficulty, rs.difficulty || rs.diff || {});
  d.settings.specialist = Object.assign({}, s.specialist, rs.specialist || {});
  if (rs.specialist === undefined || typeof rs.specialist === 'string') {
    if (typeof rs.specialist === 'string') d.settings.specialist.name = rs.specialist;
    if (typeof rs.cabinetName === 'string') d.settings.specialist.cabinetName = rs.cabinetName;
    if (typeof rs.specialistAva === 'string') d.settings.specialist.avatar = rs.specialistAva;
  }
  d.settings.access = Object.assign({}, s.access, rs.access || {});
  if (rs.pinHash !== undefined && rs.access === undefined) d.settings.access.pinHash = rs.pinHash || null;
  d.settings.journalCols = Object.assign({}, s.journalCols, rs.journalCols || rs.jCols || {});
  d.settings.tutorial = rs.tutorial || 'once';
  d.settings.oddSound = rs.oddSound || 'all';
  d.settings.mathMode = rs.mathMode || 'mix';
  d.settings.pacer = !!rs.pacer;
  d.profiles = ((raw && raw.profiles && raw.profiles.length) ? raw.profiles : base.profiles).map(function (p) { return Core.normalizeProfile(p, nowMs); });
  d.sessions = (raw && raw.sessions) || base.sessions;
  d.schedule = (raw && raw.schedule) || [];
  d.goals = ((raw && raw.goals) || []).map(function (g) { return Object.assign({}, g, { done: g.progress >= g.target }); });
  d.session = (raw && raw.session) || null;
  if (d.session && d.session.pausedMs === undefined) d.session.pausedMs = 0;
  d.currentPid = d.profiles.some(function (p) { return p.id === d.currentPid; }) ? d.currentPid : (d.profiles[0] ? d.profiles[0].id : null);
  d.v = 4;
  return d;
};
Core.seed = function (nowMs) {
  var now = nowMs || 0;
  function birth(age) { return isoDay(now - age * YEAR_MS - 40 * DAY_MS); }
  function mk(name, age, avatar, sounds, note, color, best, ach, hw, fav, praises) {
    return Core.normalizeProfile({
      id: uid(), name: name, birthDate: birth(age), avatar: avatar, targetSounds: sounds, specialistNote: note,
      color: color, best: best, achievements: ach, homework: hw, favoriteReward: fav, praises: praises,
      createdAt: new Date(now - 30 * DAY_MS).toISOString()
    }, now);
  }
  var p = [
    mk('Мила', 5, '🦜', ['Р', 'Ш'], 'Ставим [Р], пока получается в слогах. Хвалим за плавный выдох.', '#E84393',
      { ship: 2, odd: 3, balloon: 1, rhythm: 2, hard: 2, syll: 1, math: 2 }, ['first', 'perfect-odd'], 'Дуть на вертушку 3 раза в день, слоги ра-ро-ру.', 'math-caterpillar', 34),
    mk('Артём', 6, '🦚', ['Л', 'С'], 'Автоматизация [Л] в фразах, следим за темпом речи.', '#0E7DC2',
      { ship: 3, odd: 2, balloon: 2, rhythm: 3, hard: 2, syll: 2, math: 1 }, ['first', 'ship-smooth', 'rhythm-master'], 'Лого-массаж и [л]-слоги перед сном.', 'rhythm-master', 41),
    mk('Соня', 4, '🦉', ['С'], 'Выдох короткий — работаем над длительностью струи.', '#4CA818',
      { ship: 1, odd: 2, balloon: 1, rhythm: 1, hard: 1, syll: 1, math: 1 }, ['first'], '', 'balloon-gold', 12)
  ];
  function S(days, pid, minutes, entries, note) { return { id: uid(), pid: pid, date: new Date(now - days * DAY_MS).toISOString(), minutes: minutes, entries: entries, note: note }; }
  function E(game, stars, info) { return { game: game, stars: stars, info: info }; }
  var sessions = [
    S(21, p[0].id, 11, [E('ship', 1, ['Время: 62 с', 'Ворота: 3/6']), E('balloon', 1, ['Шарики: 3/3', 'Лопнуло: 4'])], 'Первое знакомство с микрофоном, дула рывками.'),
    S(17, p[1].id, 14, [E('ship', 3, ['Время: 21 с', 'Ворота: 8/8']), E('rhythm', 2, ['Узоры: 6/6', 'С первого раза: 4/6']), E('hard', 2, ['Ошибки: 2/8'])], 'Отличная струя. Мягкие согласные путает в словах.'),
    S(14, p[0].id, 12, [E('odd', 3, ['Звёзды: 22/24']), E('ship', 2, ['Время: 38 с']), E('syll', 2, ['Точных хлопков: 80%'])], 'Обобщающие слова даёт сама. Слоги хлопает уверенно.'),
    S(10, p[2].id, 9, [E('balloon', 1, ['Лопнуло: 3']), E('odd', 2, ['Звёзды: 15/24']), E('math', 2, ['Ошибки: 2/6'])], 'Быстро устаёт, сделали 2 паузы по 10 секунд.'),
    S(6, p[1].id, 15, [E('rhythm', 3, ['С первого раза: 6/6']), E('odd', 2, ['Звёзды: 17/24']), E('balloon', 2, ['Лопнуло: 1']), E('hard', 3, ['Ошибки: 0/8'])], 'Ритм — сильный навык. [Л] в фразе чисто в 7 из 10.'),
    S(2, p[0].id, 13, [E('ship', 2, ['Ровный выдох: 2.4 с']), E('balloon', 1, ['Лопнуло: 3']), E('odd', 3, ['Звёзды: 21/24']), E('math', 3, ['Ошибки: 0/8'])], 'Появился ровный выдох! Считает до 5 без ошибок.')
  ];
  var goals = [
    { id: uid(), pid: p[0].id, text: 'Автоматизировать [Р] в слогах', sound: 'Р', target: 10, progress: 7, deadline: isoDay(now + 9 * DAY_MS), done: false },
    { id: uid(), pid: p[0].id, text: 'Плавный выдох 3 секунды', sound: '', target: 10, progress: 4, deadline: isoDay(now + 12 * DAY_MS), done: false },
    { id: uid(), pid: p[1].id, text: '[Л] в фразе без напоминания', sound: 'Л', target: 10, progress: 10, deadline: isoDay(now + 4 * DAY_MS), done: true }
  ];
  var schedule = [
    { id: uid(), pid: p[0].id, date: isoDay(now), start: '15:00', duration: 30, note: 'Дыхание + [Р]', done: false },
    { id: uid(), pid: p[1].id, date: isoDay(now + DAY_MS), start: '11:00', duration: 45, note: 'Автоматизация [Л]', done: false },
    { id: uid(), pid: p[2].id, date: isoDay(now + 2 * DAY_MS), start: '09:30', duration: 30, note: 'Первичный выдох', done: false }
  ];
  return { v: 4, profiles: p, currentPid: p[0].id, sessions: sessions, schedule: schedule, goals: goals, session: null, settings: Core.defaultSettings() };
};

/* ---- pure QR encoder (byte mode, ECC L, versions 1-5, mask 0) ---- */
Core.QR = (function () {
  var EXP = new Uint8Array(512), LOG = new Uint8Array(256), x = 1, i;
  for (i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
  for (i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  function mul(a, b) { return (a && b) ? EXP[LOG[a] + LOG[b]] : 0; }
  function rs(data, ecc) {
    var gen = [1], i, j;
    for (i = 0; i < ecc; i++) {
      var ng = new Array(gen.length + 1);
      for (j = 0; j < ng.length; j++) ng[j] = 0;
      for (j = 0; j < gen.length; j++) { ng[j] ^= mul(gen[j], EXP[i]); ng[j + 1] ^= gen[j]; }
      gen = ng;
    }
    var msg = data.concat(new Array(ecc).fill(0));
    for (i = 0; i < data.length; i++) { var f = msg[i]; if (!f) continue; for (j = 0; j < gen.length; j++) msg[i + j] ^= mul(gen[j], f); }
    return msg.slice(data.length);
  }
  var DCW = [19, 34, 55, 80, 108], ECW = [7, 10, 15, 20, 26];
  function encode(text) {
    var bytes;
    try { bytes = Array.prototype.slice.call(new TextEncoder().encode(text)); }
    catch (e) { bytes = unescape(encodeURIComponent(text)).split('').map(function (c) { return c.charCodeAt(0); }); }
    var n = bytes.length, v = -1, i;
    for (i = 0; i < 5; i++) if (n <= DCW[i] - 2) { v = i; break; }
    if (v < 0) return null;
    var ver = v + 1, size = 17 + 4 * ver, dc = DCW[v], ec = ECW[v];
    var bits = [];
    function push(val, len) { for (var k = len - 1; k >= 0; k--) bits.push((val >> k) & 1); }
    push(4, 4); push(n, 8); bytes.forEach(function (b) { push(b, 8); });
    push(0, Math.min(4, dc * 8 - bits.length));
    while (bits.length % 8) bits.push(0);
    var data = [];
    for (i = 0; i < bits.length; i += 8) { var b = 0; for (var j = 0; j < 8; j++) b = (b << 1) | bits[i + j]; data.push(b); }
    var pads = [0xEC, 0x11], pi = 0;
    while (data.length < dc) data.push(pads[pi++ % 2]);
    var all = data.concat(rs(data, ec));
    var M = [], F = [];
    for (i = 0; i < size; i++) { M.push(new Int8Array(size)); F.push(new Uint8Array(size)); }
    function set(r, c, val) { M[r][c] = val; F[r][c] = 1; }
    function finder(r, c) {
      for (var a = -1; a < 8; a++) for (var b2 = -1; b2 < 8; b2++) {
        var rr = r + a, cc = c + b2;
        if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
        var on = (a >= 0 && a < 7 && b2 >= 0 && b2 < 7) && (a === 0 || a === 6 || b2 === 0 || b2 === 6 || (a >= 2 && a <= 4 && b2 >= 2 && b2 <= 4));
        set(rr, cc, on ? 1 : 0);
      }
    }
    finder(0, 0); finder(0, size - 7); finder(size - 7, 0);
    for (i = 8; i < size - 8; i++) { var t = i % 2 === 0 ? 1 : 0; if (!F[6][i]) set(6, i, t); if (!F[i][6]) set(i, 6, t); }
    if (ver >= 2) { var ac = size - 7; for (var a2 = -2; a2 <= 2; a2++) for (var b3 = -2; b3 <= 2; b3++) set(ac + a2, ac + b3, Math.max(Math.abs(a2), Math.abs(b3)) !== 1 ? 1 : 0); }
    set(size - 8, 8, 1);
    var fmt = 0x77C4;
    function fb(k) { return (fmt >> (14 - k)) & 1; }
    [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]]
      .forEach(function (p, k) { set(p[0], p[1], fb(k)); });
    for (i = 0; i < 7; i++) set(size - 1 - i, 8, fb(i));
    for (i = 7; i < 15; i++) set(8, size - 15 + i, fb(i));
    var bi = 0, total = all.length * 8, up = true;
    for (var col = size - 1; col > 0; col -= 2) {
      if (col === 6) col--;
      for (var k2 = 0; k2 < size; k2++) {
        var r = up ? size - 1 - k2 : k2;
        for (var cc2 = 0; cc2 < 2; cc2++) {
          var c = col - cc2;
          if (F[r][c]) continue;
          var bit = bi < total ? (all[bi >> 3] >> (7 - (bi & 7))) & 1 : 0;
          bi++;
          if (((r + c) & 1) === 0) bit ^= 1;
          M[r][c] = bit;
        }
      }
      up = !up;
    }
    return { size: size, M: M };
  }
  return { encode: encode };
})();

```

## `js/store.js`

```javascript
/* js/store.js — механический сплит из app.js, секции: Store + DB (versioned persistence + migration). Контракт: глобалы в window. */
'use strict';
/* ==================== Store ==================== */
function createStore(reducer, initial) {
  var state = initial, subs = [];
  function notify(st, action) {
    subs.forEach(function (f) { try { f(st, action); } catch (e) { Adapters.error('store subscriber', e); } });
  }
  return {
    getState: function () { return state; },
    setState: function (next) { state = next; notify(state, { type: 'state/set' }); },
    subscribe: function (f) { subs.push(f); return function () { subs = subs.filter(function (x) { return x !== f; }); }; },
    dispatch: function (action) {
      var next = reducer(state, action);
      if (next !== state) { state = next; notify(state, action); }
      return state;
    }
  };
}
function cloneState(s) {
  return {
    v: 4,
    profiles: s.profiles.map(function (p) {
      return Object.assign({}, p, {
        best: Object.assign({}, p.best), achievements: p.achievements.slice(), achievementLog: p.achievementLog.slice(),
        targetSounds: p.targetSounds.slice(), gamesOpened: p.gamesOpened.slice(), listened: p.listened.slice(),
        tutorialCounts: Object.assign({}, p.tutorialCounts), streak: Object.assign({}, p.streak), gifts: p.gifts.slice()
      });
    }),
    currentPid: s.currentPid,
    sessions: s.sessions.slice(),
    schedule: s.schedule.slice(),
    goals: s.goals.slice(),
    session: s.session ? Object.assign({}, s.session, { entries: s.session.entries.slice() }) : null,
    settings: Object.assign({}, s.settings, {
      voice: Object.assign({}, s.settings.voice), mic: Object.assign({}, s.settings.mic),
      difficulty: Object.assign({}, s.settings.difficulty), specialist: Object.assign({}, s.settings.specialist),
      access: Object.assign({}, s.settings.access), journalCols: Object.assign({}, s.settings.journalCols)
    })
  };
}
function findChild(s, id) { return s.profiles.filter(function (p) { return p.id === id; })[0]; }
function reducer(state, a) {
  var s = cloneState(state), p, i;
  switch (a.type) {
    case 'settings/patch':
      Object.keys(a.payload).forEach(function (k) {
        var v = a.payload[k];
        if (v && typeof v === 'object' && !Array.isArray(v) && s.settings[k] && typeof s.settings[k] === 'object') Object.assign(s.settings[k], v);
        else s.settings[k] = v;
      });
      return s;
    case 'child/add': s.profiles.push(a.payload); s.currentPid = a.payload.id; return s;
    case 'child/update': p = findChild(s, a.payload.id); if (p) Object.assign(p, a.payload.patch); return s;
    case 'child/select': s.currentPid = a.payload; return s;
    case 'child/remove':
      s.profiles = s.profiles.filter(function (x) { return x.id !== a.payload; });
      s.sessions = s.sessions.filter(function (x) { return x.pid !== a.payload; });
      s.goals = s.goals.filter(function (x) { return x.pid !== a.payload; });
      s.schedule = s.schedule.filter(function (x) { return x.pid !== a.payload; });
      if (s.session && s.session.pid === a.payload) s.session = null;
      if (s.currentPid === a.payload) s.currentPid = s.profiles[0] ? s.profiles[0].id : null;
      return s;
    case 'child/restore':
      s.profiles.splice(Math.min(a.payload.index, s.profiles.length), 0, a.payload.profile);
      s.sessions = s.sessions.concat(a.payload.sessions);
      s.goals = s.goals.concat(a.payload.goals);
      s.schedule = s.schedule.concat(a.payload.schedule);
      if (!s.currentPid) s.currentPid = a.payload.profile.id;
      return s;
    case 'child/praise': p = findChild(s, s.currentPid); if (p) p.praises = (p.praises || 0) + 1; return s;
    case 'child/achievement':
      p = findChild(s, a.payload.pid);
      if (p && p.achievements.indexOf(a.payload.achId) < 0) {
        p.achievements.push(a.payload.achId);
        p.achievementLog.push({ id: a.payload.achId, date: new Date(Adapters.now()).toISOString(), game: a.payload.game || null, manual: !!a.payload.manual, comment: a.payload.comment || '' });
      }
      return s;
    case 'child/opened':
      p = findChild(s, a.payload.pid);
      if (p) {
        if (p.gamesOpened.indexOf(a.payload.game) < 0) p.gamesOpened.push(a.payload.game);
        p.tutorialCounts[a.payload.game] = (p.tutorialCounts[a.payload.game] || 0) + 1;
      }
      return s;
    case 'child/listened':
      p = findChild(s, a.payload.pid);
      if (p && p.listened.indexOf(a.payload.game) < 0) p.listened.push(a.payload.game);
      return s;
    case 'session/start':
      s.session = { id: uid(), pid: a.payload, start: Adapters.now(), pausedMs: 0, pausedAt: null, note: '', entries: [] };
      s.currentPid = a.payload;
      return s;
    case 'session/pause':
      if (!s.session) return state;
      if (s.session.pausedAt) { s.session.pausedMs += Adapters.now() - s.session.pausedAt; s.session.pausedAt = null; }
      else s.session.pausedAt = Adapters.now();
      return s;
    case 'session/note': if (s.session) s.session.note = a.payload; return s;
    case 'session/entry': if (s.session) s.session.entries.push(a.payload); return s;
    case 'session/finish':
      if (!s.session) return state;
      var sess = s.session;
      if (sess.pausedAt) { sess.pausedMs += Adapters.now() - sess.pausedAt; sess.pausedAt = null; }
      var mins = Math.max(1, Math.round((Adapters.now() - sess.start - sess.pausedMs) / 60000));
      s.sessions.push({ id: sess.id, pid: sess.pid, date: new Date().toISOString(), minutes: mins, entries: sess.entries, note: a.payload || sess.note || 'Без заметки' });
      p = findChild(s, sess.pid);
      if (p) {
        p.lastSessionAt = new Date().toISOString();
        p.totalMinutes = (p.totalMinutes || 0) + mins;
        p.totalStars = (p.totalStars || 0) + Core.sessionStars(sess);
      }
      s.session = null;
      return s;
    case 'session/cancel': s.session = null; return s;
    case 'sessions/add': s.sessions.push(a.payload); return s;
    case 'sessions/update':
      i = s.sessions.map(function (x) { return x.id; }).indexOf(a.payload.id);
      if (i >= 0) s.sessions[i] = Object.assign({}, s.sessions[i], a.payload.patch);
      return s;
    case 'sessions/remove': s.sessions = s.sessions.filter(function (x) { return x.id !== a.payload; }); return s;
    case 'sessions/restore': s.sessions.splice(a.payload.index, 0, a.payload.session); return s;
    case 'schedule/add': s.schedule.push(a.payload); return s;
    case 'schedule/update':
      i = s.schedule.map(function (x) { return x.id; }).indexOf(a.payload.id);
      if (i >= 0) s.schedule[i] = Object.assign({}, s.schedule[i], a.payload.patch);
      return s;
    case 'schedule/remove': s.schedule = s.schedule.filter(function (x) { return x.id !== a.payload; }); return s;
    case 'schedule/restore': s.schedule.splice(a.payload.index, 0, a.payload.item); return s;
    case 'goals/add': s.goals.push(a.payload); return s;
    case 'goals/update':
      i = s.goals.map(function (x) { return x.id; }).indexOf(a.payload.id);
      if (i >= 0) { s.goals[i] = Object.assign({}, s.goals[i], a.payload.patch); s.goals[i].done = s.goals[i].progress >= s.goals[i].target; }
      return s;
    case 'goals/remove': s.goals = s.goals.filter(function (x) { return x.id !== a.payload; }); return s;
    case 'goals/restore': s.goals.splice(a.payload.index, 0, a.payload.item); return s;
    case 'db/replace': return Core.normalize(a.payload, Adapters.now());
    default: return state;
  }
}

/* ==================== DB: versioned persistence + migration ==================== */
var DB = {
  issue: null, migratedFrom: null, pending: null,
  parse: function (raw) { try { return JSON.parse(raw); } catch (e) { return null; } },
  /* migrate(from, to) -> boolean; result lands in DB.pending, errors are logged */
  migrate: function (from, to) {
    this.pending = null;
    if (to !== 4) { Adapters.error('DB.migrate: unsupported target version', to); return false; }
    try {
      var data = (from && from.data) ? from.data : from;
      if (!data || typeof data !== 'object' || !Array.isArray(data.profiles)) { Adapters.error('DB.migrate: incompatible payload'); return false; }
      this.pending = Core.normalize(data, Adapters.now());
      return true;
    } catch (e) { Adapters.error('DB.migrate failed', e); return false; }
  },
  backup: function (key, raw) {
    var bk = key + '-backup-' + Adapters.now();
    Adapters.storage.set(bk, raw);
    return bk;
  },
  load: function () {
    var rawV4 = Adapters.storage.get(APP.key), parsed = rawV4 ? this.parse(rawV4) : null;
    if (parsed && parsed.v === 4 && parsed.data) return Core.normalize(parsed.data, Adapters.now());
    for (var i = 0; i < APP.legacy.length; i++) {
      var k = APP.legacy[i], raw = Adapters.storage.get(k);
      if (!raw) continue;
      var old = this.parse(raw);
      if (!old) continue;
      var bk = this.backup(k, raw);
      if (this.migrate(old, 4)) { this.migratedFrom = k; Adapters.log('DB migrated from', k, 'backup:', bk); return this.pending; }
    }
    if (parsed && (!parsed.v || !parsed.data)) { this.issue = parsed; return Core.seed(Adapters.now()); }
    return Core.seed(Adapters.now());
  },
  save: function (state) { Adapters.storage.set(APP.key, JSON.stringify({ v: 4, data: state })); },
  sizeKB: function (state) { try { return (JSON.stringify(state).length / 1024).toFixed(1); } catch (e) { return '0'; } },
  migrateLegacyNow: function (state) {
    var added = { profiles: 0, sessions: 0 }, next = cloneState(state), self = this;
    APP.legacy.forEach(function (k) {
      var raw = Adapters.storage.get(k);
      if (!raw) return;
      var old = self.parse(raw);
      if (!old) return;
      var data = old.data || old;
      if (!Array.isArray(data.profiles)) return;
      data.profiles.forEach(function (p) {
        if (!next.profiles.some(function (x) { return x.id === p.id; })) { next.profiles.push(Core.normalizeProfile(p, Adapters.now())); added.profiles++; }
      });
      (data.sessions || []).forEach(function (s) {
        if (!next.sessions.some(function (x) { return x.id === s.id; })) { next.sessions.push(s); added.sessions++; }
      });
    });
    return { state: Core.normalize(next, Adapters.now()), added: added };
  }
};

var Store = createStore(reducer, DB.load());
Store.subscribe(function (s) { DB.save(s); });
function S() { return Store.getState(); }
function currentChild() { var s = S(); return s.profiles.filter(function (p) { return p.id === s.currentPid; })[0] || s.profiles[0] || null; }
function childById(id) { return S().profiles.filter(function (p) { return p.id === id; })[0]; }
function cfg(game) { return Core.DIFF[game][S().settings.difficulty[game]]; }
var mqReduce = matchMedia('(prefers-reduced-motion: reduce)');
var coarse = matchMedia('(pointer:coarse)').matches;
var finePointer = matchMedia('(hover:hover) and (pointer:fine)').matches;
function reducedMotion() { return mqReduce.matches || S().settings.motion === 'reduced'; }
function buzz(p) { if (AudioFX.muted || !coarse || !navigator.vibrate) return; try { navigator.vibrate(p); } catch (e) {} }

```

## `js/audio-fx.js`

```javascript
/* js/audio-fx.js — механический сплит из app.js, секции: AudioFX: synthesized effects. Контракт: глобалы в window. */
'use strict';
/* ==================== AudioFX: synthesized effects ==================== */
var AudioFX = {
  ctx: null, master: null, windGain: null, muted: !S().settings.sound, volume: S().settings.volume,
  _wind: 0, _buf: null, onchange: null,
  init: function () {
    if (this.ctx) return;
    var AC = Adapters.audioCtor();
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    this.master.connect(this.ctx.destination);
    var len = this.ctx.sampleRate * 2, buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Adapters.random() * 2 - 1;
    this._buf = buf;
    var src = this.ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    var bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 480; bp.Q.value = .55;
    this.windGain = this.ctx.createGain(); this.windGain.gain.value = 0;
    src.connect(bp); bp.connect(this.windGain); this.windGain.connect(this.master); src.start();
  },
  apply: function () { if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, .02); },
  note: function (f, o) {
    o = o || {};
    if (!this.ctx) return;
    var now = this.ctx.currentTime + (o.t || 0), d = o.d || .22;
    var osc = this.ctx.createOscillator(), g = this.ctx.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(f, now);
    if (o.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, o.slide), now + d);
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(o.v || .4, now + .012);
    g.gain.exponentialRampToValueAtTime(.0001, now + d);
    osc.connect(g); g.connect(this.master); osc.start(now); osc.stop(now + d + .06);
  },
  noise: function (o) {
    o = o || {};
    if (!this.ctx || !this._buf) return;
    var now = this.ctx.currentTime + (o.t || 0), d = o.d || .1;
    var s = this.ctx.createBufferSource(); s.buffer = this._buf;
    var fl = this.ctx.createBiquadFilter(); fl.type = o.type || 'bandpass'; fl.frequency.value = o.f || 800;
    var g = this.ctx.createGain();
    g.gain.setValueAtTime(o.v || .3, now);
    g.gain.exponentialRampToValueAtTime(.0001, now + d);
    s.connect(fl); fl.connect(g); g.connect(this.master); s.start(now); s.stop(now + d + .05);
  },
  click: function () { this.note(700, { type: 'triangle', d: .06, v: .16 }); },
  chime: function () { this.note(1318, { d: .3, v: .22 }); this.note(1760, { t: .07, d: .34, v: .18 }); },
  chirp: function () { this.note(2400, { d: .08, v: .22, slide: 3200 }); this.note(3200, { t: .14, d: .08, v: .2, slide: 2400 }); },
  clap: function () { this.noise({ d: .07, v: .45, f: 1600 }); this.note(340, { d: .06, v: .2, type: 'triangle' }); },
  tick: function () { this.note(660, { d: .05, v: .1, type: 'triangle' }); },
  collect: function () { this.note(988, { d: .1, v: .28, type: 'triangle' }); this.note(1319, { t: .08, d: .2, v: .26, type: 'triangle' }); buzz(12); },
  miss: function () { this.noise({ d: .22, v: .12, type: 'highpass', f: 1800 }); },
  success: function () { var self = this;[523, 659, 784, 1047].forEach(function (f, i) { self.note(f, { t: i * .09, d: .3, v: .3, type: 'triangle' }); }); buzz(18); },
  fanfare: function () {
    var self = this;
    [523, 659, 784, 1047, 784, 1047, 1319].forEach(function (f, i) { self.note(f, { t: i * .12, d: .34, v: .3, type: 'triangle' }); });
    [523, 659, 784].forEach(function (f) { self.note(f, { t: .9, d: .9, v: .15 }); });
    this.noise({ t: .9, d: .5, v: .09, type: 'highpass', f: 5000 });
    buzz([15, 50, 15]);
  },
  wrong: function () { this.note(233, { d: .18, v: .2 }); this.note(174, { t: .14, d: .26, v: .2 }); buzz(30); },
  pop: function () { this.noise({ d: .14, v: .5, f: 900 }); this.note(500, { d: .2, v: .45, slide: 70 }); buzz([20, 40, 20]); },
  drumLow: function () { this.note(150, { d: .3, v: .7, slide: 55 }); this.noise({ d: .04, v: .22, type: 'lowpass', f: 300 }); buzz(10); },
  drumHigh: function () { this.note(830, { d: .08, v: .36, type: 'triangle' }); this.noise({ d: .03, v: .16, type: 'highpass', f: 3200 }); buzz(8); },
  bird: function () { this.note(2500, { d: .08, v: .09, slide: 3200 }); this.note(2800, { t: .13, d: .09, v: .08, slide: 2300 }); },
  pad: function () { var self = this;[262, 330, 392, 523].forEach(function (f, i) { self.note(f, { t: i * .35, d: 2.6, v: .04 }); }); },
  sticker: function () { var self = this;[784, 988, 1175, 1568].forEach(function (f, i) { self.note(f, { t: i * .08, d: .4, v: .26, type: 'triangle' }); }); buzz([15, 60, 15]); },
  setWind: function (v) { if (!this.windGain) return; this._wind = lerp(this._wind, v, .18); this.windGain.gain.value = this._wind * .42; },
  toggle: function () {
    this.muted = !this.muted;
    Store.dispatch({ type: 'settings/patch', payload: { sound: !this.muted } });
    this.apply();
    if (this.muted) KeshaVoice.stop();
    if (this.onchange) this.onchange();
    return this.muted;
  }
};
function initAudioOnce() { AudioFX.init(); if (AudioFX.ctx && AudioFX.ctx.state === 'suspended') AudioFX.ctx.resume(); }
document.addEventListener('pointerdown', initAudioOnce, { capture: true });
document.addEventListener('keydown', initAudioOnce, { capture: true });

```

## `js/kesha-voice.js`

```javascript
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

```

## `js/music.js`

```javascript
/* js/music.js — фоновая музыка (джангл-тема). Создаёт глобал Music.
   Читает: Adapters (audioEl/storage), Store/Core (settings.music), S.
   Автоплей-политика: включение возможно только после первого жеста —
   модуль подписывается на первый pointerdown/keydown и продолжает сам. */
'use strict';
var Music = {
  src: 'assets/audio/background-jungle.mp3',
  volume: 0.28,
  el: null, _gestureBound: false,

  init: function () {
    if (this.el) return;
    var a = Adapters.audioEl(this.src);
    a.loop = true; a.preload = 'none'; a.volume = this.volume;
    this.el = a;
  },

  playing: function () { return !!(this.el && !this.el.paused); },

  /* применить настройку; calledFromGesture=false на старте — жест может понадобиться */
  apply: function (fromGesture) {
    var on = !!S().settings.music;
    this.init();
    if (on) {
      this.el.volume = this.volume;
      var p = this.el.play();
      if (p && p.catch) p.catch(function () {
        if (!fromGesture) Music._waitForGesture();
      });
    } else {
      this.el.pause();
    }
  },

  setOn: function (on) {
    Store.dispatch({ type: 'settings/patch', payload: { music: !!on } });
    this.apply(true);
  },

  /* браузер запретил автоплей — включаем при первом касании/клавише */
  _waitForGesture: function () {
    if (this._gestureBound) return;
    this._gestureBound = true;
    var self = this;
    var go = function () {
      document.removeEventListener('pointerdown', go);
      document.removeEventListener('keydown', go);
      self._gestureBound = false;
      if (S().settings.music) { self.el.volume = self.volume; self.el.play().catch(function () {}); }
    };
    document.addEventListener('pointerdown', go);
    document.addEventListener('keydown', go);
  }
};
```

## `js/recorder.js`

```javascript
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
```

## `js/mic.js`

```javascript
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
```

## `js/achievements.js`

```javascript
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
```

## `js/ui/toast.js`

```javascript
/* js/ui/toast.js — модуль всплывающих уведомлений (замена старого UI.toast из app.js:1055).
   Создаёт глобалы: UI, Toast. Читает: $ (utils), AudioFX (опционально).
   Старая сигнатура UI.toast(msg, action) сохранена — вызовы из игр/кабинета не переписаны. */
'use strict';
var UI = {};

var Toast = (function () {
  var MAX = 3;                 // максимум на экране одновременно
  var queue = [];              // FIFO: уведомления не теряются
  var KINDS = {
    reward: { emoji: '🏆', sound: 'chime', cls: 't-reward' },
    stars:  { emoji: '⭐', sound: 'chime', cls: 't-stars' },
    streak: { emoji: '🔥', sound: 'double', cls: 't-streak' },
    info:   { emoji: '🦜', sound: 'chirp', cls: 't-info' },
    warn:   { emoji: '⚠️', sound: 'chirp', cls: 't-warn' }
  };

  function box() { return $('#toasts'); }

  function sfx(name) {
    if (typeof AudioFX === 'undefined' || !AudioFX.ctx) return;
    if (name === 'chime') AudioFX.chime();
    else if (name === 'double') { AudioFX.chirp(); setTimeout(function () { AudioFX.chirp(); }, 180); }
    else AudioFX.chirp();
  }

  function mount(o) {
    var kind = KINDS[o.kind] || KINDS.info;
    var t = document.createElement('div');
    t.className = 'toast ' + kind.cls + (o.action ? ' act' : '');
    t.setAttribute('role', 'status');

    var ic = document.createElement('span');
    ic.className = 'tEmoji';
    ic.textContent = o.emoji || kind.emoji;
    t.appendChild(ic);

    var body = document.createElement('div');
    body.className = 'tBody';
    if (o.title) { var b = document.createElement('b'); b.textContent = o.title; body.appendChild(b); }
    if (o.text) { var s = document.createElement('span'); s.textContent = o.text; body.appendChild(s); }
    t.appendChild(body);

    var gone = false, timer;
    function close() {
      if (gone) return; gone = true;
      clearTimeout(timer);
      t.classList.add('out');
      setTimeout(function () { t.remove(); pump(); }, 320);
    }
    t.addEventListener('click', close);
    t.addEventListener('mouseenter', function () { clearTimeout(timer); });
    t.addEventListener('mouseleave', function () { timer = setTimeout(close, 1500); });

    if (o.action) {
      var btn = document.createElement('button');
      btn.className = 'tAct';
      btn.textContent = o.action.label;
      btn.addEventListener('click', function (e) { e.stopPropagation(); close(); o.action.fn(); });
      t.appendChild(btn);
    }

    box().appendChild(t);
    sfx(kind.sound);
    timer = setTimeout(close, o.timeout || (o.action ? 6500 : 2600));
  }

  /* держим на экране не больше MAX, остальное ждёт в очереди */
  function pump() {
    if (queue.length && box().children.length < MAX) mount(queue.shift());
  }

  return {
    show: function (opts) {
      if (box().children.length >= MAX) queue.push(opts);
      else mount(opts);
    },
    reward: function (name, emoji) { this.show({ kind: 'reward', emoji: emoji || '🏆', title: 'Новая награда!', text: name }); },
    stars:  function (n, text) { this.show({ kind: 'stars', title: '+' + n + ' ⭐', text: text || '' }); },
    streak: function (days) { this.show({ kind: 'streak', title: 'Серия ' + days + ' ' + (days === 1 ? 'день' : 'дня') + ' подряд!', text: 'Не останавливайся 🦜' }); },
    info:   function (msg, action) { this.show({ kind: 'info', text: msg, action: action }); }
  };
})();

/* Шим совместимости: все 20+ старых вызовов UI.toast(msg, action) работают как прежде. */
UI.toast = function (msg, action) { Toast.info(msg, action); };
```

## `js/ui/mascot.js`

```javascript
/* js/ui/mascot.js — механический сплит из app.js, секции: UI: confetti + mascot + praise/award. Контракт: глобалы в window. */
'use strict';
/* ==================== UI: confetti + feather particles ==================== */
UI.confetti = {
  cv: $('#fx'), cx: null, parts: [], dirty: false,
  colors: ['#FF7A1A', '#FFC53D', '#7ED321', '#29B6E8', '#E84393', '#FF4D5E', '#FFF6E3'],
  resize: function () {
    var d = Math.min(devicePixelRatio || 1, 2);
    this.cv.width = innerWidth * d; this.cv.height = innerHeight * d;
    this.cx = this.cv.getContext('2d'); this.cx.setTransform(d, 0, 0, d, 0, 0);
  },
  burst: function (x, y, n) {
    n = n || 28; if (reducedMotion()) n = Math.min(n, 8);
    for (var i = 0; i < n; i++) {
      var a = Adapters.random() * TAU, sp = 140 + Adapters.random() * 420;
      this.parts.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 160, rot: Adapters.random() * TAU, vr: (Adapters.random() - .5) * 16, s: 5 + Adapters.random() * 6, c: this.colors[i % 7], life: .9 + Adapters.random() * .7, t: 0, sh: i % 2 });
    }
  },
  feathers: function (n) {
    n = n || 12;
    if (coarse || reducedMotion()) { this.burst(innerWidth * .7, innerHeight * .6, 14); return; }
    var ox = innerWidth - 90, oy = innerHeight - 90;
    for (var i = 0; i < n; i++) {
      var a = -Math.PI / 2 + (Adapters.random() - .5) * 1.6, sp = 180 + Adapters.random() * 300;
      this.parts.push({ x: ox, y: oy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, rot: Adapters.random() * TAU, vr: (Adapters.random() - .5) * 10, s: 8 + Adapters.random() * 8, c: this.colors[i % 7], life: 1.2, t: 0, sh: 2 });
    }
  },
  rain: function (n) {
    n = n || 80; if (reducedMotion()) n = 20;
    for (var i = 0; i < n; i++) this.parts.push({ x: Adapters.random() * innerWidth, y: -Adapters.random() * innerHeight * .3 - 10, vx: (Adapters.random() - .5) * 120, vy: 60 + Adapters.random() * 160, rot: Adapters.random() * TAU, vr: (Adapters.random() - .5) * 12, s: 6 + Adapters.random() * 6, c: this.colors[i % 7], life: 1.8 + Adapters.random() * 1.2, t: 0, sh: i % 2 });
  },
  update: function (dt) {
    if (!this.parts.length) { if (this.dirty) { this.cx.clearRect(0, 0, innerWidth, innerHeight); this.dirty = false; } return; }
    this.dirty = true;
    var c = this.cx; c.clearRect(0, 0, innerWidth, innerHeight);
    this.parts = this.parts.filter(function (p) {
      p.t += dt; if (p.t > p.life || p.y > innerHeight + 40) return false;
      p.vy += (p.sh === 2 ? 420 : 760) * dt; p.vx *= (1 - 1.2 * dt);
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      c.save(); c.globalAlpha = Math.max(0, 1 - p.t / p.life); c.translate(p.x, p.y); c.rotate(p.rot); c.fillStyle = p.c;
      if (p.sh === 2) {
        c.beginPath(); c.ellipse(0, 0, p.s * .42, p.s, 0, 0, TAU); c.fill();
        c.strokeStyle = 'rgba(51,32,15,.55)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(0, -p.s); c.lineTo(0, p.s); c.stroke();
      } else if (p.sh) c.fillRect(-p.s / 2, -p.s / 3, p.s, p.s * .66);
      else { c.beginPath(); c.arc(0, 0, p.s / 2, 0, TAU); c.fill(); }
      c.restore(); return true;
    });
  }
};
UI.confetti.resize();

/* ==================== UI: mascot ==================== */
UI.mascot = {
  sleep: false, idle: 0, _t: null, px: 0, py: 0, dirty: false,
  wrap: $('#mascotWrap'), hero: $('#parrotHero'), mini: $('#logoBtn'),
  wake: function () {
    this.idle = 0;
    if (this.sleep) { this.sleep = false; this.hero.classList.remove('sleep'); this.wrap.classList.remove('sleeping'); this.mini.classList.remove('sleep'); }
  },
  track: function (x, y) {
    var r = this.wrap.getBoundingClientRect();
    var cx = r.width ? r.left + r.width / 2 : innerWidth * .25, cy = r.height ? r.top + r.height * .4 : innerHeight * .4;
    this.px = clamp((x - cx) / Math.max(innerWidth * .5, 1), -1, 1);
    this.py = clamp((y - cy) / Math.max(innerHeight * .5, 1), -1, 1);
    this.dirty = true; this.wake();
  },
  pose: function (kind) {
    var self = this;
    clearTimeout(this._t);
    this.wrap.classList.remove('happy', 'sad', 'chirp', 'double');
    this.mini.classList.remove('happy', 'sad', 'double');
    void this.wrap.offsetWidth;
    var cls = (kind === 'perfect' || kind === 'gameWin') ? 'happy' : kind === 'streak' ? 'double' : kind === 'sad' ? 'sad' : 'chirp';
    this.wrap.classList.add(cls); this.mini.classList.add(cls === 'chirp' ? 'happy' : cls);
    this._t = setTimeout(function () { self.wrap.classList.remove(cls); self.mini.classList.remove('happy', 'sad', 'double'); }, kind === 'sad' ? 600 : 1000);
  },
  speaking: function (on) {
    this.wrap.classList.toggle('speaking', !!on);
    $('#keshaSays').classList.toggle('speaking', !!on);
    $('#tutMascot').classList.toggle('speaking', !!on);
  },
  tick: function (dt) {
    this.idle += dt;
    if (!this.sleep && this.idle > 8) { this.sleep = true; this.hero.classList.add('sleep'); this.wrap.classList.add('sleeping'); this.mini.classList.add('sleep'); }
    if (this.dirty) {
      this.dirty = false;
      var p = $('#pupils'), m = $('#miniPupils');
      if (p) p.style.transform = 'translate(' + this.px * 4 + 'px,' + this.py * 3 + 'px)';
      if (m) m.style.transform = 'translate(' + this.px * 1.6 + 'px,' + this.py * 1.2 + 'px)';
    }
  }
};
KeshaVoice.onChange(function (playing) { UI.mascot.speaking(playing); });
UI.mascot.wrap.addEventListener('pointerdown', function () {
  UI.mascot.wake(); UI.mascot.pose('chirp'); AudioFX.chirp();
  if (Adapters.random() < .5) KeshaVoice.say('game.welcome', { fallbackText: 'Чик-чирик! Привет!' });
});

/* ==================== UI: praise bubble + public praise API ==================== */
UI.praise = {
  timer: null, lastRoundAt: 0, lastText: {}, streak: 0,
  pick: function (level) {
    var arr = Core.PRAISE[level] || Core.PRAISE.round, t, guard = 0;
    do { t = arr[Math.floor(Adapters.random() * arr.length)]; guard++; } while (t === this.lastText[level] && guard < 8);
    this.lastText[level] = t; return t;
  },
  hit: function () { this.streak++; return this.streak % 3 === 0; },
  breakStreak: function () { this.streak = 0; },
  show: function (level, text, action) {
    var box = $('#keshaSays'), now = Adapters.perf();
    if (level === 'gameWin') { this.hide(); return; }
    if (level === 'round' && now - this.lastRoundAt < 1200) return;
    if (level === 'round') this.lastRoundAt = now;
    $('#ksText').textContent = text;
    var btn = $('#ksBtn');
    if (action) { btn.hidden = false; btn.textContent = action.label; btn.onclick = function () { UI.praise.hide(); action.fn(); }; }
    else { btn.hidden = true; btn.onclick = null; }
    box.hidden = false; box.classList.remove('show'); void box.offsetWidth; box.classList.add('show');
    clearTimeout(this.timer);
    this.timer = setTimeout(function () { UI.praise.hide(); }, level === 'round' ? 2500 : 4000);
  },
  hide: function () {
    var box = $('#keshaSays'); box.classList.remove('show'); clearTimeout(this.timer);
    this.timer = setTimeout(function () { box.hidden = true; }, 260);
  }
};
$('#keshaSays').addEventListener('click', function (e) { if (e.target.id !== 'ksBtn') UI.praise.hide(); });

function praise(level, opt) {
  opt = opt || {};
  var text = opt.text || UI.praise.pick(level);
  Store.dispatch({ type: 'child/praise' });
  UI.mascot.wake(); UI.mascot.pose(level);
  if (level === 'round') { AudioFX.chirp(); KeshaVoice.say('praise.round.' + (1 + Math.floor(Adapters.random() * 5)), { fallbackText: text }); }
  else if (level === 'streak') { AudioFX.chirp(); setTimeout(function () { AudioFX.chirp(); }, 180); KeshaVoice.say('praise.streak', { fallbackText: text }); }
  else if (level === 'perfect') { AudioFX.fanfare(); UI.confetti.feathers(12); KeshaVoice.say('praise.perfect', { fallbackText: text }); }
  else if (level === 'gameWin') { AudioFX.fanfare(); UI.confetti.feathers(12); KeshaVoice.say('praise.gameWin', { fallbackText: text }); }
  UI.praise.show(level, text, opt.action);
  UI.refreshHeader();
  Achievements.check({});
  return text;
}

/* Single entry point: every game reports its result here. */
function award(game, stars, lines, metric) {
  var p = currentChild(); if (!p) return;
  var best = Object.assign({}, p.best);
  if (stars > (p.best[game] || 0)) best[game] = stars;
  var cur = stars === 3 ? (p.streak.current || 0) + 1 : 0;
  Store.dispatch({ type: 'child/update', payload: { id: p.id, patch: { best: best, streak: { current: cur, best: Math.max(p.streak.best || 0, cur) } } } });
  if (typeof Streak !== 'undefined') Streak.onStars(p.id, stars); /* дневная серия и цель */
  if (S().session) Store.dispatch({ type: 'session/entry', payload: { game: game, stars: stars, info: lines } });
  UI.refreshHeader();
  Achievements.check({ game: game, metric: metric || {} });
  var b = $('#bank'); b.classList.remove('pulse'); void b.offsetWidth; b.classList.add('pulse');
  if (S().session && typeof Cabinet !== 'undefined' && Cabinet.renderSession) Cabinet.renderSession();
}

```

## `js/ui/hub.js`

```javascript
/* js/ui/hub.js — механический сплит из app.js, секции: UI: drawer/download/autocal + header/shelf/hub + session helpers. Контракт: глобалы в window. */
'use strict';
/* ==================== UI: drawer, download, mic autocalibration ==================== */
UI.drawer = {
  open: function (title, html, onMount, opts) {
    var panel = $('#dPanel');
    panel.innerHTML = '<button class="xBtn" id="dClose" aria-label="Закрыть">✕</button><h2>' + esc(title) + '</h2>' + html;
    panel.classList.toggle('wide', !!(opts && opts.wide));
    $('#drawer').hidden = false; panel.scrollTop = 0;
    $('#dClose').addEventListener('click', function () { UI.drawer.close(); });
    if (onMount) onMount();
    var g = GameRegistry[Screens.cur]; if (g && g.pause) g.pause();
  },
  close: function () {
    if ($('#drawer').hidden) return;
    $('#drawer').hidden = true; $('#dPanel').innerHTML = '';
    $('#dPanel').classList.remove('wide');
    var g = GameRegistry[Screens.cur]; if (g && g.resume && !Screens.paused) g.resume();
  },
  isOpen: function () { return !$('#drawer').hidden; }
};
$('#dScrim').addEventListener('click', function () { UI.drawer.close(); });

UI.download = function (name, text, mime) {
  var b = new Blob([text], { type: mime }), u = URL.createObjectURL(b), a = document.createElement('a');
  a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(u); }, 1500);
};

UI.autoCalDone = false;
UI.autoCalibrate = function () {
  if (S().settings.mic.autoCalibrate && !UI.autoCalDone && Mic.enabled) {
    UI.autoCalDone = true;
    setTimeout(function () { Mic.calibrate(); }, 400);
  }
};

UI.measureDock = function () {
  var el = Screens.cur === 'ship' ? $('#screen-ship .dock') : Screens.cur === 'balloon' ? $('#screen-balloon .dock') : null;
  document.body.style.setProperty('--dockH', (el ? el.offsetHeight : 0) + 'px');
};

/* ==================== UI: header, shelf, hub grid ==================== */
UI.refreshHeader = function () {
  var s = S(), p = currentChild();
  $('#childAva').textContent = p ? p.avatar : '🦜';
  $('#childName').textContent = p ? p.name : '—';
  $('#gamesFor').textContent = 'Играем за: ' + (p ? p.name : '—');
  $('#bankVal').textContent = (p ? Core.bankTotal(p) : 0) + '/' + (Core.GAME_KEYS.length * 3);
  var sess = s.session;
  $('#sessChip').hidden = !sess;
  if (sess) { $('#sessTime').textContent = UI.sessionFmt(UI.sessionElapsed()); $('#sessChip').classList.toggle('paused', !!sess.pausedAt); }
  $('#appFooter').textContent = '«' + s.settings.specialist.cabinetName + '» • специалист: ' + s.settings.specialist.name + ' • Игры Попугая v' + APP.version;
  UI.renderShelf();
  $$('.best').forEach(function (el) {
    var n = p ? (p.best[el.dataset.best] || 0) : 0;
    el.innerHTML = [0, 1, 2].map(function (i) { return '<span class="' + (i < n ? 'lit' : '') + '">' + (i < n ? '★' : '☆') + '</span>'; }).join('');
  });
  if (typeof Streak !== 'undefined') Streak.render(); /* чип серии + цель дня */
};

UI.renderShelf = function () {
  var p = currentChild(), row = $('#shelfRow');
  if (!row) return; /* полка переехала в профиль ребёнка (линзы 🧒/👩) */
  row.innerHTML = '';
  if (!p) { var sc = $('#shelfCount'); if (sc) sc.textContent = '0 из ' + Achievements.catalog.length; return; }
  Achievements.catalog.forEach(function (a) {
    var on = p.achievements.indexOf(a.id) >= 0, fav = p.favoriteReward === a.id;
    var d = document.createElement('div');
    d.className = 'sticker' + (on ? ' on' : '') + (fav ? ' fav' : '');
    d.dataset.st = a.id; d.title = a.name + ' — ' + a.description;
    d.innerHTML = '<div class="disc">' + a.emoji + '</div>' + (on ? '' : '<span class="lock">🔒</span>') + '<small>' + esc(a.name) + '</small>';
    row.appendChild(d);
  });
  var sc2 = $('#shelfCount');
  if (sc2) sc2.textContent = p.achievements.length + ' из ' + Achievements.catalog.length + ' • ' + p.name;
};

/* Карта «Островов навыков»: зоны-острова; клик — переход на экран зоны с карточками игр.
   Игры группируются по Core.GAMES[g.id].zone; координаты островов — Core.ZONES. */
UI.renderMap = function () {
  var host = $('#mapNodes');
  if (!host) return;
  host.innerHTML = '';
  UI.renderSpecNote();
  Object.keys(Core.ZONES).forEach(function (zid, zi) {
    var z = Core.ZONES[zid];
    var games = GameRegistry.list().filter(function (g) { return g.id && Core.GAMES[g.id] && Core.GAMES[g.id].zone === zid; });
    if (!games.length) return;
    var cell = document.createElement('div');
    cell.className = 'zone-cell';
    cell.style.setProperty('--zx', z.x + '%');
    cell.style.setProperty('--zy', z.y + '%');
    cell.style.setProperty('--zc', z.color);
    cell.style.animationDelay = (zi * .08) + 's';
    cell.innerHTML =
      '<button class="zone-node" data-zone="' + zid + '" aria-label="Остров «' + esc(z.name) + '»: ' + games.length + ' ' + plural(games.length, ['игра', 'игры', 'игр']) + '">' +
        '<span class="znEmoji">' + z.emoji + '</span>' +
      '</button>' +
      '<span class="znName">' + esc(z.name) + '</span>';
    node_wire(cell, zid);
    host.appendChild(cell);
  });
  function node_wire(cell, zid) {
    cell.querySelector('.zone-node').addEventListener('click', function () {
      AudioFX.click();
      UI.openZone(zid);
    });
  }
};

/* Экран острова: большие карточки игр зоны (как в старой сетке) */
UI.openZone = function (zid) {
  var z = Core.ZONES[zid];
  if (!z) return;
  var games = GameRegistry.list().filter(function (g) { return g.id && Core.GAMES[g.id] && Core.GAMES[g.id].zone === zid; });
  var p = currentChild();
  var host = $('#zoneGrid');
  host.innerHTML = '';
  games.forEach(function (g, i) {
    var card = document.createElement('div');
    card.className = 'gcard'; card.setAttribute('role', 'button'); card.tabIndex = 0; card.dataset.game = g.id;
    card.style.setProperty('--ac', g.color);
    card.style.setProperty('--artbg', g.artBg);
    card.style.animationDelay = (0.06 * (i + 1)) + 's';
    var best = p ? (p.best[g.id] || 0) : 0;
    card.innerHTML = '<span class="playTag">▶ играть</span>' +
      '<button class="infoBtn" data-info="' + g.id + '" aria-label="Методика: ' + esc(g.name) + '">i</button>' +
      '<span class="gart">' + g.art() + '</span>' +
      '<span class="gbody"><h3>' + esc(g.name) + '</h3><p>' + esc(g.desc) + '</p>' +
      '<span class="gmeta"><span class="skill">' + esc(g.skill) + '</span>' +
      '<span class="best" data-best="' + g.id + '">' + [0, 1, 2].map(function (k) { return '<span class="' + (k < best ? 'lit' : '') + '">' + (k < best ? '★' : '☆') + '</span>'; }).join('') + '</span></span></span>';
    var play = function (e) { if (e.target.closest('.infoBtn')) return; AudioFX.click(); Screens.openGame(g.id); };
    card.addEventListener('click', play);
    card.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); play(e); } });
    card.querySelector('.infoBtn').addEventListener('click', function (e) {
      e.stopPropagation(); AudioFX.click();
      if (S().settings.access.pinHash && !(typeof Cabinet !== 'undefined' && Cabinet.unlocked)) { UI.pin.open(); return; }
      Screens.go('cabinet');
      setTimeout(function () { var el = $('#method-' + g.id); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 240);
    });
    host.appendChild(card);
  });
  var cover = $('#zoneCover');
  cover.style.setProperty('--zc', z.color);
  $('#zoneCoverTitle').innerHTML = z.emoji + ' Остров «' + esc(z.name) + '»';
  Screens.titles.zone = z.emoji + ' Остров «' + z.name + '»';
  /* биом острова: уникальный фон + стеклянные карточки + живые частицы (css/zones.css) */
  $('#screen-zone').className = 'screen theme-' + zid;
  UI.spawnZoneParticles(zid);
  Screens.go('zone');
};

/* частицы биома: 10–15 штук на острове, 6–7 в игре (меньше на touch) */
UI.spawnZoneParticles = function (zid, host, few) {
  var layer = host || document.querySelector('#screen-zone .bg-animation-layer');
  if (!layer) return;
  if (!few) layer.innerHTML = '';
  var coarse = matchMedia('(pointer: coarse)').matches;
  var N = few ? (coarse ? 4 : 7) : (coarse ? 8 : 13);
  var rnd = function (a, b) { return a + Adapters.random() * (b - a); };
  var span = function (cls, text) {
    var s = document.createElement('span');
    s.className = cls;
    if (text) s.textContent = text;
    s.style.left = rnd(2, 96) + '%';
    s.style.setProperty('--fs', Math.round(rnd(15, 27)) + 'px');
    s.style.setProperty('--dur', rnd(7, 14).toFixed(1) + 's');
    s.style.setProperty('--del', (-rnd(0, 12)).toFixed(1) + 's');
    s.setAttribute('aria-hidden', 'true');
    layer.appendChild(s);
    return s;
  };
  var i, s;
  if (zid === 'sounds') {
    var leaves = ['🍃', '🌿', '🪶'];
    for (i = 0; i < N; i++) span('pLeaf', leaves[i % leaves.length]);
  } else if (zid === 'rhythm') {
    var notes = ['♪', '♫', '♬'];
    for (i = 0; i < N; i++) span('pNote', notes[i % notes.length]);
  } else if (zid === 'breath') {
    for (i = 0; i < N; i++) span('pBubble');
  } else if (zid === 'logic') {
    for (i = 0; i < N; i++) {
      s = span('pStar', '✦');
      s.style.top = rnd(4, 88) + '%';
      s.style.setProperty('--dur', rnd(2.5, 5).toFixed(1) + 's');
    }
  } else if (zid === 'creativity') {
    var drops = ['🎨', '🖌️', '🌈', '✨'];
    for (i = 0; i < N; i++) {
      s = span('pStar', drops[i % drops.length]);
      s.style.top = rnd(4, 88) + '%';
      s.style.setProperty('--dur', rnd(3, 6).toFixed(1) + 's');
    }
  }
};

/* старое имя оставлено: renderGrid вызывается из boot/screens/cabinet */
UI.renderGrid = UI.renderMap;

/* «Заметка от специалиста» на главной: из профиля «Обо мне» (kesha_specialist) */
UI.renderSpecNote = function () {
  var box = $('#specNote');
  if (!box) return;
  var spec = {};
  try { spec = JSON.parse(Adapters.storage.get('kesha_specialist') || '{}') || {}; } catch (e) {}
  var s = S().settings.specialist;
  $('#specNoteAva').textContent = spec.photo || s.avatar || '👩‍⚕️';
  $('#specNoteName').textContent = spec.name || s.name || 'Специалист';
  $('#specNoteText').textContent = spec.quote || 'Привет! Я твой логопед. Занимайся понемногу каждый день — и речь зазвучит красиво!';
};

/* ==================== UI: session helpers ==================== */
UI.sessionElapsed = function () {
  var s = S().session; if (!s) return 0;
  var paused = s.pausedMs + (s.pausedAt ? Adapters.now() - s.pausedAt : 0);
  return Math.max(0, Math.floor((Adapters.now() - s.start - paused) / 1000));
};
UI.sessionFmt = function (sec) { var m = Math.floor(sec / 60), s2 = sec % 60; return m + ':' + String(s2).padStart(2, '0'); };
UI.startSession = function (pid) {
  Store.dispatch({ type: 'session/start', payload: pid });
  UI.refreshHeader();
  if (typeof Cabinet !== 'undefined' && Cabinet.renderAll) Cabinet.renderAll();
  if (typeof Recorder !== 'undefined') Recorder.start(pid); /* запись попыток для логопеда */
  UI.toast('Занятие началось: ' + childById(pid).name + ' ▶');
  AudioFX.success();
  KeshaVoice.say('session.start', { fallbackText: 'Занятие началось!' });
  praise('round', { text: 'Начинаем занятие!' });
};
UI.finishSession = function () {
  var s = S().session; if (!s) return;
  if (!s.entries.length) { UI.toast('Сначала сыграйте хотя бы в одну игру 🎮'); return; }
  var p = childById(s.pid), stars = Core.sessionStars(s);
  var paused = s.pausedMs + (s.pausedAt ? Adapters.now() - s.pausedAt : 0);
  var mins = Math.max(1, Math.round((Adapters.now() - s.start - paused) / 60000));
  UI.drawer.open('Завершить занятие', '<p class="lead">' + esc(p.name) + ' • ' + mins + ' мин • ' + s.entries.length + ' игр • ⭐ ' + stars + '</p>' +
    '<div class="detailList">' + s.entries.map(function (e) {
      return '<div class="detailItem"><h4>' + Core.GAMES[e.game].emoji + ' ' + Core.GAMES[e.game].name + '<span>' + '★'.repeat(e.stars) + '</span></h4><ul>' + e.info.map(function (i) { return '<li>' + esc(i) + '</li>'; }).join('') + '</ul></div>';
    }).join('') + '</div>' +
    '<div class="field"><label for="sessNote2">Заметка к занятию</label><textarea class="inp" id="sessNote2" placeholder="Что получилось, над чем работаем дома…">' + esc(s.note || '') + '</textarea></div>' +
    '<div class="dActions"><button class="btnP green" id="sessSave">💾 Сохранить в журнал</button><button class="btnG" id="sessBack">Отмена</button></div>',
    function () {
      $('#sessSave').addEventListener('click', function () {
        Store.dispatch({ type: 'session/finish', payload: $('#sessNote2').value.trim() });
        if (typeof Recorder !== 'undefined') Recorder.stop(); /* клип попытки уходит в Recorder.clips */
        UI.drawer.close(); UI.refreshHeader();
        if (typeof Cabinet !== 'undefined' && Cabinet.renderAll) Cabinet.renderAll();
        praise('perfect', { text: 'Молодец! Занятие окончено!' });
        KeshaVoice.say('session.end', { fallbackText: 'Занятие завершено. Молодец!' });
        Achievements.check({});
        /* вместо тоста — праздничная механика «Подарок за занятие» */
        UI.giftBox.open();
      });

      /* ==================== Подарок за занятие ==================== */
      UI.giftBox = {
        open: function () {
          var ov = document.getElementById('giftOverlay');
          ov.hidden = false;
          ov.innerHTML =
            '<div class="giftCard">' +
              '<div class="gKesha" aria-hidden="true">🦜</div>' +
              '<h2>Молодец! Занятие окончено.</h2>' +
              '<p class="gLead">Ты заработал подарок!</p>' +
              '<button class="btnP green" id="giftOpenBtn">🎁 Открыть подарок</button>' +
              '<div class="giftStage" hidden>' +
                '<div class="giftBoxArt" aria-hidden="true"><span class="gbBow"></span><span class="gbLid"></span><span class="gbBody"><i class="gbRibbon"></i></span></div>' +
                '<div class="gCandy" hidden>🍬</div>' +
                '<p class="gNote" hidden>Покажи этот экран маме — и она даст тебе настоящую конфетку!</p>' +
                '<button class="btnP gold" id="giftDoneBtn" hidden>Ура! 🎉</button>' +
              '</div>' +
            '</div>';
          $('#giftOpenBtn').addEventListener('click', function () { UI.giftBox.reveal(); });
          $('#giftDoneBtn').addEventListener('click', function () { UI.giftBox.close(); });
          AudioFX.success();
        },
        reveal: function () {
          var ov = document.getElementById('giftOverlay');
          $('#giftOpenBtn').style.display = 'none';
          ov.querySelector('.giftStage').hidden = false;
          var box = ov.querySelector('.giftBoxArt');
          box.classList.add('shaking'); /* коробка трясётся… */
          AudioFX.chime();
          setTimeout(function () {
            box.classList.remove('shaking');
            box.classList.add('opened');   /* крышка улетает, коробка «растворяется» */
            ov.querySelector('.gCandy').hidden = false;      /* конфетка выскакивает */
            ov.querySelector('.gNote').hidden = false;
            ov.querySelector('#giftDoneBtn').hidden = false;
            UI.confetti.rain(90);          /* взрыв конфетти */
            AudioFX.fanfare();
          }, 1000);
        },
        close: function () {
          var ov = document.getElementById('giftOverlay');
          ov.hidden = true; ov.innerHTML = '';
        }
      };
      $('#sessBack').addEventListener('click', function () { UI.drawer.close(); });
    });
};

```

## `js/ui/screens.js`

```javascript
/* js/ui/screens.js — механический сплит из app.js, секции: UI: result/pause/tutorial/onboarding + cabinet PIN + phone/QR + Breath pacer + Screens. Контракт: глобалы в window. */
'use strict';
/* ==================== UI: result overlay ==================== */
UI.result = {
  timers: [], replayFn: null,
  show: function (o) {
    this.hide(true); this.replayFn = o.replay;
    $('#resEmoji').textContent = o.emoji; $('#resTitle').textContent = o.title;
    var slots = $$('#resStars span'); slots.forEach(function (s) { s.classList.remove('lit'); });
    var box = $('#resLines'); box.innerHTML = '';
    o.lines.forEach(function (l) { var d = document.createElement('div'); d.textContent = l; box.appendChild(d); });
    if (S().session) { var d2 = document.createElement('div'); d2.className = 'log'; d2.textContent = '✅ Записано в занятие: ' + (childById(S().session.pid) || {}).name; box.appendChild(d2); }
    $('#result').hidden = false;
    praise('gameWin');
    if (o.stars >= 2) UI.confetti.rain();
    for (var i = 0; i < o.stars; i++) {
      (function (k) {
        UI.result.timers.push(setTimeout(function () {
          slots[k].classList.add('lit');
          AudioFX.note(880 + k * 220, { d: .3, v: .3, type: 'triangle' });
          UI.confetti.burst(innerWidth / 2 + (k - 1) * 60, innerHeight * .42, 16);
        }, 420 + k * 380));
      })(i);
    }
  },
  hide: function (silent) { this.timers.forEach(clearTimeout); this.timers = []; $('#result').hidden = true; if (!silent) AudioFX.click(); },
  isOpen: function () { return !$('#result').hidden; }
};
$('#resReplay').addEventListener('click', function () { var f = UI.result.replayFn; UI.result.hide(); if (f) f(); });
$('#resHub').addEventListener('click', function () { UI.result.hide(); Screens.go('hub'); });
$('#resCab').addEventListener('click', function () { UI.result.hide(); if (typeof Cabinet !== 'undefined') Cabinet.open(); else Screens.go('cabinet'); });

/* ==================== UI: pause overlay ==================== */
UI.pause = {
  open: function () {
    var g = GameRegistry[Screens.cur];
    if (!g || Screens.paused || UI.result.isOpen()) return;
    Screens.paused = true; $('#pause').hidden = false; UI.releaseWind();
    if (g.pause) g.pause();
    AudioFX.click();
    KeshaVoice.say('nav.pause', { fallbackText: 'Пауза. Отдохни немного.' });
  },
  close: function () {
    if (!Screens.paused) return;
    Screens.paused = false; $('#pause').hidden = true;
    var g = GameRegistry[Screens.cur]; if (g && g.resume) g.resume();
    AudioFX.click();
    KeshaVoice.say('nav.resume', { fallbackText: 'Продолжаем!' });
  },
  isOpen: function () { return !$('#pause').hidden; }
};
$('#pauseResume').addEventListener('click', function () { UI.pause.close(); });
$('#pauseRestart').addEventListener('click', function () { var g = GameRegistry[Screens.cur]; UI.pause.close(); if (g) g.restart(); });
$('#pauseExit').addEventListener('click', function () { UI.pause.close(); Screens.go('hub'); });
$$('.pauseBtn').forEach(function (b) { b.addEventListener('click', function () { UI.pause.open(); }); });

/* ==================== UI: game tutorial overlay ==================== */
UI.tutorial = {
  gameId: null, shownThisRun: {}, onDone: null,
  needed: function (gameId) {
    var mode = S().settings.tutorial, p = currentChild();
    if (mode === 'never') return false;
    if (mode === 'always') return true;
    if (p && (p.tutorialCounts[gameId] || 0) < 2) return true;
    return !this.shownThisRun[gameId];
  },
  open: function (gameId, onDone) {
    var g = GameRegistry[gameId];
    this.gameId = gameId; this.onDone = onDone; this.shownThisRun[gameId] = true;
    $('#tutTitle').textContent = g.emoji + ' ' + g.name;
    $('#tutText').textContent = Core.INTRO[gameId];
    $('#tutorial').hidden = false;
    var p = currentChild();
    if (p) Store.dispatch({ type: 'child/opened', payload: { pid: p.id, game: gameId } });
    this.speak();
    Achievements.check({});
  },
  speak: function () {
    var self = this, id = this.gameId;
    if (!id) return;
    KeshaVoice.say(id + '.intro', { fallbackText: Core.INTRO[id], onEnd: function () { self.markListened(); } });
  },
  markListened: function () {
    var p = currentChild(); if (!p || !this.gameId) return;
    Store.dispatch({ type: 'child/listened', payload: { pid: p.id, game: this.gameId } });
    Achievements.check({});
  },
  finish: function (readText) {
    if ($('#tutorial').hidden) return;
    if (readText) this.markListened();
    KeshaVoice.stop();
    $('#tutorial').hidden = true;
    var f = this.onDone; this.onDone = null; this.gameId = null;
    if (f) f();
  },
  isOpen: function () { return !$('#tutorial').hidden; }
};
$('#tutPlay').addEventListener('click', function () { UI.tutorial.finish(!KeshaVoice.isPlaying()); });
$('#tutSkip').addEventListener('click', function () { UI.tutorial.finish(false); });
$('#tutRepeat').addEventListener('click', function () { AudioFX.click(); UI.tutorial.speak(); });
$$('.introBtn').forEach(function (b) {
  b.addEventListener('click', function () {
    var id = b.dataset.game; AudioFX.click();
    UI.tutorial.open(id, function () { var g = GameRegistry[id]; if (g && g.resume) g.resume(); });
  });
});

/* ==================== UI: onboarding ==================== */
UI.onboard = {
  step: 0, name: '', avatar: '🦜', age: 5, sounds: [],
  open: function () {
    this.step = 0; this.name = ''; this.avatar = '🦜'; this.age = 5; this.sounds = [];
    $('#onboard').hidden = false; this.render();
    KeshaVoice.say('onboarding.step1', { fallbackText: 'Привет! Я Кеша. Как зовут ребёнка?' });
  },
  close: function () { $('#onboard').hidden = true; },
  isOpen: function () { return !$('#onboard').hidden; },
  create: function (name, avatar, age, sounds) {
    var p = Core.normalizeProfile({
      id: uid(), name: name, avatar: avatar, birthDate: isoDay(Adapters.now() - age * YEAR_MS),
      targetSounds: sounds || [], color: '#FF7A1A', createdAt: new Date().toISOString()
    }, Adapters.now());
    Store.dispatch({ type: 'child/add', payload: p });
    this.close(); UI.refreshHeader(); UI.renderGrid();
    if (typeof Cabinet !== 'undefined' && Cabinet.renderAll) Cabinet.renderAll();
    UI.confetti.rain(50);
    praise('perfect', { text: 'Добро пожаловать, ' + name + '!' });
    KeshaVoice.say('onboarding.done', { fallbackText: 'Готово! Давай играть.' });
  },
  render: function () {
    var self = this;
    $$('#obDots i').forEach(function (d, i) { d.classList.toggle('on', i <= self.step); });
    var b = $('#obBody');
    if (this.step === 0) {
      b.innerHTML = '<div style="font-size:52px">🦜</div><h2>Привет! Я Кеша</h2><p>Как зовут ребёнка, который будет играть?</p>' +
        '<div class="field"><input class="inp" id="obName" type="text" maxlength="20" placeholder="Имя ребёнка" value="' + esc(this.name) + '" style="text-align:center;font-size:18px"></div>' +
        '<p class="err" id="obErr"></p><div class="dActions" style="justify-content:center"><button class="btnP green" id="obNext">Дальше →</button><button class="btnG" id="obSkip">Пропустить</button></div>';
      setTimeout(function () { $('#obName').focus(); }, 120);
      $('#obName').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('#obNext').click(); });
      $('#obSkip').addEventListener('click', function () { self.create('Ребёнок 1', '🦜', 5, []); });
      $('#obNext').addEventListener('click', function () {
        var v = $('#obName').value.trim();
        if (v.length < 2) { $('#obErr').textContent = 'Введите имя (минимум 2 буквы)'; return; }
        self.name = v; self.step = 1; AudioFX.click(); self.render();
        KeshaVoice.say('onboarding.step2', { fallbackText: 'Выбери друга и возраст.' });
      });
    } else if (this.step === 1) {
      b.innerHTML = '<h2>Выбери друга для ' + esc(this.name) + '</h2><p>Аватар можно поменять позже в кабинете.</p>' +
        '<div class="pickRow" id="obAva">' + Core.AVATARS.map(function (a) { return '<button class="pick' + (a === self.avatar ? ' on' : '') + '" data-a="' + a + '">' + a + '</button>'; }).join('') + '</div>' +
        '<div class="dActions" style="justify-content:center;margin-top:16px"><button class="btnP green" id="obNext2">Дальше →</button></div>';
      $('#obAva').addEventListener('click', function (e) {
        var t = e.target.closest('[data-a]'); if (!t) return;
        self.avatar = t.dataset.a; $$('#obAva .pick').forEach(function (x) { x.classList.toggle('on', x === t); }); AudioFX.click();
      });
      $('#obNext2').addEventListener('click', function () { self.step = 2; AudioFX.click(); self.render(); });
    } else {
      b.innerHTML = '<h2>Возраст и звуки</h2><p>Возраст: <b id="obAgeVal">' + this.age + '</b> ' + plural(this.age, ['год', 'года', 'лет']) + '</p>' +
        '<div class="field"><input type="range" id="obAge" min="3" max="12" step="1" value="' + this.age + '" style="width:100%"></div>' +
        '<p>Целевые звуки (можно пропустить):</p><div class="pickRow" id="obSnd">' + Core.SOUNDS.map(function (s) { return '<button class="pickS' + (self.sounds.indexOf(s) >= 0 ? ' on' : '') + '" data-s="' + s + '">[' + s + ']</button>'; }).join('') + '</div>' +
        '<div class="dActions" style="justify-content:center;margin-top:16px"><button class="btnP" id="obGo">🎮 Начать играть</button></div>';
      $('#obAge').addEventListener('input', function (e) { self.age = +e.target.value; $('#obAgeVal').textContent = self.age; });
      $('#obSnd').addEventListener('click', function (e) {
        var t = e.target.closest('[data-s]'); if (!t) return;
        var s = t.dataset.s;
        self.sounds = self.sounds.indexOf(s) >= 0 ? self.sounds.filter(function (x) { return x !== s; }) : self.sounds.concat([s]);
        t.classList.toggle('on'); AudioFX.click();
      });
      $('#obGo').addEventListener('click', function () { self.create(self.name, self.avatar, self.age, self.sounds); });
    }
  }
};

/* ==================== UI: cabinet PIN ==================== */
UI.pin = {
  hash: function (pin) {
    var sub = Adapters.subtle();
    if (sub) return sub.digest('SHA-256', new TextEncoder().encode('kesha:' + pin)).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf), function (b) { return b.toString(16).padStart(2, '0'); }).join('');
    });
    var h = 2166136261, s = 'kesha:' + pin;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return Promise.resolve('fnv' + (h >>> 0).toString(16));
  },
  open: function () { $('#pin').hidden = false; $('#pinErr').textContent = ''; $('#pinInput').value = ''; setTimeout(function () { $('#pinInput').focus(); }, 120); },
  close: function () { $('#pin').hidden = true; },
  isOpen: function () { return !$('#pin').hidden; },
  try: function () {
    var v = $('#pinInput').value.trim();
    if (!/^\d{4}$/.test(v)) { $('#pinErr').textContent = 'Нужно 4 цифры'; return; }
    UI.pin.hash(v).then(function (h) {
      if (h === S().settings.access.pinHash) {
        if (typeof Cabinet !== 'undefined') { Cabinet.unlocked = true; Cabinet.idle = 0; }
        UI.pin.close(); AudioFX.success(); Screens.go('cabinet');
      } else { $('#pinErr').textContent = 'Неверный PIN'; AudioFX.wrong(); $('#pinInput').value = ''; $('#pinInput').focus(); }
    });
  }
};
$('#pinGo').addEventListener('click', function () { UI.pin.try(); });
$('#pinCancel').addEventListener('click', function () { UI.pin.close(); Screens.go('hub'); });
$('#pinInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') UI.pin.try(); });

/* ==================== UI: phone panel + local QR ==================== */
UI.phone = {
  qrDone: false,
  env: function () {
    var p = location.protocol, h = location.hostname;
    if (p === 'file:') return 'file';
    if (p === 'https:') return 'secure';
    if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(h)) return 'local';
    return 'insecure';
  },
  url: function () { return location.href.split('#')[0]; },
  drawQR: function () {
    var cv = $('#phQr'), note = $('#phQrNote');
    if (this.env() === 'file') { cv.hidden = true; note.textContent = 'QR появится после публикации по https-ссылке.'; return; }
    if (this.qrDone) return;
    var q = Core.QR.encode(this.url());
    if (!q) { cv.hidden = true; note.textContent = 'Ссылка слишком длинная для компактного QR — скопируй её кнопкой.'; return; }
    var quiet = 4, total = q.size + quiet * 2, css = cv.clientWidth || 210, dpr = Math.min(devicePixelRatio || 1, 3);
    var scale = Math.max(2, Math.floor(css * dpr / total));
    cv.width = cv.height = total * scale;
    var x = cv.getContext('2d');
    x.fillStyle = '#FFF6E3'; x.fillRect(0, 0, cv.width, cv.height); x.fillStyle = '#071E18';
    for (var r = 0; r < q.size; r++) for (var c = 0; c < q.size; c++) if (q.M[r][c]) x.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
    cv.hidden = false; this.qrDone = true;
    note.textContent = 'Кеша построил QR прямо в браузере 🦜 Наводи камеру — и игра откроется.';
  },
  render: function () {
    if ($('#phone').hidden) return;
    var env = this.env(), st = $('#phStatus');
    var map = {
      secure: ['ok', '✅', 'Ссылка работает на телефоне', 'Адрес защищённый (https) — микрофон разрешён.'],
      local: ['info', '🧪', 'Локальный адрес компьютера', 'Мама не откроет его со своего телефона. Опубликуй папку или открой по IP в своей Wi-Fi сети.'],
      insecure: ['warn', '⚠️', 'http:// — телефон не даст микрофон', 'Игры работают кнопкой «Ветер», но для дуновения нужен https.'],
      file: ['bad', '📁', 'Файл открыт с диска', 'Так всё работает локально. Чтобы отправить маме — опубликуй папку.']
    }[env];
    st.className = 'phStatus ' + map[0];
    st.innerHTML = '<b>' + map[1] + '</b><div><strong>' + map[2] + '</strong><br>' + map[3] + '</div>';
    $('#phUrl').value = env === 'file' ? '(локальный файл)' : this.url();
    $('#phPublish').hidden = env === 'secure';
    this.drawQR();
  },
  open: function () {
    AudioFX.click(); $('#phone').hidden = false; this.render();
    var g = GameRegistry[Screens.cur]; if (g && g.pause) g.pause();
  },
  close: function () {
    if ($('#phone').hidden) return;
    $('#phone').hidden = true; AudioFX.click();
    var g = GameRegistry[Screens.cur]; if (g && g.resume && !Screens.paused) g.resume();
  },
  isOpen: function () { return !$('#phone').hidden; }
};
$('#btnPhone').addEventListener('click', function () { UI.phone.open(); });
$('#heroPhone').addEventListener('click', function () { UI.phone.open(); });
$('#cabPhone').addEventListener('click', function () { UI.phone.open(); });
$('#phClose').addEventListener('click', function () { UI.phone.close(); });
$('#phone').addEventListener('click', function (e) { if (e.target.id === 'phone') UI.phone.close(); });
$('#phCopy').addEventListener('click', function () {
  var txt = $('#phUrl').value;
  var done = function () { AudioFX.chime(); UI.toast('Ссылка скопирована 📋'); };
  var fallback = function () {
    var i = $('#phUrl'); i.removeAttribute('readonly'); i.select(); i.setSelectionRange(0, 999);
    try { document.execCommand('copy'); } catch (e) {}
    i.setAttribute('readonly', ''); done();
  };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, fallback);
  else fallback();
});
$('#phShare').addEventListener('click', function () {
  if (navigator.share && UI.phone.env() !== 'file') {
    navigator.share({ title: 'Игры Попугая', text: 'Логопедические игры — открой на телефоне 🦜', url: UI.phone.url() })
      .then(function () { UI.toast('Отправлено 📤'); })
      .catch(function (e) { if (e && e.name !== 'AbortError') $('#phCopy').click(); });
  } else $('#phCopy').click();
});

/* ==================== Breath pacer + fallback wind ==================== */
var Breath = {
  on: S().settings.pacer, t: 0, exhales: 0, blowing: 0, rest: 0,
  toggle: function () {
    this.on = !this.on;
    Store.dispatch({ type: 'settings/patch', payload: { pacer: this.on } });
    $$('.pacerBtn').forEach(function (b) { b.classList.toggle('on', Breath.on); });
    $('#shipPacer').hidden = !this.on; $('#balPacer').hidden = !this.on;
    UI.toast(this.on ? 'Подсказка дыхания включена 🫁' : 'Подсказка дыхания выключена');
  },
  reset: function () { this.exhales = 0; this.blowing = 0; this.rest = 0; this.hideRest(); },
  hideRest: function () { $$('.restBanner').forEach(function (e) { e.remove(); }); },
  update: function (dt, wind, active) {
    if (!active) return;
    this.t += dt;
    if (this.rest > 0) {
      this.rest -= dt;
      var b = $('.restBanner');
      if (b) b.querySelector('b').textContent = Math.ceil(Math.max(0, this.rest)) + ' с';
      if (this.rest <= 0) { this.hideRest(); this.exhales = 0; UI.toast('Отдохнули — продолжаем! 🪶'); }
      return;
    }
    if (wind > .32) this.blowing += dt;
    else if (this.blowing > .55) {
      this.blowing = 0; this.exhales++;
      if (this.exhales >= 6) {
        this.rest = 10;
        var stage = Screens.cur === 'ship' ? $('#shipStage') : $('#balStage');
        var d = document.createElement('div'); d.className = 'restBanner'; d.innerHTML = '🌿 Отдохни, подыши носом<b>10 с</b>';
        stage.appendChild(d); AudioFX.chime();
      }
    } else this.blowing = 0;
    if (this.on) {
      var cyc = this.t % 8.5, ph = cyc < 2.5 ? 'in' : cyc < 7 ? 'out' : 'rest';
      var k = ph === 'in' ? cyc / 2.5 : ph === 'out' ? 1 - (cyc - 2.5) / 4.5 * .75 : .25;
      $$('.pacer').forEach(function (p) {
        p.classList.toggle('in', ph === 'in'); p.classList.toggle('rest', ph === 'rest');
        p.querySelector('.core').style.transform = 'scale(' + (.55 + k * 1.05) + ')';
        p.querySelector('span').textContent = ph === 'in' ? 'Вдох носом 👃' : ph === 'out' ? 'Дуй-й-й 🌬️' : 'Пауза 🌿';
      });
    }
  }
};
var Input = { held: false, wind: 0, update: function (dt) { this.wind += ((this.held ? 1 : 0) - this.wind) * (1 - Math.exp(-dt * 8)); } };
UI.releaseWind = function () { Input.held = false; $$('.windBtn').forEach(function (b) { b.classList.remove('blowing'); }); };
$$('.windBtn').forEach(function (b) {
  b.addEventListener('pointerdown', function (e) { e.preventDefault(); Input.held = true; b.classList.add('blowing'); try { b.setPointerCapture(e.pointerId); } catch (err) {} });
  b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
});
window.addEventListener('pointerup', UI.releaseWind);
window.addEventListener('pointercancel', UI.releaseWind);
window.addEventListener('blur', UI.releaseWind);
document.addEventListener('visibilitychange', function () {
  UI.releaseWind();
  if (AudioFX.ctx) { if (document.hidden) AudioFX.ctx.suspend(); else AudioFX.ctx.resume(); }
});

/* ==================== Screens ==================== */
var Screens = {
  cur: null, paused: false, _t: null, _prev: null,
  titles: { cabinet: 'Кабинет специалиста', profile: 'Профиль ребёнка' },
  /* тема биома на body: игра наследует свой остров, не-игровые экраны сбрасывают */
  syncGameTheme: function (id) {
    var b = document.body;
    ['breath', 'sounds', 'rhythm', 'logic', 'creativity'].forEach(function (z) { b.classList.remove('theme-' + z); });
    var old = document.getElementById('gameParticles');
    if (old) old.remove();
    if (id && Core.GAMES[id] && Core.GAMES[id].zone) {
      var z = Core.GAMES[id].zone;
      b.classList.add('theme-' + z);
      /* немного частиц и в игре (css/zones.css) */
      var bgLayer = document.getElementById('bg');
      if (bgLayer && typeof UI.spawnZoneParticles !== 'undefined') {
        var pl = document.createElement('div');
        pl.className = 'bg-animation-layer game-particles';
        pl.id = 'gameParticles';
        pl.setAttribute('aria-hidden', 'true');
        bgLayer.appendChild(pl);
        UI.spawnZoneParticles(z, pl, true);
      }
    }
  },
  flush: function () {
    if (this._t) { clearTimeout(this._t); this._t = null; }
    if (this._prev) { this._prev.hidden = true; this._prev.classList.remove('leaving'); this._prev = null; }
  },
  go: function (id) {
    if (this.cur === id) return;
    this.flush();
    var prevId = this.cur, prevEl = prevId ? $('#screen-' + prevId) : null;
    var prevGame = GameRegistry[prevId];
    if (prevGame && prevGame.cleanup) prevGame.cleanup();
    KeshaVoice.stop();
    this.paused = false; $('#pause').hidden = true;
    UI.drawer.close(); UI.phone.close(); UI.tutorial.finish(false);
    Breath.hideRest(); UI.praise.hide();
    UI.result.hide(); /* оверлей результата не должен перекрывать следующий экран */
    this.cur = id;
    var hub = id === 'hub';
    $('#btnBack').hidden = hub;
    $('#hubNav').style.display = hub ? '' : 'none';
    $('#logoBtn').style.display = hub ? '' : 'none';
    $('#hdrTitle').hidden = hub;
    $('#hdrTitle').textContent = this.titles[id] || (GameRegistry[id] ? GameRegistry[id].name : '');
    $('#kidFab').style.display = id === 'cabinet' ? '' : 'none';
    var self = this;
    function showNew() {
      $$('.screen').forEach(function (s) { s.hidden = true; s.classList.remove('leaving'); });
      $('#screen-' + id).hidden = false;
      window.scrollTo(0, 0);
      self.syncGameTheme(id); /* биом острова тянется в игру (css/zones.css) */
      if (id === 'cabinet' && typeof Cabinet !== 'undefined') Cabinet.renderAll();
      if (id === 'profile' && typeof UI.profile !== 'undefined') UI.profile.render();
      if (id === 'hub') { UI.refreshHeader(); UI.renderGrid(); }
      var g = GameRegistry[id]; if (g && g.resize) g.resize();
      self._prev = null; self._t = null;
      UI.measureDock();
    }
    if (prevEl && !reducedMotion()) { prevEl.classList.add('leaving'); this._prev = prevEl; this._t = setTimeout(showNew, 140); }
    else showNew();
  },
  openGame: function (id) {
    var g = GameRegistry[id]; if (!g) return;
    var self = this;
    var begin = function () {
      self.go(id);
      setTimeout(function () { g.start(); UI.measureDock(); }, self._t ? 160 : 0);
    };
    if (UI.tutorial.needed(id)) UI.tutorial.open(id, begin);
    else {
      var p = currentChild();
      if (p) Store.dispatch({ type: 'child/opened', payload: { pid: p.id, game: id } });
      Achievements.check({});
      begin();
    }
  }
};

```

## `js/ui/cabinet.js`

```javascript
/* js/ui/cabinet.js — механический сплит из app.js, секции: Cabinet: 9 tabs + settings application + mic UI. Контракт: глобалы в window. */
'use strict';
/* ==================== Cabinet: 9 tabs ==================== */
var Cabinet = {
  unlocked: false, idle: 0, weekOffset: 0, reminderShown: false,
  filters: { q: '', pid: 'all', sort: 'date-desc', games: [], from: '', to: '', stars: 0 },
  prog: { pid: 'all', metric: 'stars', period: '30' },

  open: function () {
    if (S().settings.access.pinHash && !this.unlocked) { UI.pin.open(); return; }
    Screens.go('cabinet');
    KeshaVoice.say('nav.cabinet', { fallbackText: 'Открываю кабинет специалиста.' });
  },
  renderAll: function () {
    this.renderSession(); this.renderRecent(); this.renderSchedule(); this.renderKids();
    this.renderJournal(); this.renderProgress(); this.renderGoals(); this.renderAchievements();
    this.renderSettings(); this.renderMethod(); this.renderAboutMe(); this.reminder();
  },
  /* вкладка «Обо мне»: профиль специалиста (отдельный ключ localStorage, не в БД детей) */
  renderAboutMe: function () {
    var host = $('#aboutMeForm');
    if (!host) return;
    var data = {};
    try { data = JSON.parse(Adapters.storage.get('kesha_specialist') || '{}') || {}; } catch (e) {}
    host.innerHTML =
      '<div class="formSection" style="background:#fff;">' +
        '<label>ФИО</label><input class="inp" id="specName" value="' + esc(data.name || '') + '" placeholder="Иванова Мария">' +
        '<label style="margin-top:12px">Образование</label><input class="inp" id="specEdu" value="' + esc(data.edu || '') + '" placeholder="МГПУ, дефектолог">' +
        '<label style="margin-top:12px">Стаж (лет)</label><input class="inp" id="specExp" type="number" min="0" value="' + esc(data.exp || '') + '" placeholder="10">' +
        '<label style="margin-top:12px">О себе</label><textarea class="inp" id="specQuote" rows="3" placeholder="Помогаю детям говорить красиво!">' + esc(data.quote || '') + '</textarea>' +
        '<button class="btnP green" style="margin-top:14px" id="saveSpec">💾 Сохранить</button>' +
      '</div>';
    $('#saveSpec').addEventListener('click', function () {
      Adapters.storage.set('kesha_specialist', JSON.stringify({
        name: $('#specName').value.trim(), edu: $('#specEdu').value.trim(),
        exp: $('#specExp').value.trim(), quote: $('#specQuote').value.trim()
      }));
      Toast.reward('Профиль специалиста сохранён', '👩‍⚕️'); AudioFX.success();
    });
  },
  reminder: function () {
    if (this.reminderShown) return;
    var today = isoDay(Adapters.now()), self = this;
    var ap = S().schedule.filter(function (a) { return a.date === today && !a.done; })
      .sort(function (a, b) { return a.start.localeCompare(b.start); })[0];
    if (!ap) return;
    this.reminderShown = true;
    var p = childById(ap.pid) || { name: 'ребёнка' };
    UI.toast('Сегодня занятие у ' + p.name + ' в ' + ap.start, {
      label: 'Открыть', fn: function () { self.weekOffset = 0; self.renderSchedule(); $('#cab-schedule').scrollIntoView({ behavior: 'smooth' }); }
    });
  },

  /* ---- tab 1: session ---- */
  renderSession: function () {
    var host = $('#sessionPanel'), st = S(), s = st.session, self = this;
    if (!st.profiles.length) { host.innerHTML = '<div class="sessMeta">Сначала добавьте ребёнка во вкладке «Дети» 👧</div>'; return; }
    if (!s) {
      host.innerHTML = '<div class="sessGrid"><div style="flex:1 1 250px"><div style="font-family:var(--disp);font-size:19px;margin-bottom:6px">Занятие не идёт</div>' +
        '<div class="sessMeta">Выберите ребёнка — результаты игр попадут в журнал автоматически.</div></div>' +
        '<select class="inp" id="sessPick" aria-label="Ребёнок">' + st.profiles.map(function (p) {
          return '<option value="' + p.id + '"' + (p.id === st.currentPid ? ' selected' : '') + '>' + esc(p.avatar + ' ' + p.name) + '</option>';
        }).join('') + '</select><button class="btnP green" id="sessStart">▶ Новая сессия</button></div>';
      $('#sessStart').addEventListener('click', function () { UI.startSession($('#sessPick').value); });
      return;
    }
    var p = childById(s.pid), stars = Core.sessionStars(s), age = Core.ageFromBirth(p.birthDate, 5, Adapters.now());
    host.innerHTML = '<div class="sessGrid"><div><div class="sessTimer" id="sessTimerLive">' + UI.sessionFmt(UI.sessionElapsed()) + '</div>' +
      '<div class="sessMeta">' + (s.pausedAt ? 'на паузе ⏸' : 'идёт занятие') + '</div></div>' +
      '<div style="flex:1 1 220px"><div style="font-family:var(--disp);font-size:19px">' + esc(p.avatar + ' ' + p.name) + ', ' + age + ' ' + plural(age, ['год', 'года', 'лет']) + '</div>' +
      '<div class="sessMeta">Игр: ' + s.entries.length + ' • ⭐ ' + stars + ' • похвал: ' + (p.praises || 0) + '</div>' +
      '<div class="sessEntries">' + (s.entries.length ? s.entries.map(function (e) {
        return '<span class="entryPill">' + Core.GAMES[e.game].emoji + ' ' + Core.GAMES[e.game].name + ' <b>' + '★'.repeat(e.stars) + '</b></span>';
      }).join('') : '<span class="sessMeta">Пока пусто — сыграйте в игру 🎮</span>') + '</div></div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
      '<button class="btnG small" id="sessPause">' + (s.pausedAt ? '▶ Продолжить' : '⏸ Пауза занятия') + '</button>' +
      '<button class="btnP green small" id="sessFinish">✅ Завершить</button>' +
      '<button class="btnG danger small" id="sessCancel">Отменить</button></div>' +
      '<div class="field sessNote"><label for="sessNote">📝 Заметка к сессии</label><textarea class="inp" id="sessNote" placeholder="Наблюдения по ходу занятия…">' + esc(s.note || '') + '</textarea></div></div>';
    $('#sessPause').addEventListener('click', function () {
      Store.dispatch({ type: 'session/pause' });
      UI.refreshHeader(); self.renderSession();
      UI.toast(S().session.pausedAt ? 'Занятие на паузе ⏸' : 'Занятие продолжается ▶');
    });
    $('#sessFinish').addEventListener('click', function () { UI.finishSession(); });
    $('#sessNote').addEventListener('input', function (e) { Store.dispatch({ type: 'session/note', payload: e.target.value }); });
    var armed = false;
    $('#sessCancel').addEventListener('click', function (e) {
      if (!armed) { armed = true; e.target.textContent = 'Точно отменить?'; setTimeout(function () { armed = false; var b = $('#sessCancel'); if (b) b.textContent = 'Отменить'; }, 3000); }
      else { Store.dispatch({ type: 'session/cancel' }); UI.refreshHeader(); self.renderAll(); UI.toast('Занятие отменено'); }
    });
  },
  renderRecent: function () {
    var host = $('#recentSessions'), self = this;
    var list = S().sessions.slice().sort(function (a, b) { return new Date(b.date) - new Date(a.date); }).slice(0, 3);
    if (!list.length) { host.innerHTML = ''; return; }
    host.innerHTML = '<div style="width:100%;font-family:var(--disp);font-size:15px;color:var(--text)">Последние 3 занятия</div>' +
      list.map(function (s) {
        var p = childById(s.pid) || { name: '—', avatar: '❔' };
        return '<div class="recentCard"><h4>' + p.avatar + ' ' + esc(p.name) + ' • ' + new Date(s.date).toLocaleDateString('ru-RU') + '</h4>' +
          '<p>' + s.minutes + ' мин • ⭐ ' + Core.sessionStars(s) + ' • ' + s.entries.length + ' игр<br>' + esc((s.note || '').slice(0, 70) || 'Без заметки') + '</p>' +
          '<button class="btnG small" data-open="' + s.id + '">Открыть</button></div>';
      }).join('');
    host.querySelectorAll('[data-open]').forEach(function (b) {
      b.addEventListener('click', function () { self.sessionDetail(S().sessions.filter(function (x) { return x.id === b.dataset.open; })[0]); });
    });
  },

  /* ---- tab 2: schedule ---- */
  weekStart: function (offset) {
    var d = new Date(); d.setHours(0, 0, 0, 0);
    var wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd + offset * 7);
    return d;
  },
  renderSchedule: function () {
    var ws = this.weekStart(this.weekOffset), days = [], i, self = this;
    for (i = 0; i < 7; i++) { var d = new Date(ws); d.setDate(ws.getDate() + i); days.push(d); }
    $('#schedLabel').textContent = days[0].toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' }) + ' — ' + days[6].toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' });
    var today = isoDay(Adapters.now()), grid = $('#schedGrid');
    grid.innerHTML = '<div class="hh"></div>' + days.map(function (d) {
      return '<div class="hh' + (isoDay(d) === today ? ' today' : '') + '">' + d.toLocaleDateString('ru-RU', { weekday: 'short' }) + '<br>' + d.getDate() + '</div>';
    }).join('');
    for (var h = 9; h < 18; h++) {
      for (var m = 0; m < 60; m += 30) {
        var start = String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
        grid.insertAdjacentHTML('beforeend', '<div class="tt">' + start + '</div>');
        days.forEach(function (d) {
          var iso = isoDay(d);
          var ap = S().schedule.filter(function (a) { return a.date === iso && a.start === start; })[0];
          var b = document.createElement('button');
          b.className = 'slot' + (ap ? ' busy' : '') + (ap && ap.done ? ' done' : '');
          if (ap) {
            var p = childById(ap.pid) || { name: '?', avatar: '❔', color: '#0E7DC2' };
            b.style.setProperty('--kc', p.color);
            b.innerHTML = '<span>' + p.avatar + ' ' + esc(p.name) + '</span><span>' + ap.duration + 'м' + (ap.done ? ' ✅' : '') + '</span>';
            b.addEventListener('click', function () { self.appointmentDrawer(ap); });
          } else {
            b.textContent = '＋';
            b.addEventListener('click', function () { self.appointmentDrawer(null, iso, start); });
          }
          grid.appendChild(b);
        });
      }
    }
    var list = $('#schedList'); list.innerHTML = '';
    days.forEach(function (d) {
      var iso = isoDay(d), items = S().schedule.filter(function (a) { return a.date === iso; }).sort(function (a, b) { return a.start.localeCompare(b.start); });
      var card = document.createElement('div'); card.className = 'schedDay';
      card.innerHTML = '<h4>' + d.toLocaleDateString('ru-RU', { weekday: 'long', day: '2-digit', month: 'long' }) + (iso === today ? ' • сегодня' : '') + '</h4>' +
        (items.length ? items.map(function (a) {
          var p = childById(a.pid) || { name: '?', avatar: '❔', color: '#0E7DC2' };
          return '<div class="schedItem" style="--kc:' + p.color + '"><b>' + a.start + '</b> ' + p.avatar + ' ' + esc(p.name) + ' • ' + a.duration + ' мин ' + (a.done ? '✅' : '') +
            '<button class="btnG small" data-ap="' + a.id + '" style="margin-left:auto">Открыть</button></div>';
        }).join('') : '<div class="sessMeta">Записей нет</div>') +
        '<button class="btnG small" data-add="' + iso + '" style="margin-top:8px">＋ Записать</button>';
      list.appendChild(card);
    });
    list.querySelectorAll('[data-ap]').forEach(function (b) {
      b.addEventListener('click', function () { self.appointmentDrawer(S().schedule.filter(function (a) { return a.id === b.dataset.ap; })[0]); });
    });
    list.querySelectorAll('[data-add]').forEach(function (b) {
      b.addEventListener('click', function () { self.appointmentDrawer(null, b.dataset.add, '10:00'); });
    });
  },
  appointmentDrawer: function (ap, date, start) {
    var st = S(), self = this;
    if (!st.profiles.length) { UI.toast('Сначала добавьте ребёнка 👧'); return; }
    var isNew = !ap;
    var data = ap ? Object.assign({}, ap) : { pid: st.currentPid || st.profiles[0].id, date: date || isoDay(Adapters.now()), start: start || '10:00', duration: 30, note: '', done: false };
    var times = '';
    for (var h = 9; h < 18; h++) for (var m = 0; m < 60; m += 30) {
      var t = String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
      times += '<option' + (t === data.start ? ' selected' : '') + '>' + t + '</option>';
    }
    UI.drawer.open(isNew ? 'Записать ребёнка' : 'Запись занятия',
      '<p class="lead">Расписание хранится локально. Отметка «проведено» создаёт запись в журнале.</p>' +
      '<div class="field"><label for="apPid">Ребёнок</label><select class="inp" id="apPid">' + st.profiles.map(function (p) {
        return '<option value="' + p.id + '"' + (p.id === data.pid ? ' selected' : '') + '>' + esc(p.avatar + ' ' + p.name) + '</option>';
      }).join('') + '</select></div>' +
      '<div class="field"><label for="apDate">Дата</label><input class="inp" id="apDate" type="date" value="' + data.date + '"></div>' +
      '<div class="field"><label for="apStart">Время</label><select class="inp" id="apStart">' + times + '</select></div>' +
      '<div class="field"><label for="apDur">Длительность: <span id="apDurVal">' + data.duration + '</span> мин</label><input type="range" id="apDur" min="15" max="90" step="15" value="' + data.duration + '" style="width:100%"></div>' +
      '<div class="field"><label for="apNote">Заметка</label><textarea class="inp" id="apNote" placeholder="Тема занятия…">' + esc(data.note) + '</textarea></div>' +
      '<div class="dActions"><button class="btnP green" id="apSave">💾 Сохранить</button>' +
      (isNew ? '' : '<button class="btnP sky" id="apDone">✅ Проведено</button><button class="btnG danger" id="apDel">🗑 Удалить</button>') +
      '<button class="btnG" id="apCancel">Отмена</button></div>',
      function () {
        $('#apDur').addEventListener('input', function (e) { $('#apDurVal').textContent = e.target.value; });
        $('#apCancel').addEventListener('click', function () { UI.drawer.close(); });
        $('#apSave').addEventListener('click', function () {
          var rec = { pid: $('#apPid').value, date: $('#apDate').value, start: $('#apStart').value, duration: +$('#apDur').value, note: $('#apNote').value.trim(), done: data.done };
          if (isNew) Store.dispatch({ type: 'schedule/add', payload: Object.assign({ id: uid() }, rec) });
          else Store.dispatch({ type: 'schedule/update', payload: { id: ap.id, patch: rec } });
          UI.drawer.close(); self.renderSchedule(); AudioFX.success(); UI.toast('Запись сохранена 🗓');
        });
        if (!isNew) {
          $('#apDone').addEventListener('click', function () {
            Store.dispatch({ type: 'schedule/update', payload: { id: ap.id, patch: { done: true } } });
            Store.dispatch({ type: 'sessions/add', payload: { id: uid(), pid: ap.pid, date: new Date(ap.date + 'T' + ap.start + ':00').toISOString(), minutes: ap.duration, entries: [], note: ap.note || 'Занятие по расписанию' } });
            UI.drawer.close(); self.renderAll();
            UI.toast('Отмечено проведённым ✅ Запись добавлена в журнал');
            praise('round', { text: 'Занятие проведено!' });
          });
          $('#apDel').addEventListener('click', function () {
            var i = S().schedule.indexOf(ap);
            Store.dispatch({ type: 'schedule/remove', payload: ap.id });
            UI.drawer.close(); self.renderSchedule();
            UI.toast('Запись удалена', { label: 'Отменить', fn: function () { Store.dispatch({ type: 'schedule/restore', payload: { index: i, item: ap } }); self.renderSchedule(); UI.toast('Восстановлено ✅'); } });
          });
        }
      });
  },

  /* ---- tab 3: kids ---- */
  renderKids: function () {
    var grid = $('#kidGrid'), st = S(), self = this, now = Adapters.now();
    grid.innerHTML = '';
    st.profiles.forEach(function (p, idx) {
      var age = Core.ageFromBirth(p.birthDate, 5, now);
      var days = Core.lastVisitDays(st, p.id, now);
      var last = days === null ? 'ещё не занимался(ась)' : days === 1 ? 'был(а) вчера' : 'был(а) ' + days + ' ' + plural(days, ['день', 'дня', 'дней']) + ' назад';
      var d = document.createElement('div');
      d.className = 'kidCard' + (p.id === st.currentPid ? ' current' : '');
      d.style.setProperty('--kc', p.color); d.style.animationDelay = (idx * .04) + 's';
      d.innerHTML =
        '<div class="kidTop">' +
          '<div class="kidAva">' + p.avatar + '</div>' +
          '<div class="kidInfo">' +
            '<h3>' + esc(p.name) + '</h3>' +
            '<span>' + age + ' ' + plural(age, ['год', 'года', 'лет']) + '</span>' +
            '<div class="kidStatus">' + (days === 0 ? '🟢 Был(а) сегодня' : '🕐 ' + last) + '</div>' +
          '</div>' +
          '<button class="iconSm" data-act="edit" aria-label="Редактировать">✏️</button>' +
        '</div>' +
        '<div class="kidStatsRow">' +
          '<div class="statBlock"><b>⭐ ' + Core.bankTotal(p) + '</b><small>звёзд</small></div>' +
          '<div class="statBlock"><b>🔥 ' + ((p.daily && p.daily.current) || 0) + '</b><small>серия</small></div>' +
        '</div>' +
        '<div class="kidTags">' +
          (p.targetSounds.length ? p.targetSounds.map(function (s) { return '<span class="tag">[' + esc(s) + ']</span>'; }).join('') : '<span class="tag muted">Звуки не выбраны</span>') +
        '</div>' +
        '<div class="kidActions">' +
          '<button class="btnP green full" data-act="session">▶ Начать занятие</button>' +
        '</div>';
      d.querySelector('[data-act=session]').addEventListener('click', function () {
        if (S().session) { UI.toast('Сначала завершите текущее занятие ⏱'); return; }
        self.switchChild(p, function () { UI.startSession(p.id); });
      });
      d.querySelector('[data-act=edit]').addEventListener('click', function () { self.profileForm(p); });
      grid.appendChild(d);
    });
    var add = document.createElement('button'); add.className = 'addCard'; add.innerHTML = '<b>＋</b>Добавить ребёнка';
    add.addEventListener('click', function () { self.profileForm(null); });
    grid.appendChild(add);
  },
  switchChild: function (p, after) {
    if (S().currentPid === p.id) { if (after) after(); return; }
    var targets = [$('#gameGrid'), $('#kidGrid'), $('#shelfRow'), $('#childChip')], self = this;
    targets.forEach(function (t) { if (t) t.classList.add('switching'); });
    setTimeout(function () {
      Store.dispatch({ type: 'child/select', payload: p.id });
      UI.refreshHeader(); UI.renderGrid(); self.renderAll();
      targets.forEach(function (t) { if (t) t.classList.remove('switching'); });
      AudioFX.chime(); UI.toast('Играем за ' + p.name);
      KeshaVoice.say('welcome.back', { fallbackText: 'Привет, ' + p.name + '!' });
      praise('round', { text: 'Привет, ' + p.name + '!' });
      if (after) after();
    }, 200);
  },
  profileForm: function (p) {
    var isNew = !p, self = this, now = Adapters.now();
    var data = p ? Object.assign({}, p, { targetSounds: p.targetSounds.slice() })
      : { name: '', birthDate: '', avatar: '🦜', targetSounds: [], specialistNote: '', homework: '', favoriteReward: null, color: '#FF7A1A' };
    if (!data.birthDate && p) data.birthDate = isoDay(now - Core.ageFromBirth(null, 5, now) * YEAR_MS);
    UI.drawer.open(isNew ? 'Новый ребёнок' : 'Профиль: ' + p.name,
      '<p class="lead">Данные хранятся только в этом браузере.</p>' +
      '<div class="field"><label for="pName">Имя *</label><input class="inp" id="pName" type="text" maxlength="20" value="' + esc(data.name) + '" placeholder="Например, Мила"></div>' +
      '<div class="field"><label for="pBirth">Дата рождения → возраст: <span id="pAgeVal">' + (data.birthDate ? Core.ageFromBirth(data.birthDate, 5, now) : '—') + '</span></label><input class="inp" id="pBirth" type="date" max="' + isoDay(now) + '" value="' + esc(data.birthDate || '') + '"></div>' +
      '<div class="field"><label>Аватар (16 вариантов)</label><div class="pickRow" id="pAva">' + Core.AVATARS.map(function (a) { return '<button class="pick' + (a === data.avatar ? ' on' : '') + '" data-a="' + a + '">' + a + '</button>'; }).join('') + '</div></div>' +
      '<div class="field"><label>Цвет карточки</label><div class="pickRow" id="pColor">' + Core.COLORS.map(function (c) { return '<button class="pick' + (c === data.color ? ' on' : '') + '" data-c="' + c + '" style="background:' + c + '" aria-label="цвет ' + c + '"></button>'; }).join('') + '</div></div>' +
      '<div class="field"><label>Целевые звуки</label><div class="pickRow" id="pSnd"></div>' +
      '<div id="pCustomWrap" hidden style="margin-top:8px;display:flex;gap:8px"><input class="inp" id="pCustom" type="text" maxlength="3" placeholder="свой звук" style="flex:1"><button class="btnP small" id="pCustomAdd">＋</button></div></div>' +
      '<div class="field"><label for="pHw">📝 Домашнее задание</label><textarea class="inp" id="pHw" maxlength="240" placeholder="Что делать дома между занятиями…">' + esc(data.homework || '') + '</textarea></div>' +
      '<div class="field"><label>Любимая награда 👑</label><div class="pickRow" id="pFav">' + Achievements.catalog.map(function (a) { return '<button class="pick' + (a.id === data.favoriteReward ? ' on' : '') + '" data-f="' + a.id + '" title="' + esc(a.name) + '">' + a.emoji + '</button>'; }).join('') + '</div></div>' +
      '<div class="field"><label for="pNote">Заметка специалиста</label><textarea class="inp" id="pNote" maxlength="240" placeholder="Над чем работаем, что хвалить…">' + esc(data.specialistNote) + '</textarea></div>' +
      '<p class="err" id="pErr"></p>' +
      '<div class="dActions"><button class="btnP" id="pSave">💾 Сохранить</button>' +
      (isNew ? '' : '<button class="btnP berry" id="pGift">🎁 Подарить достижение</button><button class="btnG" id="pExport">📦 Экспорт профиля</button><button class="btnG danger" id="pDel">🗑 Удалить</button>') +
      '<button class="btnG" id="pCancel">Отмена</button></div>',
      function () {
        var avatar = data.avatar, color = data.color, fav = data.favoriteReward, sounds = data.targetSounds.slice();
        function renderSnd() {
          var box = $('#pSnd'); box.innerHTML = '';
          Core.SOUNDS.concat(sounds.filter(function (s) { return Core.SOUNDS.indexOf(s) < 0; })).forEach(function (s) {
            var b = document.createElement('button');
            b.className = 'pickS' + (sounds.indexOf(s) >= 0 ? ' on' : ''); b.textContent = '[' + s + ']';
            b.addEventListener('click', function () {
              sounds = sounds.indexOf(s) >= 0 ? sounds.filter(function (x) { return x !== s; }) : sounds.concat([s]);
              AudioFX.click(); renderSnd();
            });
            box.appendChild(b);
          });
          var add = document.createElement('button'); add.className = 'pickS add'; add.textContent = '＋ свой';
          add.addEventListener('click', function () { $('#pCustomWrap').hidden = false; $('#pCustom').focus(); });
          box.appendChild(add);
        }
        renderSnd();
        $('#pCustomAdd').addEventListener('click', function () {
          var v = $('#pCustom').value.trim().toUpperCase().slice(0, 3);
          if (v && sounds.indexOf(v) < 0) { sounds.push(v); renderSnd(); AudioFX.click(); }
          $('#pCustom').value = ''; $('#pCustomWrap').hidden = true;
        });
        $('#pCustom').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); $('#pCustomAdd').click(); } });
        $('#pBirth').addEventListener('change', function (e) { $('#pAgeVal').textContent = e.target.value ? Core.ageFromBirth(e.target.value, 5, Adapters.now()) : '—'; });
        $('#pAva').addEventListener('click', function (e) { var b = e.target.closest('[data-a]'); if (!b) return; avatar = b.dataset.a; $$('#pAva .pick').forEach(function (x) { x.classList.toggle('on', x === b); }); AudioFX.click(); });
        $('#pColor').addEventListener('click', function (e) { var b = e.target.closest('[data-c]'); if (!b) return; color = b.dataset.c; $$('#pColor .pick').forEach(function (x) { x.classList.toggle('on', x === b); }); AudioFX.click(); });
        $('#pFav').addEventListener('click', function (e) { var b = e.target.closest('[data-f]'); if (!b) return; fav = fav === b.dataset.f ? null : b.dataset.f; $$('#pFav .pick').forEach(function (x) { x.classList.toggle('on', x.dataset.f === fav); }); AudioFX.click(); });
        $('#pCancel').addEventListener('click', function () { UI.drawer.close(); });
        $('#pSave').addEventListener('click', function () {
          var name = $('#pName').value.trim();
          if (name.length < 2) { $('#pErr').textContent = 'Введите имя (минимум 2 буквы)'; $('#pName').focus(); return; }
          var patch = {
            name: name, birthDate: $('#pBirth').value || null, avatar: avatar, targetSounds: sounds,
            specialistNote: $('#pNote').value.trim(), homework: $('#pHw').value.trim(), favoriteReward: fav, color: color
          };
          if (isNew) {
            var np = Core.normalizeProfile(Object.assign({ id: uid(), createdAt: new Date().toISOString() }, patch), Adapters.now());
            Store.dispatch({ type: 'child/add', payload: np });
          } else Store.dispatch({ type: 'child/update', payload: { id: p.id, patch: patch } });
          UI.drawer.close(); UI.refreshHeader(); UI.renderGrid(); self.renderAll(); AudioFX.success();
          UI.toast(isNew ? 'Профиль создан: ' + name + ' ' + avatar : 'Профиль обновлён ✅');
        });
        if (!isNew) {
          $('#pGift').addEventListener('click', function () { UI.drawer.close(); self.giftDrawer(p); });
          $('#pExport').addEventListener('click', function () {
            var payload = { profile: p, sessions: S().sessions.filter(function (s) { return s.pid === p.id; }), goals: S().goals.filter(function (g) { return g.pid === p.id; }) };
            UI.download('kesha-' + p.name + '-' + isoDay(Adapters.now()) + '.json', JSON.stringify(payload, null, 2), 'application/json');
            UI.toast('Профиль выгружен 📦');
          });
          $('#pDel').addEventListener('click', function () { UI.drawer.close(); self.deleteProfile(p); });
        }
      }, { wide: true }); /* панель добавления/редактирования ребёнка — шире остальных */
  },
  giftDrawer: function (p) {
    var self = this;
    UI.drawer.open('Подарить достижение: ' + p.name,
      '<p class="lead">Ручная выдача награды специалистом — с комментарием в истории.</p>' +
      '<div class="field"><label>Достижение</label><div class="pickRow" id="gPick">' + Achievements.catalog.map(function (a) {
        return '<button class="pick' + (p.achievements.indexOf(a.id) >= 0 ? ' on' : '') + '" data-g="' + a.id + '" title="' + esc(a.name) + '">' + a.emoji + '</button>';
      }).join('') + '</div></div>' +
      '<div class="field"><label for="gComment">Комментарий</label><textarea class="inp" id="gComment" placeholder="За старание на занятии…"></textarea></div>' +
      '<div class="dActions"><button class="btnP berry" id="gGive">🎁 Подарить</button><button class="btnG" id="gCancel">Отмена</button></div>',
      function () {
        var sel = null;
        $('#gPick').addEventListener('click', function (e) {
          var b = e.target.closest('[data-g]'); if (!b) return;
          sel = b.dataset.g; $$('#gPick .pick').forEach(function (x) { x.classList.toggle('on', x === b); }); AudioFX.click();
        });
        $('#gCancel').addEventListener('click', function () { UI.drawer.close(); });
        $('#gGive').addEventListener('click', function () {
          if (!sel) { UI.toast('Выберите достижение 🏆'); return; }
          Achievements.grantManual(p.id, sel, $('#gComment').value.trim());
          UI.drawer.close(); UI.refreshHeader(); self.renderAll();
          UI.confetti.feathers(12);
          praise('perfect', { text: p.name + ', награда твоя!' });
        });
      });
  },
  deleteProfile: function (p) {
    var self = this;
    UI.drawer.open('Удалить профиль?',
      '<p class="lead">Профиль «' + esc(p.name) + '», его занятия, цели и записи расписания будут удалены. Можно отменить сразу после удаления.</p>' +
      '<div class="field"><label for="delName">Введи имя «' + esc(p.name) + '» для подтверждения</label><input class="inp" id="delName" type="text" autocomplete="off" placeholder="' + esc(p.name) + '"></div>' +
      '<div class="dActions"><button class="btnP red" id="delGo" disabled>🗑 Удалить</button><button class="btnG" id="delCancel">Отмена</button></div>',
      function () {
        var inp = $('#delName'), go = $('#delGo');
        inp.addEventListener('input', function () { go.disabled = inp.value.trim() !== p.name; });
        $('#delCancel').addEventListener('click', function () { UI.drawer.close(); });
        go.addEventListener('click', function () {
          if (inp.value.trim() !== p.name) return;
          UI.drawer.close();
          var st = S(), idx = st.profiles.indexOf(p);
          var backup = {
            index: idx, profile: p,
            sessions: st.sessions.filter(function (s) { return s.pid === p.id; }),
            goals: st.goals.filter(function (g) { return g.pid === p.id; }),
            schedule: st.schedule.filter(function (a) { return a.pid === p.id; })
          };
          Store.dispatch({ type: 'child/remove', payload: p.id });
          UI.refreshHeader(); UI.renderGrid(); self.renderAll(); AudioFX.wrong(); UI.mascot.pose('sad');
          if (!S().profiles.length) UI.onboard.open();
          UI.toast('Профиль «' + p.name + '» удалён', {
            label: 'Отменить', fn: function () {
              Store.dispatch({ type: 'child/restore', payload: backup });
              UI.onboard.close(); UI.refreshHeader(); UI.renderGrid(); self.renderAll(); UI.toast('Восстановлено ✅');
            }
          });
        });
      });
  },

  /* ---- tab 4: journal ---- */
  renderJournal: function () {
    var st = S(), self = this, f = this.filters;
    var sel = $('#jFilter');
    sel.innerHTML = '<option value="all">Все дети</option>' + st.profiles.map(function (p) { return '<option value="' + p.id + '">' + esc(p.avatar + ' ' + p.name) + '</option>'; }).join('');
    sel.value = st.profiles.some(function (p) { return p.id === f.pid; }) ? f.pid : 'all'; f.pid = sel.value;
    var chips = $('#jGames'); chips.innerHTML = '';
    Core.GAME_KEYS.forEach(function (k) {
      var b = document.createElement('button');
      b.className = 'fchip' + (f.games.indexOf(k) >= 0 ? ' on' : '');
      b.textContent = Core.GAMES[k].emoji + ' ' + Core.GAMES[k].name;
      b.addEventListener('click', function () {
        f.games = f.games.indexOf(k) >= 0 ? f.games.filter(function (x) { return x !== k; }) : f.games.concat([k]);
        AudioFX.click(); self.renderJournal();
      });
      chips.appendChild(b);
    });
    var cols = st.settings.journalCols, list = Core.filterSessions(st, f, Adapters.now()), host = $('#jList');
    host.innerHTML = '';
    $('#jCount').textContent = list.length + ' из ' + st.sessions.length + ' записей';
    $('#printTitle').textContent = 'Журнал занятий — ' + st.settings.specialist.cabinetName;
    $('#printMeta').textContent = 'Специалист: ' + st.settings.specialist.name + ' • распечатано ' + new Date().toLocaleString('ru-RU') + ' • записей: ' + list.length;
    if (!list.length) { host.innerHTML = '<div class="empty"><b>📒</b>Записей не найдено. Измените фильтры или проведите занятие.</div>'; return; }
    list.forEach(function (s) {
      var p = childById(s.pid) || { name: 'Удалённый профиль', avatar: '❔' }, stars = Core.sessionStars(s), dt = new Date(s.date);
      var row = document.createElement('div'); row.className = 'jRow';
      row.innerHTML = (cols.date ? '<div class="jDate">' + dt.toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' }) + '<small>' + dt.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) + ' • ' + s.minutes + ' мин</small></div>' : '') +
        (cols.kid ? '<div class="jKid">' + p.avatar + ' ' + esc(p.name) + '</div>' : '') +
        (cols.games ? '<div class="jGames">' + (s.entries.map(function (e) { return '<span>' + Core.GAMES[e.game].emoji + ' ' + '★'.repeat(e.stars) + '</span>'; }).join('') || '<span>без игр</span>') + '</div>' : '') +
        (cols.stars ? '<div class="jStars">⭐ ' + stars + '</div>' : '') +
        (cols.note ? '<div class="jNote">' + esc(s.note || '') + '</div>' : '') +
        '<div class="jBtns"><button class="iconSm" data-a="open" aria-label="Открыть">👁</button><button class="iconSm del" data-a="del" aria-label="Удалить">🗑</button></div>';
      row.addEventListener('click', function (e) { if (e.target.closest('.jBtns')) return; self.sessionDetail(s); });
      row.querySelector('[data-a=open]').addEventListener('click', function () { self.sessionDetail(s); });
      row.querySelector('[data-a=del]').addEventListener('click', function () {
        var i = S().sessions.indexOf(s);
        Store.dispatch({ type: 'sessions/remove', payload: s.id });
        self.renderAll(); AudioFX.wrong();
        UI.toast('Запись удалена', { label: 'Отменить', fn: function () { Store.dispatch({ type: 'sessions/restore', payload: { index: i, session: s } }); self.renderAll(); UI.toast('Восстановлено ✅'); } });
      });
      host.appendChild(row);
    });
  },
  sessionDetail: function (s) {
    if (!s) return;
    var self = this, p = childById(s.pid) || { name: 'Профиль удалён', avatar: '❔' }, stars = Core.sessionStars(s);
    UI.drawer.open('Занятие • ' + new Date(s.date).toLocaleDateString('ru-RU'),
      '<p class="lead">' + esc(p.avatar + ' ' + p.name) + ' • ' + s.minutes + ' мин • ⭐ ' + stars + '</p>' +
      '<div class="detailList">' + (s.entries.map(function (e, i) {
        return '<div class="detailItem"><h4>' + Core.GAMES[e.game].emoji + ' ' + Core.GAMES[e.game].name +
          '<span><select class="inp" data-star="' + i + '" style="min-height:40px;padding:6px 10px;font-size:13px">' +
          [1, 2, 3].map(function (v) { return '<option value="' + v + '"' + (v === e.stars ? ' selected' : '') + '>' + '★'.repeat(v) + '</option>'; }).join('') +
          '</select></span></h4><ul>' + e.info.map(function (x) { return '<li>• ' + esc(x) + '</li>'; }).join('') + '</ul></div>';
      }).join('') || '<div class="detailItem"><h4>Игр не было</h4></div>') + '</div>' +
      '<div class="field"><label for="edMin">Длительность: <span id="edMinVal">' + s.minutes + '</span> мин</label><input type="range" id="edMin" min="1" max="120" step="1" value="' + s.minutes + '" style="width:100%"></div>' +
      '<div class="field"><label for="edNote">Заметка</label><textarea class="inp" id="edNote">' + esc(s.note || '') + '</textarea></div>' +
      '<div class="dActions"><button class="btnP green" id="edSave">💾 Сохранить</button><button class="btnP sky" id="edRepeat">▶ Повторить игры</button><button class="btnG" id="edClose">Закрыть</button></div>',
      function () {
        $('#edMin').addEventListener('input', function (e) { $('#edMinVal').textContent = e.target.value; });
        $('#edClose').addEventListener('click', function () { UI.drawer.close(); });
        $('#edSave').addEventListener('click', function () {
          var entries = s.entries.map(function (e, i) {
            var sel2 = document.querySelector('#dPanel [data-star="' + i + '"]');
            return Object.assign({}, e, { stars: sel2 ? +sel2.value : e.stars });
          });
          Store.dispatch({ type: 'sessions/update', payload: { id: s.id, patch: { minutes: +$('#edMin').value, note: $('#edNote').value.trim(), entries: entries } } });
          UI.drawer.close(); self.renderAll(); AudioFX.success(); UI.toast('Запись обновлена ✅');
        });
        $('#edRepeat').addEventListener('click', function () {
          if (childById(s.pid)) {
            Store.dispatch({ type: 'child/select', payload: s.pid }); UI.refreshHeader();
            if (!S().session) UI.startSession(s.pid);
          }
          UI.drawer.close(); Screens.openGame(s.entries[0] ? s.entries[0].game : 'ship');
        });
      });
  },

  /* ---- tab 5: progress ---- */
  renderProgress: function () {
    var st = S(), self = this, sel = $('#progChild');
    sel.innerHTML = '<option value="all">Все дети</option>' + st.profiles.map(function (p) { return '<option value="' + p.id + '">' + esc(p.avatar + ' ' + p.name) + '</option>'; }).join('');
    sel.value = st.profiles.some(function (p) { return p.id === self.prog.pid; }) ? self.prog.pid : 'all';
    this.prog.pid = sel.value;
    $('#progMetric').value = this.prog.metric; $('#progPeriod').value = this.prog.period;
    var list = Core.filterSessions(st, { pid: this.prog.pid, period: this.prog.period }, Adapters.now())
      .sort(function (a, b) { return new Date(a.date) - new Date(b.date); });
    var mName = { stars: 'звёзды', minutes: 'минуты', games: 'число игр' }[this.prog.metric];
    var whoName = this.prog.pid === 'all' ? 'Все дети' : (childById(this.prog.pid) || {}).name;
    $('#chartWho').textContent = whoName + ' • ' + mName + ' • ' + (this.prog.period === 'all' ? 'всё время' : this.prog.period + ' дней');
    var host = $('#chartHost');
    if (!list.length) { host.innerHTML = '<div class="empty"><b>📈</b>Нет занятий за выбранный период. Проведите занятие — график построится.</div>'; $('#heatHost').innerHTML = ''; return; }
    var W = 780, H = 290, L = 46, R = 16, T = 22, B = 52, pw = W - L - R, ph = H - T - B;
    var pats = ['<path d="M0 8 L8 0" stroke="rgba(255,255,255,.55)" stroke-width="3"/>', '<circle cx="4" cy="4" r="1.7" fill="rgba(255,255,255,.6)"/>', '<path d="M0 0 L8 8 M8 0 L0 8" stroke="rgba(255,255,255,.45)" stroke-width="1.6"/>', '<path d="M0 4 H8" stroke="rgba(255,255,255,.5)" stroke-width="2.4"/>', '<path d="M4 0 V8" stroke="rgba(255,255,255,.5)" stroke-width="2.4"/>', '<circle cx="2" cy="2" r="1.2" fill="rgba(255,255,255,.7)"/><circle cx="6" cy="6" r="1.2" fill="rgba(255,255,255,.7)"/>', '<path d="M0 2 H8 M0 6 H8" stroke="rgba(255,255,255,.4)" stroke-width="1.4"/>'];
    var series, groups, metric = this.prog.metric;
    if (this.prog.pid === 'all') {
      series = st.profiles.map(function (p) { return { key: p.id, label: p.avatar + ' ' + p.name, color: p.color }; });
      groups = list.slice(-8).map(function (s) {
        return { label: new Date(s.date).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' }), sub: s.minutes + 'м',
          values: series.map(function (se) { return s.pid === se.key ? Core.metricValue(s, metric) : 0; }) };
      });
    } else if (metric === 'stars') {
      series = Core.GAME_KEYS.map(function (k) { return { key: k, label: Core.GAMES[k].emoji + ' ' + Core.GAMES[k].name, color: Core.GAMES[k].color }; });
      groups = list.slice(-8).map(function (s) {
        return { label: new Date(s.date).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' }), sub: s.minutes + 'м',
          values: series.map(function (se) {
            var e = s.entries.filter(function (x) { return x.game === se.key; });
            return e.length ? Math.max.apply(null, e.map(function (x) { return x.stars; })) : 0;
          }) };
      });
    } else {
      var pp = childById(this.prog.pid);
      series = [{ key: 'v', label: mName, color: pp ? pp.color : '#0E7DC2' }];
      groups = list.slice(-8).map(function (s) { return { label: new Date(s.date).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' }), sub: '', values: [Core.metricValue(s, metric)] }; });
    }
    var maxV = 3;
    groups.forEach(function (g) { g.values.forEach(function (v) { if (v > maxV) maxV = v; }); });
    var gw = pw / groups.length, bw = Math.min(20, (gw - 12) / series.length);
    var defs = '', bars = '', labels = '', grid = '';
    series.forEach(function (se, i) { defs += '<pattern id="pt-' + i + '" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="' + se.color + '"/>' + pats[i % 7] + '</pattern>'; });
    for (var v = 0; v <= 4; v++) {
      var val = Math.round(maxV * v / 4), y = T + ph - (v / 4) * ph;
      grid += '<line x1="' + L + '" y1="' + y + '" x2="' + (W - R) + '" y2="' + y + '" stroke="currentColor" stroke-opacity=".18" stroke-width="1.5"/>' +
        '<text x="' + (L - 8) + '" y="' + (y + 4) + '" text-anchor="end" font-size="12" font-weight="900" fill="currentColor" opacity=".7" font-family="Nunito,sans-serif">' + val + '</text>';
    }
    groups.forEach(function (g, gi) {
      var gx = L + gi * gw;
      g.values.forEach(function (v2, si) {
        var x = gx + (gw - (bw * series.length + (series.length - 1) * 2)) / 2 + si * (bw + 2), h = (v2 / maxV) * ph, y = T + ph - h;
        if (v2 > 0) {
          bars += '<rect x="' + x + '" y="' + y + '" width="' + bw + '" height="' + h + '" rx="4" fill="url(#pt-' + si + ')" stroke="rgba(0,0,0,.18)" stroke-width="1"><title>' + esc(series[si].label) + ': ' + v2 + '</title></rect>';
          labels += '<text x="' + (x + bw / 2) + '" y="' + (y - 5) + '" text-anchor="middle" font-size="10.5" font-weight="900" fill="currentColor" font-family="Nunito,sans-serif">' + v2 + '</text>';
        } else bars += '<rect x="' + x + '" y="' + (T + ph - 4) + '" width="' + bw + '" height="4" rx="2" fill="currentColor" opacity=".2"><title>' + esc(series[si].label) + ': нет данных</title></rect>';
      });
      labels += '<text x="' + (gx + gw / 2) + '" y="' + (T + ph + 20) + '" text-anchor="middle" font-size="12" font-weight="900" fill="currentColor" opacity=".8" font-family="Nunito,sans-serif">' + g.label + '</text>';
      if (g.sub) labels += '<text x="' + (gx + gw / 2) + '" y="' + (T + ph + 36) + '" text-anchor="middle" font-size="10.5" font-weight="800" fill="currentColor" opacity=".55" font-family="Nunito,sans-serif">' + g.sub + '</text>';
    });
    var totalMin = list.reduce(function (a, s) { return a + s.minutes; }, 0);
    var totalStars = list.reduce(function (a, s) { return a + Core.sessionStars(s); }, 0);
    var avg = Core.gameAverages(list);
    var praises = this.prog.pid === 'all' ? st.profiles.reduce(function (a, p) { return a + (p.praises || 0); }, 0) : ((childById(this.prog.pid) || {}).praises || 0);
    host.innerHTML = '<div class="chartBox"><svg id="progSvgEl" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="График прогресса" style="color:var(--ink)"><defs>' + defs + '</defs>' + grid + bars + labels + '</svg>' +
      '<div class="legend">' + series.map(function (se) { return '<div><i style="background:' + se.color + '"></i>' + esc(se.label) + '</div>'; }).join('') + '</div>' +
      '<div class="statRow"><div><b>' + list.length + '</b><small>занятий</small></div><div><b>' + totalMin + '</b><small>минут</small></div><div><b>' + totalStars + '</b><small>звёзд</small></div>' +
      '<div><b>' + (avg[0] ? avg[0].avg.toFixed(1) : '—') + '★</b><small>' + (avg[0] ? Core.GAMES[avg[0].key].name : 'лучшая игра') + '</small></div>' +
      '<div><b>' + praises + '</b><small>похвал</small></div></div></div>';
    this.renderHeat(list);
  },
  renderHeat: function (list) {
    var weeks = 8, now = new Date(); now.setHours(0, 0, 0, 0);
    var wd = (now.getDay() + 6) % 7, monday = new Date(now); monday.setDate(now.getDate() - wd);
    var cols = [], i;
    for (i = weeks - 1; i >= 0; i--) { var d = new Date(monday); d.setDate(monday.getDate() - i * 7); cols.push(d); }
    var counts = Core.GAME_KEYS.map(function (k) {
      return cols.map(function (ws) {
        var we = new Date(ws); we.setDate(ws.getDate() + 7);
        return list.filter(function (s) { var d2 = new Date(s.date); return d2 >= ws && d2 < we; })
          .reduce(function (a, s) { return a + s.entries.filter(function (e) { return e.game === k; }).length; }, 0);
      });
    });
    var max = 1; counts.forEach(function (row) { row.forEach(function (v) { if (v > max) max = v; }); });
    $('#heatHost').innerHTML = '<div class="chartBox" style="border-color:var(--math)"><h3 style="font-family:var(--disp);font-size:16px;margin-bottom:10px">Тепловая карта: игры × недели</h3>' +
      '<table><thead><tr><th>Игра</th>' + cols.map(function (d) { return '<th>' + d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' }) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      Core.GAME_KEYS.map(function (k, ri) {
        return '<tr><td>' + Core.GAMES[k].emoji + ' ' + Core.GAMES[k].name + '</td>' + counts[ri].map(function (v) {
          var a = v / max, bg = v ? 'rgba(12,138,90,' + (.18 + a * .82) + ')' : 'rgba(150,150,150,.14)';
          return '<td><i style="background:' + bg + '" title="' + Core.GAMES[k].name + ': ' + v + ' игр"></i></td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table>' +
      '<div class="legend"><div><i style="background:rgba(150,150,150,.14)"></i>не играли</div><div><i style="background:rgba(12,138,90,.35)"></i>мало</div><div><i style="background:rgba(12,138,90,1)"></i>много</div></div></div>';
  },

  /* ---- tab 6: goals ---- */
  renderGoals: function () {
    var st = S(), sel = $('#goalChild'), self = this;
    sel.innerHTML = st.profiles.map(function (p) { return '<option value="' + p.id + '">' + esc(p.avatar + ' ' + p.name) + '</option>'; }).join('') || '<option value="">нет детей</option>';
    if (!st.profiles.some(function (p) { return p.id === sel.value; })) sel.value = st.currentPid || '';
    var list = st.goals.filter(function (g) { return g.pid === sel.value; }), host = $('#goalList');
    if (!list.length) { host.innerHTML = '<div class="empty"><b>🎯</b>Целей пока нет. Добавьте первую — например, «Автоматизировать [Р] в слогах, 10 повторов».</div>'; return; }
    host.innerHTML = '';
    list.forEach(function (g) {
      var done = g.progress >= g.target, pct = clamp(g.progress / g.target * 100, 0, 100);
      var late = !done && g.deadline && new Date(g.deadline) < new Date();
      var d = document.createElement('div'); d.className = 'goalCard' + (done ? ' done' : '');
      d.innerHTML = '<div class="goalTop"><h4>' + (done ? '✅ ' : '') + esc(g.text) + '</h4>' +
        (g.sound ? '<span class="snd">[' + esc(g.sound) + ']</span>' : '') +
        '<span class="dl">' + (g.deadline ? 'до ' + new Date(g.deadline).toLocaleDateString('ru-RU') : '') + (late ? ' ⚠️ просрочено' : '') + '</span></div>' +
        '<div class="gbarWrap"><div class="gbarFill" style="width:' + pct + '%"></div></div>' +
        '<div class="goalBtns"><button class="btnG small" data-m="-1">−1</button><b>' + g.progress + ' / ' + g.target + '</b><button class="btnG small" data-m="1">+1</button>' +
        '<button class="btnG small danger" data-del="1" style="margin-left:auto">🗑</button></div>';
      d.querySelectorAll('[data-m]').forEach(function (b) {
        b.addEventListener('click', function () {
          var before = g.progress >= g.target, next = clamp(g.progress + Number(b.dataset.m), 0, g.target);
          Store.dispatch({ type: 'goals/update', payload: { id: g.id, patch: { progress: next } } });
          AudioFX.click();
          if (!before && next >= g.target) {
            UI.toast('🎯 Цель достигнута!');
            praise('perfect', { text: 'Цель достигнута!' });
            UI.confetti.feathers(12);
            Achievements.check({});
          }
          self.renderGoals();
        });
      });
      d.querySelector('[data-del]').addEventListener('click', function () {
        var i = S().goals.indexOf(g);
        Store.dispatch({ type: 'goals/remove', payload: g.id }); self.renderGoals();
        UI.toast('Цель удалена', { label: 'Отменить', fn: function () { Store.dispatch({ type: 'goals/restore', payload: { index: i, item: g } }); self.renderGoals(); } });
      });
      host.appendChild(d);
    });
  },
  goalDrawer: function () {
    var pid = $('#goalChild').value, self = this;
    if (!pid) { UI.toast('Сначала добавьте ребёнка 👧'); return; }
    UI.drawer.open('Новая цель',
      '<p class="lead">Цель на месяц. Прогресс отмечается кнопками +1 / −1.</p>' +
      '<div class="field"><label for="glText">Формулировка</label><input class="inp" id="glText" type="text" placeholder="Автоматизировать [Р] в слогах" maxlength="80"></div>' +
      '<div class="field"><label for="glSound">Звук (необязательно)</label><select class="inp" id="glSound"><option value="">—</option>' + Core.SOUNDS.map(function (s) { return '<option>' + s + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label for="glTarget">Целевое количество: <span id="glTargetVal">10</span></label><input type="range" id="glTarget" min="3" max="30" step="1" value="10" style="width:100%"></div>' +
      '<div class="field"><label for="glDeadline">Дедлайн</label><input class="inp" id="glDeadline" type="date" value="' + isoDay(Adapters.now() + 30 * DAY_MS) + '"></div>' +
      '<p class="err" id="glErr"></p><div class="dActions"><button class="btnP green" id="glSave">💾 Создать цель</button><button class="btnG" id="glCancel">Отмена</button></div>',
      function () {
        $('#glTarget').addEventListener('input', function (e) { $('#glTargetVal').textContent = e.target.value; });
        $('#glCancel').addEventListener('click', function () { UI.drawer.close(); });
        $('#glSave').addEventListener('click', function () {
          var text = $('#glText').value.trim();
          if (text.length < 3) { $('#glErr').textContent = 'Введите формулировку цели'; return; }
          Store.dispatch({ type: 'goals/add', payload: { id: uid(), pid: pid, text: text, sound: $('#glSound').value, target: +$('#glTarget').value, progress: 0, deadline: $('#glDeadline').value, done: false } });
          UI.drawer.close(); self.renderGoals(); AudioFX.success(); UI.toast('Цель создана 🎯');
        });
      });
  },

  /* ---- tab 7: achievements ---- */
  renderAchievements: function () {
    var st = S(), sel = $('#achChild'), self = this;
    sel.innerHTML = st.profiles.map(function (p) { return '<option value="' + p.id + '">' + esc(p.avatar + ' ' + p.name) + '</option>'; }).join('') || '<option value="">нет детей</option>';
    if (!st.profiles.some(function (p) { return p.id === sel.value; })) sel.value = st.currentPid || '';
    var p = childById(sel.value), grid = $('#achGrid');
    grid.innerHTML = '';
    if (!p) { $('#achStats').textContent = ''; grid.innerHTML = '<div class="empty"><b>🏆</b>Добавьте ребёнка, чтобы видеть достижения.</div>'; return; }
    $('#achStats').textContent = 'Открыто ' + p.achievements.length + ' из ' + Achievements.catalog.length + ' • ' + p.name;
    Achievements.catalog.forEach(function (a, i) {
      var on = p.achievements.indexOf(a.id) >= 0;
      var log = p.achievementLog.filter(function (l) { return l.id === a.id; })[0];
      var b = document.createElement('button');
      b.className = 'achCard' + (on ? ' on' : ' off'); b.style.animationDelay = (i * .03) + 's';
      b.innerHTML = '<span class="em">' + a.emoji + '</span><span><h4>' + esc(a.name) + '</h4><p>' + esc(a.description) + '</p>' +
        (on && log ? '<span class="dateTag">' + new Date(log.date).toLocaleDateString('ru-RU') + (log.game ? ' • ' + Core.GAMES[log.game].name : '') + (log.manual ? ' • 🎁 вручено' : '') + '</span>' : '') +
        '</span>' + (on ? '' : '<span class="lockTag">🔒</span>');
      b.addEventListener('click', function () { self.achievementDrawer(p, a); });
      grid.appendChild(b);
    });
  },
  achievementDrawer: function (p, a) {
    var logs = p.achievementLog.filter(function (l) { return l.id === a.id; });
    var on = p.achievements.indexOf(a.id) >= 0, self = this;
    UI.drawer.open(a.emoji + ' ' + a.name,
      '<p class="lead">' + esc(a.description) + '</p>' +
      '<div class="detailList">' + (logs.length ? logs.map(function (l) {
        return '<div class="detailItem"><h4>' + (l.manual ? '🎁 Вручено специалистом' : '🏅 Получено автоматически') + '</h4><ul>' +
          '<li>Дата: ' + new Date(l.date).toLocaleString('ru-RU') + '</li>' +
          (l.game ? '<li>Игра: ' + Core.GAMES[l.game].name + '</li>' : '') +
          (l.comment ? '<li>Комментарий: ' + esc(l.comment) + '</li>' : '') + '</ul></div>';
      }).join('') : '<div class="detailItem"><h4>Пока не получено</h4><ul><li>Выполните условие — Кеша вручит награду сам.</li></ul></div>') + '</div>' +
      '<div class="dActions">' + (on ? '' : '<button class="btnP berry" id="achGive">🎁 Подарить вручную</button>') + '<button class="btnG" id="achClose">Закрыть</button></div>',
      function () {
        $('#achClose').addEventListener('click', function () { UI.drawer.close(); });
        if (!on) $('#achGive').addEventListener('click', function () {
          Achievements.grantManual(p.id, a.id, 'Вручено из вкладки достижений');
          UI.drawer.close(); UI.refreshHeader(); self.renderAchievements(); self.renderKids();
          praise('perfect', { text: p.name + ', награда твоя!' });
        });
      });
  },

  /* ---- tab 8: settings ---- */
  renderSettings: function () {
    var st = S(), s = st.settings, host = $('#settingsHost'), self = this;
    var voices = Adapters.speech() ? Adapters.speech().getVoices() : [];
    var neuralNote = KeshaVoice.neuralReady === false
      ? '<div class="setHint">Нейро-файлы не найдены. Запустите <span class="codeTag">node tools/generate-audio.mjs</span> — озвучка автоматически вернётся к MP3. Сейчас работает браузерный синтез.</div>'
      : KeshaVoice.neuralReady === true ? '<div class="setHint">Нейро-озвучка готова: ' + Object.keys(KeshaVoice.manifest).length + ' фраз в манифесте, проиграно ' + KeshaVoice.played + '.</div>' : '';
    host.innerHTML =
      '<div class="setSec"><h3>👤 Аккаунт</h3>' +
      '<div class="setRow"><label for="setName">Имя специалиста</label><input class="inp" id="setName" type="text" value="' + esc(s.specialist.name) + '" maxlength="40"></div>' +
      '<div class="setRow"><label for="setCab">Название кабинета (футер и печать)</label><input class="inp" id="setCab" type="text" value="' + esc(s.specialist.cabinetName) + '" maxlength="40"></div>' +
      '<div class="setRow"><label>Аватар специалиста</label><div class="pickRow" id="setAva">' + ['👩‍⚕️', '🧑‍⚕️', '👩‍🏫', '🦜', '🌿', '⭐'].map(function (a) { return '<button class="pick' + (a === s.specialist.avatar ? ' on' : '') + '" data-a="' + a + '">' + a + '</button>'; }).join('') + '</div></div></div>' +
      '<div class="setSec"><h3>🎨 Интерфейс</h3>' +
      '<div class="setRow"><label for="setTheme">Тема</label><select class="inp" id="setTheme"><option value="jungle">Джунгли</option><option value="light">Светлая</option><option value="dark">Тёмная</option></select></div>' +
      '<div class="setRow"><label for="setCursor">Размер курсора</label><select class="inp" id="setCursor"><option value="normal">Обычный 36px</option><option value="large">Крупный 48px</option></select></div>' +
      '<div class="setRow"><label for="setMotion">Анимации</label><select class="inp" id="setMotion"><option value="full">Полные</option><option value="reduced">Уменьшенные</option></select></div>' +
      '<div class="setRow"><label>Звук</label><label class="switch"><input type="checkbox" id="setSound"' + (s.sound ? ' checked' : '') + '> включён</label></div>' +
      '<div class="setRow"><label>🎵 Фоновая музыка</label><label class="switch"><input type="checkbox" id="setMusic"' + (s.music ? ' checked' : '') + '> включена</label></div>' +
      '<div class="setRow"><label for="setVol">Громкость</label><input type="range" id="setVol" min="0" max="1" step="0.05" value="' + s.volume + '"><span class="val" id="setVolVal">' + Math.round(s.volume * 100) + '%</span></div></div>' +
      '<div class="setSec"><h3>🦜 Голос Кеши</h3>' +
      '<div class="setRow"><label>Озвучка</label><label class="switch"><input type="checkbox" id="setVoice"' + (s.voice.enabled ? ' checked' : '') + '> включена</label></div>' +
      '<div class="setRow"><label for="setEngine">Движок</label><select class="inp" id="setEngine"><option value="neural">Нейро (MP3)</option><option value="speech-synthesis">Браузерный (SpeechSynthesis)</option></select></div>' +
      '<div class="setRow"><label for="setVoiceId">Голос браузера</label><select class="inp" id="setVoiceId"><option value="">Авто (русский)</option>' + voices.map(function (v) { return '<option value="' + esc(v.voiceURI) + '"' + (v.voiceURI === s.voice.voiceId ? ' selected' : '') + '>' + esc(v.name) + ' (' + esc(v.lang) + ')</option>'; }).join('') + '</select></div>' +
      '<div class="setRow"><label for="setRate">Скорость речи</label><input type="range" id="setRate" min="0.6" max="1.2" step="0.05" value="' + s.voice.rate + '"><span class="val" id="setRateVal">' + s.voice.rate.toFixed(2) + '</span></div>' +
      '<div class="setRow"><label>Проверить голос</label><button class="btnG small" id="setVoiceTest">🔊 «Привет! Я Кеша»</button></div>' + neuralNote + '</div>' +
      '<div class="setSec"><h3>🎤 Микрофон</h3>' +
      '<div class="setRow"><label for="setSens">Чувствительность по умолчанию</label><input type="range" id="setSens" min="0.5" max="3" step="0.1" value="' + s.mic.defaultSens + '"><span class="val" id="setSensVal">' + s.mic.defaultSens.toFixed(1) + '</span></div>' +
      '<div class="setRow"><label>Калибровка при первом входе в игру</label><label class="switch"><input type="checkbox" id="setAutoCal"' + (s.mic.autoCalibrate ? ' checked' : '') + '> включена</label></div>' +
      '<div class="setRow"><label>Ветровой гейт (голос отсекается)</label><span class="val">всегда включён · полоса 2–8 кГц</span></div>' +
      '<div class="setRow"><label>Состояние</label><span class="val" id="setMicState">' + (Mic.enabled ? 'включён' : 'выключен') + '</span><button class="btnG small" id="setMicToggle">' + (Mic.enabled ? 'Выключить' : 'Включить') + '</button></div></div>' +
      '<div class="setSec"><h3>🎚 Сложность по умолчанию</h3>' +
      Core.GAME_KEYS.map(function (k) {
        return '<div class="setRow"><label for="df-' + k + '">' + Core.GAMES[k].emoji + ' ' + Core.GAMES[k].name + '</label><select class="inp setDiff" id="df-' + k + '" data-game="' + k + '"><option value="easy">Легко</option><option value="norm">Норма</option><option value="hard">Сложно</option></select></div>';
      }).join('') + '</div>' +
      '<div class="setSec"><h3>🦜 Обучение</h3>' +
      '<div class="setRow"><label for="setTut">Показывать инструкции Кеши</label><select class="inp" id="setTut"><option value="always">Всегда</option><option value="once">Один раз</option><option value="never">Никогда</option></select></div>' +
      '<div class="setRow"><label>Сбросить счётчики инструкций</label><button class="btnG small" id="setTutReset">↻ Показывать снова</button></div></div>' +
      '<div class="setSec"><h3>💾 Данные</h3>' +
      '<div class="setRow"><label>Размер базы</label><span class="val">' + DB.sizeKB(st) + ' KB</span><span class="sessMeta">' + st.profiles.length + ' детей • ' + st.sessions.length + ' занятий • ' + st.schedule.length + ' записей • ' + st.goals.length + ' целей</span></div>' +
      '<div class="setRow"><label>Резервная копия</label><button class="btnP small sky" id="dbExport">📦 Экспорт БД</button></div>' +
      '<div class="setRow"><label for="dbImport">Восстановление</label><input class="inp" id="dbImport" type="file" accept="application/json"></div>' +
      '<div class="setRow"><label>Миграция старых версий</label><button class="btnG small" id="dbMigrate">🔄 Перенести v2/v3 → v4</button></div>' +
      '<div class="setRow"><label>Полный сброс</label><button class="btnG small danger" id="dbReset">🗑 Сбросить всё</button></div></div>' +
      '<div class="setSec"><h3>🔒 Доступ</h3>' +
      '<div class="setRow"><label>PIN на кабинет</label><span class="val">' + (s.access.pinHash ? 'задан' : 'нет') + '</span><button class="btnG small" id="pinSet">' + (s.access.pinHash ? 'Изменить PIN' : 'Установить PIN') + '</button>' + (s.access.pinHash ? '<button class="btnG small danger" id="pinClear">Снять PIN</button>' : '') + '</div>' +
      '<div class="setRow"><label for="setLock">Автоблокировка через <span id="setLockVal">' + s.access.autoLockMin + '</span> мин</label><input type="range" id="setLock" min="1" max="30" step="1" value="' + s.access.autoLockMin + '"></div></div>' +
      '<div class="setSec"><h3>ℹ️ О приложении</h3>' +
      '<div class="setRow"><label>Версия</label><span class="val">' + APP.version + '</span></div>' +
      '<div class="setRow"><label>Дата сборки</label><span class="val">' + APP.build + '</span></div>' +
      '<div class="setRow"><label>Формат базы</label><span class="val">tigra-v4</span></div>' +
      '<div class="setRow"><label>Методика</label><button class="btnG small" id="aboutMethod">👩‍⚕️ Открыть методику</button></div></div>';
    $('#setTheme').value = s.theme; $('#setCursor').value = s.cursorSize; $('#setMotion').value = s.motion;
    $('#setEngine').value = s.voice.engine; $('#setTut').value = s.tutorial;
    $$('.setDiff').forEach(function (sel2) { sel2.value = s.difficulty[sel2.dataset.game]; });
    function save() { applySettings(); }
    $('#setName').addEventListener('input', function (e) { Store.dispatch({ type: 'settings/patch', payload: { specialist: { name: e.target.value } } }); save(); });
    $('#setCab').addEventListener('input', function (e) { Store.dispatch({ type: 'settings/patch', payload: { specialist: { cabinetName: e.target.value } } }); save(); });
    $('#setAva').addEventListener('click', function (e) {
      var b = e.target.closest('[data-a]'); if (!b) return;
      Store.dispatch({ type: 'settings/patch', payload: { specialist: { avatar: b.dataset.a } } });
      $$('#setAva .pick').forEach(function (x) { x.classList.toggle('on', x === b); }); save(); AudioFX.click();
    });
    $('#setTheme').addEventListener('change', function (e) { Store.dispatch({ type: 'settings/patch', payload: { theme: e.target.value } }); save(); AudioFX.click(); });
    $('#setCursor').addEventListener('change', function (e) { Store.dispatch({ type: 'settings/patch', payload: { cursorSize: e.target.value } }); save(); });
    $('#setMotion').addEventListener('change', function (e) { Store.dispatch({ type: 'settings/patch', payload: { motion: e.target.value } }); save(); });
    $('#setSound').addEventListener('change', function (e) { Store.dispatch({ type: 'settings/patch', payload: { sound: e.target.checked } }); save(); });
    $('#setMusic').addEventListener('change', function (e) { if (typeof Music !== 'undefined') Music.setOn(e.target.checked); });
    $('#setVol').addEventListener('input', function (e) {
      Store.dispatch({ type: 'settings/patch', payload: { volume: +e.target.value } });
      $('#setVolVal').textContent = Math.round(+e.target.value * 100) + '%'; save();
    });
    $('#setVoice').addEventListener('change', function (e) { Store.dispatch({ type: 'settings/patch', payload: { voice: { enabled: e.target.checked } } }); save(); });
    $('#setEngine').addEventListener('change', function (e) { Store.dispatch({ type: 'settings/patch', payload: { voice: { engine: e.target.value } } }); save(); self.renderSettings(); });
    $('#setVoiceId').addEventListener('change', function (e) { Store.dispatch({ type: 'settings/patch', payload: { voice: { voiceId: e.target.value } } }); save(); });
    $('#setRate').addEventListener('input', function (e) {
      Store.dispatch({ type: 'settings/patch', payload: { voice: { rate: +e.target.value } } });
      $('#setRateVal').textContent = (+e.target.value).toFixed(2); save();
    });
    $('#setVoiceTest').addEventListener('click', function () { KeshaVoice.say('game.welcome', { fallbackText: 'Привет! Я Кеша. Давай играть!' }); });
    $('#setSens').addEventListener('input', function (e) {
      Store.dispatch({ type: 'settings/patch', payload: { mic: { defaultSens: +e.target.value } } });
      $('#setSensVal').textContent = (+e.target.value).toFixed(1); save();
    });
    $('#setAutoCal').addEventListener('change', function (e) { Store.dispatch({ type: 'settings/patch', payload: { mic: { autoCalibrate: e.target.checked } } }); save(); });
    /* ветровой гейт теперь постоянный (js/mic.js) — переключателя нет */
    $('#setMicToggle').addEventListener('click', function () { Mic.toggle(); });
    $$('.setDiff').forEach(function (sel2) {
      sel2.addEventListener('change', function (e) {
        var patch = {}; patch[e.target.dataset.game] = e.target.value;
        Store.dispatch({ type: 'settings/patch', payload: { difficulty: patch } }); save();
        var g = GameRegistry[e.target.dataset.game];
        if (g && Screens.cur === g.id) g.restart();
      });
    });
    $('#setTut').addEventListener('change', function (e) { Store.dispatch({ type: 'settings/patch', payload: { tutorial: e.target.value } }); save(); });
    $('#setTutReset').addEventListener('click', function () {
      S().profiles.forEach(function (p) { Store.dispatch({ type: 'child/update', payload: { id: p.id, patch: { tutorialCounts: {}, listened: [] } } }); });
      UI.tutorial.shownThisRun = {}; UI.toast('Инструкции будут показаны снова 🦜');
    });
    $('#dbExport').addEventListener('click', function () {
      UI.download('tigra-backup-' + isoDay(Adapters.now()) + '.json', JSON.stringify({ v: 4, data: S() }, null, 2), 'application/json');
      AudioFX.chime(); UI.toast('Резервная копия сохранена 📦');
    });
    $('#dbImport').addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0]; if (!file) return;
      var fr = new FileReader();
      fr.onload = function () {
        var data = null;
        try { data = JSON.parse(String(fr.result)); } catch (err) { UI.toast('Файл повреждён — не JSON'); return; }
        var payload = data && data.data ? data.data : data;
        if (!payload || !payload.profiles) { UI.toast('В файле нет профилей'); return; }
        UI.drawer.open('Заменить все данные?',
          '<p class="lead">В файле: ' + payload.profiles.length + ' детей, ' + ((payload.sessions || []).length) + ' занятий. Текущие данные будут заменены полностью.</p>' +
          '<div class="dActions"><button class="btnP red" id="impGo">📥 Заменить</button><button class="btnG" id="impNo">Отмена</button></div>',
          function () {
            $('#impNo').addEventListener('click', function () { UI.drawer.close(); });
            $('#impGo').addEventListener('click', function () {
              Store.dispatch({ type: 'db/replace', payload: payload });
              UI.drawer.close(); applySettings(); UI.renderGrid(); self.renderAll();
              AudioFX.success(); UI.toast('Данные восстановлены 📥');
            });
          });
      };
      fr.readAsText(file); e.target.value = '';
    });
    $('#dbMigrate').addEventListener('click', function () {
      var res = DB.migrateLegacyNow(S());
      Store.dispatch({ type: 'db/replace', payload: res.state });
      applySettings(); UI.renderGrid(); self.renderAll();
      UI.toast('Миграция: +' + res.added.profiles + ' детей, +' + res.added.sessions + ' занятий'); AudioFX.chime();
    });
    $('#dbReset').addEventListener('click', function () {
      UI.drawer.open('Полный сброс',
        '<p class="lead">Будут удалены все дети, занятия, расписание, цели и настройки. Введите слово <b>УДАЛИТЬ</b> для подтверждения.</p>' +
        '<div class="field"><input class="inp" id="rsWord" type="text" placeholder="УДАЛИТЬ" autocomplete="off"></div>' +
        '<div class="dActions"><button class="btnP red" id="rsGo" disabled>🗑 Сбросить</button><button class="btnG" id="rsNo">Отмена</button></div>',
        function () {
          var i = $('#rsWord'), g = $('#rsGo');
          i.addEventListener('input', function () { g.disabled = i.value.trim().toUpperCase() !== 'УДАЛИТЬ'; });
          $('#rsNo').addEventListener('click', function () { UI.drawer.close(); });
          g.addEventListener('click', function () {
            Store.dispatch({ type: 'db/replace', payload: Core.seed(Adapters.now()) });
            self.unlocked = false; UI.drawer.close(); applySettings(); UI.refreshHeader(); UI.renderGrid(); self.renderAll();
            AudioFX.wrong(); UI.toast('Данные сброшены к демо-набору');
          });
        });
    });
    $('#pinSet').addEventListener('click', function () {
      UI.drawer.open('PIN кабинета',
        '<p class="lead">4 цифры. PIN хранится как SHA-256 хеш, а не открытым текстом.</p>' +
        '<div class="field"><label for="pn1">Новый PIN</label><input class="inp" id="pn1" type="password" inputmode="numeric" maxlength="4"></div>' +
        '<div class="field"><label for="pn2">Повторите PIN</label><input class="inp" id="pn2" type="password" inputmode="numeric" maxlength="4"></div>' +
        '<p class="err" id="pnErr"></p><div class="dActions"><button class="btnP" id="pnSave">💾 Сохранить PIN</button><button class="btnG" id="pnNo">Отмена</button></div>',
        function () {
          $('#pnNo').addEventListener('click', function () { UI.drawer.close(); });
          $('#pnSave').addEventListener('click', function () {
            var a = $('#pn1').value.trim(), b = $('#pn2').value.trim();
            if (!/^\d{4}$/.test(a)) { $('#pnErr').textContent = 'PIN — ровно 4 цифры'; return; }
            if (a !== b) { $('#pnErr').textContent = 'PIN не совпадает'; return; }
            UI.pin.hash(a).then(function (h) {
              Store.dispatch({ type: 'settings/patch', payload: { access: { pinHash: h } } });
              self.unlocked = true; UI.drawer.close(); self.renderSettings(); UI.toast('PIN установлен 🔒');
            });
          });
        });
    });
    if ($('#pinClear')) $('#pinClear').addEventListener('click', function () {
      Store.dispatch({ type: 'settings/patch', payload: { access: { pinHash: null } } });
      self.renderSettings(); UI.toast('PIN снят 🔓');
    });
    $('#setLock').addEventListener('input', function (e) {
      Store.dispatch({ type: 'settings/patch', payload: { access: { autoLockMin: +e.target.value } } });
      $('#setLockVal').textContent = e.target.value; save();
    });
    $('#aboutMethod').addEventListener('click', function () { $('#cab-method').scrollIntoView({ behavior: 'smooth' }); });
  },

  /* ---- tab 9: method ---- */
  renderMethod: function () {
    $('#methodGrid').innerHTML = Core.GAME_KEYS.map(function (k) {
      var i = Core.METHOD[k], g = Core.GAMES[k];
      return '<div class="infoSec" data-cursor="eye" id="method-' + k + '" style="--sec:' + g.color + '">' +
        '<h3>' + g.emoji + ' ' + g.name + ' <span class="tag">' + i.tag + '</span></h3>' +
        '<p><b>Цель:</b> ' + i.goal + '</p><p><b>Как играть:</b> ' + i.how + '</p><p><b>Совет:</b> ' + i.tip + '</p></div>';
    }).join('');
  }
};

/* ==================== settings application + mic UI ==================== */
function applySettings() {
  var s = S().settings;
  document.documentElement.dataset.theme = s.theme;
  document.documentElement.dataset.cursorSize = s.cursorSize;
  document.documentElement.dataset.motion = s.motion;
  AudioFX.muted = !s.sound; AudioFX.volume = s.volume; AudioFX.apply();
  if (typeof Music !== 'undefined') Music.apply(); /* фоновая тема по настройке */
  Mic.sens = s.mic.defaultSens;
  $$('.sensInput').forEach(function (i) { i.value = s.mic.defaultSens; });
  $$('.diffSelect').forEach(function (sel) { sel.value = s.difficulty[sel.dataset.game]; });
  Breath.on = s.pacer;
  $$('.pacerBtn').forEach(function (b) { b.classList.toggle('on', Breath.on); });
  $('#shipPacer').hidden = !Breath.on; $('#balPacer').hidden = !Breath.on;
  updateSoundUI(); updateMicUI(); UI.refreshHeader();
}
function updateSoundUI() { var b = $('#btnSound'); b.textContent = AudioFX.muted ? '🔇' : '🔊'; b.classList.toggle('off', AudioFX.muted); }
function updateMicUI() {
  var chip = $('#micChip');
  chip.classList.remove('on', 'req', 'err');
  if (Mic.enabled) chip.classList.add('on'); else if (Mic.requesting) chip.classList.add('req'); else if (Mic.denied) chip.classList.add('err');
  $$('.micToggle').forEach(function (b) {
    b.classList.remove('on', 'req', 'err');
    var L = b.querySelector('.micLong'), Sh = b.querySelector('.micShort');
    if (Mic.enabled) { b.classList.add('on'); L.textContent = '🎤 Микрофон включён'; Sh.textContent = '🎤 ВКЛ'; }
    else if (Mic.requesting) { b.classList.add('req'); L.textContent = '⏳ Разреши доступ…'; Sh.textContent = '🎤 ЗАПРОС…'; }
    else if (Mic.denied) { b.classList.add('err'); L.textContent = '🎤 Нет доступа — жми «Ветер»'; Sh.textContent = '🎤 НЕТ ДОСТУПА'; }
    else { L.textContent = '🎤 Включить микрофон'; Sh.textContent = '🎤 ВЫКЛ'; }
  });
  $$('.calBtn').forEach(function (b) { b.classList.toggle('on', Mic.cal > 0); });
  if (Screens.cur === 'syll') SyllGame.micNote();
  var ms = $('#setMicState'); if (ms) ms.textContent = Mic.enabled ? 'включён' : 'выключен';
  var mt = $('#setMicToggle'); if (mt) mt.textContent = Mic.enabled ? 'Выключить' : 'Включить';
}

```

## `js/ui/streak.js`

```javascript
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
```

## `js/ui/profile.js`

```javascript
/* js/ui/profile.js — экран «Профиль ребёнка» (в стиле ВК): обложка, аватар-эволюция,
   три линзы (🧒 ребёнок / 👩 родитель / 👩‍⚕️ специалист с PIN), тепловая карта игр,
   лента «Мой путь», дневник, кнопка «Сохранить в PDF» (window.print + css/print.css).
   Создаёт глобалы: UI.profile. Читает: Screens, Store/Core, Streak, Recorder,
   Achievements, childById/currentChild, Cabinet (PIN-хеш), Adapters, utils. */
'use strict';
UI.profile = {
  lens: 'child',        // активная линза; специалист — в памяти сессии
  unlocked: false,      // PIN специалиста вводится раз за сессию страницы

  open: function () { Screens.go('profile'); },

  /* ---------- данные ---------- */
  ages: function (p) {
    var age = Core.ageFromBirth(p.birthDate, 5, Adapters.now());
    return age + ' ' + plural(age, ['год', 'года', 'лет']);
  },
  levelInfo: function (p) {
    var lv = Core.levelOf(p.totalStars || Core.bankTotal(p));
    var next = null;
    for (var i = 0; i < Core.LEVELS.length; i++) { if (Core.LEVELS[i].min > (p.totalStars || 0)) { next = Core.LEVELS[i]; break; } }
    return { lv: lv, next: next, stars: p.totalStars || 0 };
  },
  diary: function (pid) {
    return S().sessions.filter(function (s) { return s.pid === pid; })
      .slice().sort(function (a, b) { return b.date - a.date; });
  },
  heat: function (pid) {
    var mine = S().sessions.filter(function (s) { return s.pid === pid; });
    var map = {};
    Core.gameAverages(mine).forEach(function (x) { map[x.key] = x.avg; });
    return Core.GAME_KEYS.map(function (k) {
      return { key: k, game: Core.GAMES[k], avg: map[k] == null ? null : map[k] };
    });
  },

  /* ---------- рендер ---------- */
  render: function () {
    var p = currentChild();
    if (!p) { UI.onboard.open(); return; }
    var root = $('#profRoot'), self = this;
    var lv = this.levelInfo(p);
    var lens = this.lens;

    root.innerHTML =
      '<div class="profCover" style="--pc:' + p.color + '">' +
        '<button class="profPrint" id="profPdf" title="Сохранить в PDF">🖨 PDF</button>' +
        '<div class="profAvaRow">' +
          '<span class="profAva">' + p.avatar + '<span class="profLvBadge">' + lv.lv.emoji + '</span></span>' +
          '<div class="profAvaSide">' +
            '<div class="profKids">' + S().profiles.map(function (k) {
              return '<button class="profKid' + (k.id === p.id ? ' on' : '') + '" data-pk="' + k.id + '" title="' + esc(k.name) + '">' + k.avatar + '</button>';
            }).join('') + '</div>' +
            '<div class="profLevelName">' + lv.lv.name + ' · ⭐ ' + lv.stars + '</div>' +
          '</div>' +
        '</div>' +
        '<h2 class="profName">' + esc(p.name) + ' <small>' + this.ages(p) + '</small></h2>' +
      '</div>' +
      '<div class="profTabs" role="tablist" aria-label="Линзы профиля">' +
        '<button role="tab" aria-selected="' + (lens === 'child') + '" data-lens="child">🧒 Ребёнок</button>' +
        '<button role="tab" aria-selected="' + (lens === 'parent') + '" data-lens="parent">👩 Родитель</button>' +
        '<button role="tab" aria-selected="' + (lens === 'spec') + '" data-lens="spec">👩‍⚕️ Специалист</button>' +
      '</div>' +
      '<div class="profBody" id="profBody"></div>';

    var body = $('#profBody');
    if (lens === 'child') body.innerHTML = this.childLens(p, lv);
    else if (lens === 'parent') body.innerHTML = this.parentLens(p);
    else body.innerHTML = this.specLens(p);

    /* общие обработчики */
    $$('#profRoot .profTabs [data-lens]').forEach(function (b) {
      b.addEventListener('click', function () {
        AudioFX.click();
        self.lens = b.dataset.lens;
        self.render();
      });
    });
    $$('#profRoot [data-pk]').forEach(function (b) {
      b.addEventListener('click', function () {
        AudioFX.click();
        Store.dispatch({ type: 'child/select', payload: b.dataset.pk });
        UI.refreshHeader(); self.render();
      });
    });
    $('#profPdf').addEventListener('click', function () {
      AudioFX.click();
      /* печатаем только профиль: режим включается классом на body (css/print.css) */
      document.body.classList.add('print-profile');
      var done = function () { document.body.classList.remove('print-profile'); window.removeEventListener('afterprint', done); };
      window.addEventListener('afterprint', done);
      window.print();
      setTimeout(done, 60000); /* на случай браузеров без afterprint */
    });

    if (lens === 'child') this.wireChild(p);
    if (lens === 'parent') this.wireParent(p);
    if (lens === 'spec') this.wireSpec(p);

    if (typeof Streak !== 'undefined') Streak.render();
  },

  /* ---------- линза: ребёнок ---------- */
  childLens: function (p, lv) {
    var info = typeof Streak !== 'undefined' ? Streak.info(p.id) : { current: 0, todayStars: 0, goal: 5, done: false };
    var tiles = Core.GAME_KEYS.map(function (k) {
      var g = Core.GAMES[k], best = p.best[k] || 0;
      return '<button class="profTile" data-play="' + k + '" style="--ac:' + g.color + '">' +
        '<span class="ptEmoji">' + g.emoji + '</span><b>' + esc(g.name) + '</b>' +
        '<span class="ptStars">' + [0, 1, 2].map(function (i) { return i < best ? '★' : '☆'; }).join('') + '</span></button>';
    }).join('');

    var feed = [];
    (p.achievementLog || []).slice(-10).reverse().forEach(function (a) {
      var cat = Achievements.byId ? Achievements.byId(a.id) : null;
      feed.push({ date: a.date, text: (cat ? cat.emoji + ' Награда: ' + cat.name : '🏅 Награда: ' + a.id) });
    });
    this.diary(p.id).slice(0, 6).forEach(function (s) {
      feed.push({ date: s.date, text: '🎮 Занятие: ' + s.entries.length + ' ' + plural(s.entries.length, ['игра', 'игры', 'игр']) + ' · ⭐ ' + Core.sessionStars(s) + (s.note ? ' · ' + s.note : '') });
    });
    feed.sort(function (a, b) { return new Date(b.date) - new Date(a.date); });
    feed = feed.slice(0, 12);

    return '<div class="profStatus">' +
        '<span>🔥 Серия: <b>' + info.current + '</b> ' + plural(info.current, ['день', 'дня', 'дней']) + '</span>' +
        '<span>Рекорд: <b>' + info.best + '</b></span>' +
      '</div>' +
      '<div class="profGoal"><div class="dgHead"><b>🎯 Цель на сегодня</b><span id="dgCount">' + info.todayStars + '/' + info.goal + ' ⭐</span></div>' +
      '<div class="dgBar"><i id="dgFill" style="transform:scaleX(' + Math.min(1, info.todayStars / info.goal) + ')"></i></div></div>' +
      '<div class="profLevelBar"><div class="dgHead"><b>' + lv.lv.emoji + ' ' + lv.lv.name + '</b><span>' +
        (lv.next ? 'до ' + lv.next.emoji + ' ' + lv.next.name + ': ещё ' + (lv.next.min - lv.stars) + ' ⭐' : 'максимум!') + '</span></div>' +
      '<div class="dgBar"><i style="transform:scaleX(' + this.levelProgress(lv) + ')"></i></div></div>' +
      '<div class="profGrid">' + tiles + '</div>' +
      '<h3 class="profH3">🛤 Мой путь</h3>' +
      '<div class="profFeed">' + (feed.length ? feed.map(function (f) {
        var d = new Date(f.date);
        return '<div class="profFeedRow"><small>' + d.toLocaleDateString('ru-RU') + ' ' + d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) + '</small><span>' + esc(f.text) + '</span></div>';
      }).join('') : '<div class="profEmpty">Пока пусто — сыграйте первую игру!</div>') + '</div>' +
      this.childRewards(p) +
      this.drawingGallery(p);
  },

  /* 🏆 Мои награды: ТОЛЬКО полученные — незаработанные ребёнок не видит */
  childRewards: function (p) {
    var log = p.achievementLog || [];
    var items = (p.achievements || []).map(function (id) {
      var a = Achievements.byId(id);
      if (!a) return '';
      var l = log.filter(function (x) { return x.id === id; })[0];
      var when = l ? new Date(l.date).toLocaleDateString('ru-RU') : '';
      return '<div class="sticker on"><div class="disc">' + a.emoji + '</div><small>' + esc(a.name) + '</small>' +
        (when ? '<em class="rwDate">' + when + '</em>' : '') + '</div>';
    }).join('');
    return '<h3 class="profH3">🏆 Мои награды <small class="profHint">' + (p.achievements || []).length + ' из ' + Achievements.catalog.length + '</small></h3>' +
      '<div class="rewardGrid">' + (items || '<div class="profEmpty">Награды появятся здесь, когда ты заработаешь их в играх! 🌟</div>') + '</div>';
  },

  /* 🎨 Мои рисунки: галерея из PaintStore (kesha_drawings_<pid>) */
  drawingGallery: function (p) {
    var list = (typeof PaintStore !== 'undefined') ? PaintStore.list(p.id) : [];
    var body = list.length
      ? list.slice().reverse().map(function (d) {
          var dt = new Date(d.date);
          return '<div class="drawingCard" data-draw="' + d.id + '" role="button" tabindex="0" aria-label="Открыть рисунок ' + esc(d.title) + '">' +
            '<img src="' + d.dataUrl + '" alt="Мой рисунок: ' + esc(d.title) + '" loading="lazy">' +
            '<span>' + esc(d.title) + ' • ' + dt.toLocaleDateString('ru-RU') + '</span>' +
          '</div>';
        }).join('')
      : '<div class="profEmpty">Пока пусто. Сыграй в «Мастерскую» и нарисуй шедевр! 🎨</div>';
    return '<h3 class="profH3">🎨 Мои рисунки</h3><div class="profGallery">' + body + '</div>';
  },
  levelProgress: function (lv) {
    if (!lv.next) return 1;
    var from = lv.lv.min, to = lv.next.min;
    return Math.max(0.04, Math.min(1, (lv.stars - from) / (to - from)));
  },
  wireChild: function (p) {
    var self = this;
    $$('#profBody [data-play]').forEach(function (b) {
      b.addEventListener('click', function () { AudioFX.click(); Screens.openGame(b.dataset.play); });
    });
    /* lightbox рисунка: просмотр на весь экран + удаление */
    $$('#profBody [data-draw]').forEach(function (card) {
      var open = function () {
        var list = PaintStore.list(p.id);
        var d = list.filter(function (x) { return x.id === card.dataset.draw; })[0];
        if (!d) return;
        var dt = new Date(d.date);
        AudioFX.click();
        UI.drawer.open('🎨 ' + d.title,
          '<img src="' + d.dataUrl + '" alt="Мой рисунок: ' + esc(d.title) + '" style="width:100%;border-radius:14px;background:#fff;border:2px solid var(--line)">' +
          '<p class="lead" style="margin-top:10px;">' + esc(d.title) + ' • ' + dt.toLocaleDateString('ru-RU') + ' ' + dt.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) + '</p>' +
          '<div class="dActions"><button class="btnG danger" id="drawDel">🗑 Удалить</button><button class="btnG" id="drawClose">Закрыть</button></div>',
          function () {
            $('#drawClose').addEventListener('click', function () { UI.drawer.close(); });
            $('#drawDel').addEventListener('click', function () {
              PaintStore.remove(p.id, d.id);
              UI.drawer.close();
              Toast.info('Рисунок удалён 🗑');
              self.render();
            });
          }, { wide: true });
      };
      card.addEventListener('click', open);
      card.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    });
  },

  /* ---------- линза: родитель ---------- */
  parentLens: function (p) {
    var spec = {};
    try { spec = JSON.parse(Adapters.storage.get('kesha_specialist') || '{}') || {}; } catch (e) {}
    var specBlock = spec.name
      ? '<div class="profCard" style="border-color:var(--sky);"><h3>👩‍⚕️ Ваш специалист</h3>' +
        '<div style="display:flex;gap:12px;margin-top:10px;"><div style="font-size:30px;">👩‍⚕️</div><div>' +
        '<b style="font-size:16px;">' + esc(spec.name) + '</b>' +
        '<p style="font-size:12px;color:var(--ink-soft);margin:2px 0;">' + esc(spec.edu || '') + (spec.exp ? ' • Стаж: ' + esc(spec.exp) + ' лет' : '') + '</p>' +
        (spec.quote ? '<p style="font-size:13px;font-style:italic;">«' + esc(spec.quote) + '»</p>' : '') +
        '</div></div></div>'
      : '';
    var rows = this.diary(p.id).map(function (s) {
      var d = new Date(s.date);
      return '<div class="profDiaryRow">' +
        '<div class="pdrDate">' + d.toLocaleDateString('ru-RU', { day: '2-digit', month: 'long' }) + '<small>' + d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) + ' · ' + s.minutes + ' мин</small></div>' +
        '<div class="pdrGames">' + (s.entries.map(function (e) { return '<span>' + Core.GAMES[e.game].emoji + ' ' + Core.GAMES[e.game].name + ' ' + '★'.repeat(e.stars) + '</span>'; }).join('') || '<span>без игр</span>') + '</div>' +
        (s.note ? '<div class="pdrNote">' + esc(s.note) + '</div>' : '') +
      '</div>';
    }).join('');
    return specBlock +
      '<div class="profCard"><h3>📝 Домашнее задание</h3>' +
      '<textarea class="inp profHw" id="profHw" rows="3" placeholder="Например: автоматизировать [Р] в слогах по 5 минут в день">' + esc(p.homework || '') + '</textarea>' +
      '<button class="btnP green" id="profHwSave">💾 Сохранить</button></div>' +
      '<div class="profCard" style="margin-top:14px;"><h3>✉️ Отправить задание родителю</h3>' +
      '<p style="font-size:13px;color:var(--text-dim);margin-bottom:10px;">Письмо сформируется в вашем почтовом клиенте.</p>' +
      '<input type="email" class="inp" id="parentEmail" placeholder="Email родителя (например, mama@mail.ru)" style="width:100%;margin-bottom:10px;">' +
      '<button class="btnP sky" id="sendHwBtn">Отправить на почту</button></div>' +
      '<h3 class="profH3">📔 Дневник занятий</h3>' +
      '<div class="profDiary">' + (rows || '<div class="profEmpty">Занятий пока не было.</div>') + '</div>' +
      this.allRewards(p) +
      this.dynamics(p);
  },

  /* 👩 Все 16 наград: полученные — золотые, остальные — под замком */
  allRewards: function (p) {
    var items = Achievements.catalog.map(function (a) {
      var on = p.achievements.indexOf(a.id) >= 0;
      return '<div class="sticker' + (on ? ' on' : '') + '" title="' + esc(a.name + ' — ' + a.description) + '">' +
        '<div class="disc">' + a.emoji + '</div>' + (on ? '' : '<span class="lock">🔒</span>') +
        '<small>' + esc(a.name) + '</small></div>';
    }).join('');
    return '<h3 class="profH3">🏆 Все награды <small class="profHint">получено ' + (p.achievements || []).length + ' из ' + Achievements.catalog.length + ' — на что стремиться</small></h3>' +
      '<div class="rewardGrid">' + items + '</div>';
  },

  /* 👩📈 Динамика: звёзды за 14 дней. Источники: занятия (история) + child.daily.days (текущая серия) */
  dynamics: function (p) {
    var d = Object.assign({}, (p.daily && p.daily.days) || {});
    /* занятия старше модуля серии живут только в sessions — агрегируем по дням, как в кабинете */
    this.diary(p.id).forEach(function (s) {
      var k = isoDay(new Date(s.date));
      d[k] = Math.max(d[k] || 0, Core.sessionStars(s));
    });
    var goal = (typeof Streak !== 'undefined' ? Streak.GOAL : 5);
    var days = [];
    var now = new Date();
    for (var i = 13; i >= 0; i--) {
      var dt = new Date(now.getTime() - i * 86400000);
      var key = isoDay(dt);
      days.push({ key: key, label: dt.getDate() + '.' + (dt.getMonth() + 1), stars: d[key] || 0 });
    }
    var maxV = Math.max(goal, Math.max.apply(null, days.map(function (x) { return x.stars; })));
    var W = 560, H = 170, pad = 26, bw = 26;
    var step = (W - pad * 2) / days.length;
    var y = function (v) { return H - 30 - (v / maxV) * (H - 55); };
    var bars = days.map(function (x, i) {
      var bx = pad + i * step + (step - bw) / 2;
      var by = y(x.stars), bh = (H - 30) - by;
      return (x.stars ? '<rect x="' + Math.round(bx) + '" y="' + Math.round(by) + '" width="' + bw + '" height="' + Math.max(3, Math.round(bh)) + '" rx="5" fill="' + (x.stars >= goal ? '#FFC53D' : '#0E7DC2') + '"/>' +
        '<text x="' + Math.round(bx + bw / 2) + '" y="' + Math.round(by - 6) + '" font-size="11" font-weight="900" text-anchor="middle" fill="#33200F">' + x.stars + '</text>' : '') +
        '<text x="' + Math.round(bx + bw / 2) + '" y="' + (H - 12) + '" font-size="10" font-weight="800" text-anchor="middle" fill="#6B4E33">' + x.label + '</text>';
    }).join('');
    var goalLine = '<line x1="' + pad + '" y1="' + Math.round(y(goal)) + '" x2="' + (W - pad) + '" y2="' + Math.round(y(goal)) + '" stroke="#E85D04" stroke-width="2" stroke-dasharray="6 6" opacity=".7"/>' +
      '<text x="' + (W - pad) + '" y="' + Math.round(y(goal) - 5) + '" font-size="10" font-weight="900" text-anchor="end" fill="#E85D04">цель ' + goal + '⭐</text>';
    var chartSvg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Звёзды за последние 14 дней" style="width:100%;height:auto">' +
      '<rect x="' + pad + '" y="' + (H - 30) + '" width="' + (W - pad * 2) + '" height="2" fill="#C9B896"/>' + goalLine + bars + '</svg>';

    /* календарь текущего месяца */
    var first = new Date(now.getFullYear(), now.getMonth(), 1);
    var shift = (first.getDay() + 6) % 7; /* Пн — первый день */
    var dim = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    var cells = '';
    for (var bl = 0; bl < shift; bl++) cells += '<i></i>';
    for (var dd = 1; dd <= dim; dd++) {
      var k = isoDay(new Date(now.getFullYear(), now.getMonth(), dd));
      var stars = d[k] || 0;
      cells += '<i class="calDay' + (stars >= goal ? ' goal' : stars > 0 ? ' played' : '') + (k === isoDay(now) ? ' today' : '') + '">' + dd + (stars ? '<b>' + stars + '</b>' : '') + '</i>';
    }
    var cal = '<div class="calGrid">' + ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map(function (w) { return '<i class="calW">' + w + '</i>'; }).join('') + cells + '</div>';

    var sessions = this.diary(p.id);
    var mins = sessions.reduce(function (a, s) { return a + (s.minutes || 0); }, 0);
    var kpi = '<div class="profStats">' +
      '<div class="statTile"><b>' + sessions.length + '</b><span>занятий</span></div>' +
      '<div class="statTile"><b>' + mins + '</b><span>минут всего</span></div>' +
      '<div class="statTile"><b>⭐ ' + sessions.reduce(function (a, s) { return a + Core.sessionStars(s); }, 0) + '</b><span>звёзд за занятия</span></div>' +
      '<div class="statTile"><b>🔥 ' + ((p.daily && p.daily.current) || 0) + '</b><span>серия дней</span></div>' +
    '</div>';

    return '<h3 class="profH3">📈 Динамика за 14 дней</h3>' +
      '<div class="profCard">' + chartSvg + '</div>' +
      kpi +
      '<h3 class="profH3">🗓 Календарь активности — ' + now.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' }) + '</h3>' +
      '<div class="profCard">' + cal +
      '<p class="profHint" style="margin-top:8px">🟡 — дневная цель закрыта, 🟢 — играли, цифра — заработанные звёзды</p></div>';
  },
  wireParent: function (p) {
    var btn = $('#profHwSave');
    if (btn) btn.addEventListener('click', function () {
      Store.dispatch({ type: 'child/update', payload: { id: p.id, patch: { homework: $('#profHw').value.trim() } } });
      Toast.info('Домашнее задание сохранено 📝');
    });
    var sendBtn = $('#sendHwBtn');
    if (sendBtn) sendBtn.addEventListener('click', function () {
      var email = $('#parentEmail').value.trim();
      var hwText = $('#profHw').value.trim();
      if (!email || !email.includes('@')) { Toast.show({ kind: 'warn', text: 'Введите корректный Email' }); return; }
      if (!hwText) { Toast.show({ kind: 'warn', text: 'Сначала сохраните задание' }); return; }
      var subject = encodeURIComponent('Домашнее задание для ' + p.name + ' от логопеда');
      var body = encodeURIComponent('Здравствуйте!\n\nЗадание для ' + p.name + ':\n\n' + hwText + '\n\n---\nОтправлено из приложения «Игры Попугая».\nСыграть в игры: ' + location.origin);
      window.location.href = 'mailto:' + email + '?subject=' + subject + '&body=' + body;
      Toast.info('Открываем почтовый клиент…');
    });
  },

  /* ---------- линза: специалист ---------- */
  specLens: function (p) {
    if (S().settings.access.pinHash && !this.unlocked) {
      return '<div class="profLock"><div class="profLockIcon">🔒</div>' +
        '<p class="lead">Раздел для специалиста. Введите PIN кабинета.</p>' +
        '<input type="password" inputmode="numeric" maxlength="4" class="inp profPin" id="profPin" placeholder="••••" autocomplete="off">' +
        '<button class="btnP sky" id="profPinGo">Войти</button><div class="profPinErr" id="profPinErr"></div></div>';
    }
    var sessions = this.diary(p.id);
    var mins = sessions.reduce(function (a, s) { return a + (s.minutes || 0); }, 0);
    var stars = sessions.reduce(function (a, s) { return a + Core.sessionStars(s); }, 0);
    var info = typeof Streak !== 'undefined' ? Streak.info(p.id) : { current: 0, best: 0 };
    var heat = this.heat(p.id).map(function (h) {
      var cls = h.avg == null ? 'none' : h.avg < 1.8 ? 'bad' : h.avg < 2.6 ? 'mid' : 'good';
      var label = h.avg == null ? 'нет данных' : h.avg.toFixed(1) + '★';
      return '<div class="heatTile ' + cls + '" title="' + esc(h.game.desc) + '"><b>' + h.game.emoji + ' ' + esc(h.game.name) + '</b><span>' + label + '</span></div>';
    }).join('');
    var clips = (typeof Recorder !== 'undefined' ? Recorder.clips : []).filter(function (c) { return c.pid === p.id; });
    var clipsHtml = clips.slice(-5).reverse().map(function (c, i) {
      return '<div class="clipRow"><small>' + new Date(c.startedAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) + ' · ' + Math.round(c.size / 1024) + ' КБ</small>' +
        '<audio controls preload="none" src="' + c.url + '"></audio></div>';
    }).join('');

    return '<div class="profStats">' +
        '<div class="statTile"><b>' + sessions.length + '</b><span>занятий</span></div>' +
        '<div class="statTile"><b>' + mins + '</b><span>минут всего</span></div>' +
        '<div class="statTile"><b>⭐ ' + stars + '</b><span>звёзд за занятия</span></div>' +
        '<div class="statTile"><b>🔥 ' + info.current + '</b><span>серия дней (рекорд ' + info.best + ')</span></div>' +
      '</div>' +
      '<h3 class="profH3">🌡 Тепловая карта игр</h3>' +
      '<p class="profHint">Красная плитка — игра «хромает»: средняя оценка ниже 1.8★. Жёлтая — 1.8–2.5★, зелёная — 2.6★ и выше.</p>' +
      '<div class="profHeat">' + heat + '</div>' +
      (clipsHtml ? '<h3 class="profH3">🎙 Попытки в микрофон (последние)</h3><div class="profClips">' + clipsHtml + '</div>' : '');
  },
  wireSpec: function (p) {
    var self = this;
    var go = $('#profPinGo');
    if (go) go.addEventListener('click', function () {
      var v = $('#profPin').value.trim();
      UI.pin.hash(v).then(function (h) {
        if (h === S().settings.access.pinHash) {
          self.unlocked = true; AudioFX.success(); self.render();
        } else { $('#profPinErr').textContent = 'Неверный PIN'; AudioFX.wrong(); $('#profPin').value = ''; }
      });
    });
    var pin = $('#profPin');
    if (pin) pin.addEventListener('keydown', function (e) { if (e.key === 'Enter') go.click(); });
  }
};
```

## `js/games/ship.js`

```javascript
/* js/games/ship.js — механический сплит из app.js, секции: GAME: ship. Контракт: глобалы в window. */
'use strict';
/* ==================== GAME: ship ==================== */
var ShipGame = {
  id: 'ship', name: Core.GAMES.ship.name, emoji: '⛵', color: Core.GAMES.ship.color, skill: Core.GAMES.ship.skill, desc: Core.GAMES.ship.desc,
  artBg: 'linear-gradient(160deg,#7ADCF5,#29B6E8 55%,#0E7DC2)', windSound: true,
  cv: $('#shipCanvas'), cx: null, W: 0, H: 0, g: null, st: null, ppm: 26,
  art: function () { return '<span class="art-ship"><svg viewBox="0 0 160 100"><circle cx="132" cy="20" r="13" fill="#FFC53D"/><path d="M0 78q20-10 40 0t40 0 40 0 40 0V100H0Z" fill="#0A5E96"/><path d="M0 84q20-8 40 0t40 0 40 0 40 0V100H0Z" fill="#063A5C"/><g><path d="M52 72q-4 12 8 14h40q12-2 8-14z" fill="#8A4B2A" stroke="#5C3016" stroke-width="2.5"/><rect x="78" y="24" width="4" height="50" fill="#5C3016"/><path d="M82 26q26 22 0 46z" fill="#FF7A1A" stroke="#B34702" stroke-width="2"/><path d="M80 22l18 5-18 5z" fill="#E84393"/></g></svg></span>'; },
  getDifficulty: function () { return S().settings.difficulty.ship; },
  start: function () {
    $('#shipHint').textContent = coarse ? 'Дуй в нижний край телефона 📱 Проплывай звёздные ворота, не прерывая выдох!' : Core.INTRO.ship;
    this.resize(); this.restart(); UI.autoCalibrate();
  },
  restart: function () {
    var c = cfg('ship'), stars = [], i;
    for (i = 0; i < c.count; i++) stars.push({ m: c.goal * (i + 1) / (c.count + 1), got: false, miss: false, fade: 0, i: i });
    this.st = {
      goal: c.goal, gate: c.gate, drag: c.drag, dist: 0, vel: 0, time: 0, phase: 'play', phaseT: 0, collected: 0, missed: 0, shown: false,
      stars: stars, total: c.count, streaks: [], foam: [], trail: [], hist: [], smooth: false, smoothRun: 0, smoothMax: 0, toastAt: 0, missToast: false,
      clouds: [{ x: .15, y: .14, s: 1, v: 7 }, { x: .55, y: .09, s: .7, v: 10 }, { x: .85, y: .2, s: 1.2, v: 5 }],
      gulls: [{ x: .3, y: .22, p: 0 }, { x: .7, y: .16, p: 2 }], spark: []
    };
    $('#shipSmooth').classList.remove('show');
    $('#shipGateMark').style.left = (c.gate * 100) + '%';
    UI.praise.breakStreak(); Breath.reset(); this.hud(true);
  },
  pause: function () { UI.releaseWind(); },
  resume: function () {},
  cleanup: function () { UI.releaseWind(); Breath.hideRest(); this.st = null; },
  resize: function () {
    var r = $('#shipStage').getBoundingClientRect();
    this.W = Math.max(300, r.width); this.H = Math.max(200, r.height);
    var d = Math.min(devicePixelRatio || 1, 2);
    this.cv.width = this.W * d; this.cv.height = this.H * d;
    this.cx = this.cv.getContext('2d'); this.cx.setTransform(d, 0, 0, d, 0, 0);
    var c = this.cx;
    var sky = c.createLinearGradient(0, 0, 0, this.H * .62); sky.addColorStop(0, '#6FD8F5'); sky.addColorStop(.6, '#A8E9FB'); sky.addColorStop(1, '#D8F6FF');
    var sea = c.createLinearGradient(0, this.H * .6, 0, this.H); sea.addColorStop(0, '#2BB0E8'); sea.addColorStop(.5, '#0E7DC2'); sea.addColorStop(1, '#084E80');
    this.g = { sky: sky, sea: sea };
  },
  hud: function (force) {
    var s = this.st, pct = clamp(s.dist / s.goal * 100, 0, 100);
    $('#shipProg').style.width = pct + '%'; $('#shipMark').style.left = pct + '%';
    var a = s.collected + '/' + s.total; if (force || this._ls !== a) { $('#shipStars').textContent = a; this._ls = a; }
    var b = Math.floor(s.time) + 'с'; if (force || this._lt !== b) { $('#shipTime').textContent = b; this._lt = b; }
  },
  seaY: function (t, m) { return this.H * .62 + Math.sin(t * 1.8 + m * .25) * 6; },
  update: function (dt, t, wind) {
    var s = this.st; if (!s) return;
    Breath.update(dt, wind, s.phase === 'play');
    var i, st;
    if (s.phase === 'play') {
      s.time += dt; s.vel += (wind * 30 - s.vel * s.drag) * dt;
      if (wind < .04) s.vel -= 2 * dt;
      s.vel = clamp(s.vel, -1.2, 20); s.dist = Math.max(0, s.dist + s.vel * dt);
      for (i = 0; i < s.stars.length; i++) {
        st = s.stars[i];
        if (st.got || st.miss) continue;
        if (Math.abs(st.m - s.dist) < 1.7) {
          if (wind >= s.gate) {
            st.got = true; s.collected++; AudioFX.collect();
            var sx = this.W * .32, sy = this.seaY(t, st.m) - 42;
            for (var k = 0; k < 8; k++) s.spark.push({ x: sx, y: sy, vx: (Adapters.random() - .5) * 240, vy: -40 - Adapters.random() * 180, t: 0, life: .7 });
            praise(UI.praise.hit() ? 'streak' : 'round');
          }
        } else if (s.dist > st.m + 1.7) {
          st.miss = true; s.missed++; AudioFX.miss(); UI.praise.breakStreak();
          if (!s.missToast) { s.missToast = true; UI.toast('Звезда уплыла — дуй у ворот! ⭐'); }
        }
      }
      s.hist.push(wind); if (s.hist.length > 90) s.hist.shift();
      if (s.hist.length > 60) {
        var m = s.hist.reduce(function (a, b) { return a + b; }, 0) / s.hist.length;
        var v = s.hist.reduce(function (a, b) { return a + (b - m) * (b - m); }, 0) / s.hist.length;
        s.smooth = m > .3 && v < .016;
      } else s.smooth = false;
      if (s.smooth) { s.smoothRun += dt; s.smoothMax = Math.max(s.smoothMax, s.smoothRun); } else s.smoothRun = 0;
      $('#shipSmooth').classList.toggle('show', s.smooth);
      if (s.smooth && t > s.toastAt) { s.toastAt = t + 10; UI.toast('Плавно! Так держать ✨'); }
      if (s.dist >= s.goal) { s.phase = 'won'; s.phaseT = 0; AudioFX.success(); if (s.missed === 0) praise('perfect'); }
    } else {
      s.phaseT += dt; s.vel = lerp(s.vel, 2, dt * 2); s.dist = Math.min(s.goal + 2.4, s.dist + s.vel * dt);
      if (s.phaseT > 1 && !s.shown) {
        s.shown = true;
        var metric = { time: s.time, collected: s.collected, total: s.total, smoothMax: s.smoothMax };
        var stars2 = Core.starsFor('ship', metric);
        var lines = ['Время: ' + Math.floor(s.time) + ' с', 'Ворота: ' + s.collected + '/' + s.total, 'Ровный выдох: ' + s.smoothMax.toFixed(1) + ' с'];
        award('ship', stars2, lines, metric);
        var self = this;
        KeshaVoice.say('ship.outtro', { fallbackText: Core.OUTRO.ship });
        UI.result.show({ emoji: '⛵', title: s.collected === s.total ? 'Вот это ветер!' : 'До острова доплыли!', stars: stars2, lines: lines, replay: function () { self.restart(); } });
      }
    }
    if (wind > .12 && Adapters.random() < wind * .9) s.streaks.push({ x: this.W + 20, y: this.H * (.1 + Adapters.random() * .45), len: 30 + Adapters.random() * 60, v: (300 + Adapters.random() * 350) * (.5 + wind), t: 0, life: .8 });
    s.streaks = s.streaks.filter(function (p) { p.t += dt; p.x -= p.v * dt; return p.t < p.life && p.x > -120; });
    if (s.vel > 3 && Adapters.random() < .5) s.foam.push({ x: this.W * .32 - 40, y: this.seaY(t, s.dist) + 22, vx: -s.vel * this.ppm * .35, vy: -6 - Adapters.random() * 24, t: 0, life: .6, r: 2 + Adapters.random() * 3 });
    s.foam = s.foam.filter(function (p) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 60 * dt; return p.t < p.life; });
    s.spark = s.spark.filter(function (p) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 500 * dt; return p.t < p.life; });
    s.stars.forEach(function (x) { if (x.miss) x.fade = Math.min(1, x.fade + dt); });
    if (s.smooth && s.vel > 2) { s.trail.push({ m: s.dist, t: t }); if (s.trail.length > 46) s.trail.shift(); } else if (s.trail.length) s.trail.shift();
    $('#shipGaugeFill').style.transform = 'scaleX(' + wind + ')';
    $('#shipWindPct').textContent = Math.round(wind * 100) + '%';
    this.hud(); this.draw(t, wind);
  },
  draw: function (t, wind) {
    var c = this.cx, W = this.W, H = this.H, s = this.st, cam = s.dist * this.ppm - W * .32, i;
    c.fillStyle = this.g.sky; c.fillRect(0, 0, W, H * .63);
    var g = c.createRadialGradient(W * .82, H * .13, 4, W * .82, H * .13, 90);
    g.addColorStop(0, '#FFF3C4'); g.addColorStop(.35, 'rgba(255,197,61,.85)'); g.addColorStop(1, 'rgba(255,197,61,0)');
    c.fillStyle = g; c.beginPath(); c.arc(W * .82, H * .13, 90, 0, TAU); c.fill();
    c.fillStyle = 'rgba(255,255,255,.92)';
    for (i = 0; i < s.clouds.length; i++) {
      var cl = s.clouds[i], x = ((cl.x * W + t * cl.v) % (W + 240)) - 120, y = cl.y * H;
      c.beginPath(); c.ellipse(x, y, 46 * cl.s, 17 * cl.s, 0, 0, TAU); c.ellipse(x - 30 * cl.s, y + 6, 28 * cl.s, 12 * cl.s, 0, 0, TAU); c.ellipse(x + 32 * cl.s, y + 7, 30 * cl.s, 13 * cl.s, 0, 0, TAU); c.fill();
    }
    c.strokeStyle = '#3A5568'; c.lineWidth = 2.5; c.lineCap = 'round';
    for (i = 0; i < s.gulls.length; i++) {
      var gu = s.gulls[i], gx = ((gu.x * W + t * 26) % (W + 80)) - 40, gy = gu.y * H + Math.sin(t * 1.3 + gu.p) * 10, f = Math.sin(t * 7 + gu.p) * 6;
      c.beginPath(); c.moveTo(gx - 11, gy); c.quadraticCurveTo(gx - 5, gy - 6 - f, gx, gy); c.quadraticCurveTo(gx + 5, gy - 6 - f, gx + 11, gy); c.stroke();
    }
    c.fillStyle = '#1E7A52'; c.beginPath(); c.moveTo(0, H * .6);
    for (var hx = 0; hx <= W; hx += 40) c.lineTo(hx, H * .6 - 14 - Math.sin((hx + cam * .15) * .012) * 16);
    c.lineTo(W, H * .63); c.lineTo(0, H * .63); c.fill();
    c.fillStyle = this.g.sea; c.fillRect(0, H * .6, W, H * .4);
    var ix = s.goal * this.ppm - cam + 70, iy = H * .62;
    if (ix < W + 260 && ix > -260) {
      c.fillStyle = '#F5D08C'; c.strokeStyle = '#D9A85C'; c.lineWidth = 3;
      c.beginPath(); c.ellipse(ix, iy + 16, 120, 30, 0, 0, TAU); c.fill(); c.stroke();
      c.strokeStyle = '#8A4B2A'; c.lineWidth = 9; c.beginPath(); c.moveTo(ix + 26, iy + 8); c.quadraticCurveTo(ix + 38, iy - 52, ix + 18, iy - 84); c.stroke();
      c.strokeStyle = '#2E9E4F'; c.lineWidth = 7;
      for (i = 0; i < 5; i++) {
        var a = -Math.PI * .15 - i * Math.PI * .2;
        c.beginPath(); c.moveTo(ix + 18, iy - 84); c.quadraticCurveTo(ix + 18 + Math.cos(a) * 46, iy - 98 + Math.sin(a) * 30, ix + 18 + Math.cos(a) * 66, iy - 76 + Math.sin(a) * 44); c.stroke();
      }
      c.strokeStyle = '#5C3016'; c.lineWidth = 4; c.beginPath(); c.moveTo(ix - 52, iy + 6); c.lineTo(ix - 52, iy - 56); c.stroke();
      c.fillStyle = '#E84393'; c.beginPath(); c.moveTo(ix - 52, iy - 56); c.lineTo(ix - 14, iy - 47); c.lineTo(ix - 52, iy - 38); c.closePath(); c.fill();
      this.parrotFace(c, ix - 14, iy - 4, 15);
      c.fillStyle = '#FFF6E3'; c.font = '900 14px Nunito, sans-serif'; c.textAlign = 'center'; c.fillText('ОСТРОВ', ix, iy + 44);
    }
    for (i = 0; i < s.stars.length; i++) {
      var st = s.stars[i], sx2 = st.m * this.ppm - cam;
      if (sx2 < -60 || sx2 > W + 60 || st.got) continue;
      var sy2 = this.seaY(t, st.m) - 42 + Math.sin(t * 2.4 + st.i) * 5 - st.fade * 40;
      c.save(); c.globalAlpha = 1 - st.fade;
      var ok = wind >= s.gate;
      c.setLineDash([7, 6]); c.lineWidth = 3;
      c.strokeStyle = st.miss ? 'rgba(180,180,180,.6)' : ok ? 'rgba(126,211,33,.95)' : 'rgba(255,197,61,.75)';
      c.beginPath(); c.arc(sx2, sy2, 26, 0, TAU); c.stroke(); c.setLineDash([]);
      if (!st.miss) { c.shadowColor = '#FFC53D'; c.shadowBlur = ok ? 18 : 10; }
      c.fillStyle = st.miss ? '#B9B2A4' : '#FFC53D'; c.strokeStyle = st.miss ? '#8E8779' : '#C88A0A'; c.lineWidth = 2;
      starPath(c, sx2, sy2, 14, t * .7 + st.i); c.fill(); c.stroke(); c.restore();
    }
    if (s.trail.length > 2) {
      c.lineCap = 'round';
      for (i = 1; i < s.trail.length; i++) {
        var ta = s.trail[i - 1], tb = s.trail[i];
        c.strokeStyle = 'hsla(' + ((t * 140 + i * 9) % 360) + ',90%,62%,' + (i / s.trail.length * .6) + ')'; c.lineWidth = 6;
        c.beginPath(); c.moveTo(ta.m * this.ppm - cam, this.seaY(ta.t, ta.m) + 18); c.lineTo(tb.m * this.ppm - cam, this.seaY(tb.t, tb.m) + 18); c.stroke();
      }
    }
    this.waveLine(c, t, cam, H * .62 + 8, 10, .02, 'rgba(255,255,255,.22)', 2.5);
    var shx = W * .32, shy = this.seaY(t, s.dist), tilt = Math.sin(t * 1.8 + s.dist * .25 + 1) * .045 + clamp(s.vel * .004, 0, .06);
    c.save(); c.translate(shx, shy); c.rotate(tilt);
    c.fillStyle = '#8A4B2A'; c.strokeStyle = '#5C3016'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(-48, 2); c.quadraticCurveTo(-52, 24, -30, 27); c.lineTo(34, 27); c.quadraticCurveTo(54, 22, 48, 2); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#FFC53D'; c.beginPath(); c.arc(0, 15, 5, 0, TAU); c.fill();
    c.fillStyle = '#5C3016'; c.fillRect(-2, -80, 4, 84);
    var bulge = 12 + wind * 30;
    var sg = c.createLinearGradient(0, -76, 44, -10); sg.addColorStop(0, '#FFA63E'); sg.addColorStop(1, '#E85D04');
    c.fillStyle = sg; c.strokeStyle = '#B34702'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(4, -76); c.quadraticCurveTo(4 + bulge, -42, 4, -10); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#E84393'; c.beginPath(); c.moveTo(0, -82); c.lineTo(22 + Math.sin(t * 9) * 4, -75); c.lineTo(0, -68); c.closePath(); c.fill();
    this.parrotFace(c, -26, -8, 11); c.restore();
    c.fillStyle = 'rgba(255,255,255,.85)';
    for (i = 0; i < s.foam.length; i++) { var fp = s.foam[i]; c.globalAlpha = 1 - fp.t / fp.life; c.beginPath(); c.arc(fp.x, fp.y, fp.r, 0, TAU); c.fill(); }
    c.globalAlpha = 1;
    for (i = 0; i < s.spark.length; i++) { var sp = s.spark[i]; c.globalAlpha = 1 - sp.t / sp.life; c.fillStyle = '#FFC53D'; starPath(c, sp.x, sp.y, 5, sp.t * 6); c.fill(); }
    c.globalAlpha = 1;
    this.waveFill(c, t, cam, H * .66, 13, .017, 'rgba(8,78,128,.55)', 1.4);
    this.waveFill(c, t, cam, H * .78, 15, .014, 'rgba(6,58,92,.7)', 1.9);
    for (i = 0; i < s.streaks.length; i++) {
      var wp = s.streaks[i];
      c.strokeStyle = 'rgba(255,255,255,' + ((1 - wp.t / wp.life) * .7) + ')'; c.lineWidth = 2.5;
      c.beginPath(); c.moveTo(wp.x, wp.y); c.quadraticCurveTo(wp.x + wp.len * .5, wp.y - 6, wp.x + wp.len, wp.y); c.stroke();
    }
  },
  waveLine: function (c, t, cam, y, amp, k, style, lw) {
    c.beginPath();
    for (var x = 0; x <= this.W; x += 14) { var yy = y + Math.sin((x + cam) * k + t * 2) * amp; if (x) c.lineTo(x, yy); else c.moveTo(x, yy); }
    c.strokeStyle = style; c.lineWidth = lw; c.stroke();
  },
  waveFill: function (c, t, cam, y, amp, k, style, sp) {
    c.beginPath(); c.moveTo(0, this.H);
    for (var x = 0; x <= this.W; x += 14) c.lineTo(x, y + Math.sin((x + cam) * k + t * 2 * sp) * amp);
    c.lineTo(this.W, this.H); c.closePath(); c.fillStyle = style; c.fill();
  },
  parrotFace: function (c, x, y, r) {
    c.save(); c.translate(x, y); c.lineWidth = Math.max(1.4, r * .13); c.strokeStyle = '#33200F';
    c.fillStyle = '#FFC53D'; c.beginPath(); c.moveTo(-r * .2, -r * .85); c.quadraticCurveTo(-r * .35, -r * 1.4, r * .05, -r * 1.5); c.quadraticCurveTo(r * .05, -r * 1.1, r * .15, -r * .85); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#E8332F'; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill(); c.stroke();
    c.fillStyle = '#FFF6E3'; c.beginPath(); c.ellipse(0, r * .3, r * .6, r * .45, 0, 0, TAU); c.fill();
    c.fillStyle = '#FFF'; c.beginPath(); c.arc(-r * .35, -r * .15, r * .2, 0, TAU); c.fill(); c.beginPath(); c.arc(r * .35, -r * .15, r * .2, 0, TAU); c.fill();
    c.fillStyle = '#33200F'; c.beginPath(); c.arc(-r * .32, -r * .12, r * .1, 0, TAU); c.fill(); c.beginPath(); c.arc(r * .38, -r * .12, r * .1, 0, TAU); c.fill();
    c.fillStyle = '#E8D9B8'; c.beginPath(); c.moveTo(-r * .1, r * .1); c.quadraticCurveTo(r * .55, r * .1, r * .5, r * .6); c.quadraticCurveTo(r * .45, r * .9, r * .05, r * .95); c.quadraticCurveTo(r * .25, r * .5, -r * .1, r * .1); c.closePath(); c.fill(); c.stroke();
    c.restore();
  }
};
$('#shipRestart').addEventListener('click', function () { AudioFX.click(); ShipGame.restart(); UI.toast('Новое плавание! ⛵'); });

```

## `js/games/balloon.js`

```javascript
/* js/games/balloon.js — механический сплит из app.js, секции: GAME: balloon. Контракт: глобалы в window. */
'use strict';
/* ==================== GAME: balloon (explicit round lifecycle) ==================== */
var balloonState = null, balloonRoundRaf = 0;
function balloonResetRound(i) {
  var s = balloonState, c = s.cfg;
  s.round = i;
  BalloonGame.clearCanvas();
  s.pressure = 0; s.hold = 0; s.popped = false; s.grew = 0; s.phase = 'play'; s.phaseT = 0; s.roundActive = false;
  s.targetP = BalloonGame.targets[i] * s.scale - 24;
  s.popP = s.targetP + c.pop * s.scale;
  $('#balNeedle').style.transform = 'scaleX(0)';
  $('#balPct').textContent = '0%';
  $('#balState').textContent = 'Дуй плавно…';
  var lo = (s.targetP - c.tol * s.scale) / s.popP * 100, hi = (s.targetP + c.tol * s.scale) / s.popP * 100;
  var z = $('#balZone'); z.style.left = clamp(lo, 0, 100) + '%'; z.style.width = clamp(hi - lo, 0, 100) + '%';
  $('#balRounds').textContent = s.done.map(function (d, k) { return d ? '✅' : (k === s.round ? '🎈' : '⚪'); }).join('');
  if (DEV) Adapters.assert(balloonState.pressure === 0, 'pressure reset on round start');
  if (balloonRoundRaf) Adapters.caf(balloonRoundRaf);
  balloonRoundRaf = Adapters.raf(function () {
    balloonRoundRaf = 0;
    if (balloonState === s && s.phase === 'play') s.roundActive = true;
  });
}
var BalloonGame = {
  id: 'balloon', name: Core.GAMES.balloon.name, emoji: '🎈', color: Core.GAMES.balloon.color, skill: Core.GAMES.balloon.skill, desc: Core.GAMES.balloon.desc,
  artBg: 'linear-gradient(160deg,#FF9ECF,#E84393 55%,#A61E68)', windSound: true,
  cv: $('#balCanvas'), cx: null, W: 0, H: 0, g: null, targets: [86, 112, 138, 160],
  art: function () { return '<span class="art-bal"><svg viewBox="0 0 100 120"><circle cx="50" cy="44" r="34" fill="none" stroke="#FFF6E3" stroke-width="2" stroke-dasharray="6 5" opacity=".8"/><ellipse cx="50" cy="46" rx="24" ry="27" fill="#FF6FB0" stroke="#A61E68" stroke-width="2.5"/><ellipse cx="41" cy="36" rx="7" ry="10" fill="#fff" opacity=".5"/><path d="M46 73l4 6 4-6z" fill="#A61E68"/><path d="M50 79q-8 16 2 34" fill="none" stroke="#FFF6E3" stroke-width="2"/></svg></span>'; },
  getDifficulty: function () { return S().settings.difficulty.balloon; },
  clearCanvas: function () {
    if (this.cx) this.cx.clearRect(0, 0, this.W, this.H);
    if (balloonState) { balloonState.shards.length = 0; balloonState.fly.x = 0; balloonState.fly.y = 0; }
  },
  start: function () {
    $('#balHint').textContent = coarse ? 'Дуй в нижний край телефона 📱 Ровно и мягко: до метки 🎯 и удержи!' : Core.INTRO.balloon;
    this.resize(); this.restart(); UI.autoCalibrate();
  },
  restart: function () {
    var c = cfg('balloon'), ff = [], i, done = [];
    for (i = 0; i < 12; i++) ff.push({ x: Adapters.random(), y: .1 + Adapters.random() * .6, p: Adapters.random() * TAU, s: .5 + Adapters.random() });
    for (i = 0; i < c.rounds; i++) done.push(false);
    balloonState = {
      cfg: c, round: 0, pressure: 0, hold: 0, popped: false, roundActive: false, phase: 'play', phaseT: 0, shown: false, pops: 0, grew: 0,
      shards: [], fly: { x: 0, y: 0 }, scale: clamp(Math.min(this.W || 600, this.H || 400) / 520, .6, 1.15), done: done, targetP: 1, popP: 2, ff: ff
    };
    $('#balPops').textContent = '0'; Breath.reset(); UI.praise.breakStreak();
    balloonResetRound(0);
  },
  pause: function () { UI.releaseWind(); },
  resume: function () {},
  cleanup: function () {
    UI.releaseWind(); Breath.hideRest();
    if (balloonRoundRaf) { Adapters.caf(balloonRoundRaf); balloonRoundRaf = 0; }
    balloonState = null;
  },
  resize: function () {
    var r = $('#balStage').getBoundingClientRect();
    this.W = Math.max(300, r.width); this.H = Math.max(200, r.height);
    var d = Math.min(devicePixelRatio || 1, 2);
    this.cv.width = this.W * d; this.cv.height = this.H * d;
    this.cx = this.cv.getContext('2d'); this.cx.setTransform(d, 0, 0, d, 0, 0);
    var c = this.cx, g = c.createLinearGradient(0, 0, 0, this.H);
    g.addColorStop(0, '#123B4A'); g.addColorStop(.5, '#3E2A56'); g.addColorStop(.82, '#7A2E5E'); g.addColorStop(1, '#241430');
    this.g = g;
    if (balloonState) balloonState.scale = clamp(Math.min(this.W, this.H) / 520, .6, 1.15);
  },
  update: function (dt, t, wind) {
    var s = balloonState; if (!s) return;
    var c = s.cfg, tol = c.tol * s.scale;
    Breath.update(dt, wind, s.phase === 'play');
    var inZone = s.pressure >= s.targetP - tol && s.pressure <= s.targetP + tol;
    if (s.phase === 'play' && s.roundActive) {
      var prev = s.pressure;
      s.pressure += wind * 54 * s.scale * dt;
      if (wind < .08) s.pressure = Math.max(0, s.pressure - 6 * s.scale * dt);
      s.grew = s.pressure - prev;
      if (inZone) {
        s.hold += dt;
        if (s.hold >= c.hold) {
          s.phase = 'fly'; s.roundActive = false; s.phaseT = 0; s.fly = { x: 0, y: 0 };
          AudioFX.success(); UI.confetti.burst(innerWidth * .56, innerHeight * .42, 22);
          praise(UI.praise.hit() ? 'streak' : 'round');
        }
      } else s.hold = Math.max(0, s.hold - dt * 1.6);
      /* Pop only when the round is live AND pressure actually grew this frame. */
      if (s.roundActive && s.grew > 0.001 && s.pressure >= s.popP) {
        s.popped = true; s.roundActive = false; s.phase = 'pop'; s.phaseT = 0; s.pops++;
        $('#balPops').textContent = s.pops; AudioFX.pop(); UI.mascot.pose('sad'); UI.praise.breakStreak();
        for (var i = 0; i < 30; i++) {
          var a = Adapters.random() * TAU, sp = 120 + Adapters.random() * 360;
          s.shards.push({ x: this.W * .56, y: this.H * .42, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 100, rot: Adapters.random() * TAU, vr: (Adapters.random() - .5) * 18, t: 0, life: .5 + Adapters.random() * .5, sz: 4 + Adapters.random() * 6 });
        }
        UI.toast('Ой, лопнул! Дуй мягче 🌬️');
      }
      if (s.phase === 'play') $('#balState').textContent = inZone ? 'Держи! ' + (c.hold - s.hold).toFixed(1) + 'с' : (s.pressure < s.targetP - tol ? 'Дуй плавно…' : 'Чуть сдуй! 😬');
    } else if (s.phase === 'pop') {
      s.phaseT += dt; $('#balState').textContent = 'Ой! 💥';
      if (s.phaseT > 1.15) balloonResetRound(s.round);
    } else if (s.phase === 'fly') {
      s.phaseT += dt; s.fly.y -= 150 * dt; s.fly.x = Math.sin(t * 3) * 14; $('#balState').textContent = 'Улетел! 🎉';
      if (s.phaseT > 1.5) {
        s.done[s.round] = true;
        if (s.round < c.rounds - 1) { balloonResetRound(s.round + 1); AudioFX.chime(); }
        else if (!s.shown) {
          s.shown = true; s.phase = 'won'; s.roundActive = false;
          var metric = { pops: s.pops, rounds: c.rounds };
          var stars = Core.starsFor('balloon', metric);
          if (s.pops === 0) praise('perfect');
          var lines = ['Шарики: ' + c.rounds + '/' + c.rounds, 'Лопнуло: ' + s.pops, 'Режим: ' + Core.DIFF_NAME[this.getDifficulty()]];
          award('balloon', stars, lines, metric);
          var self = this;
          KeshaVoice.say('balloon.outtro', { fallbackText: Core.OUTRO.balloon });
          UI.result.show({ emoji: '🎈', title: 'Все шарики готовы!', stars: stars, lines: lines, replay: function () { self.restart(); } });
        }
      }
    }
    s.shards = s.shards.filter(function (p) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 700 * dt; p.rot += p.vr * dt; return p.t < p.life; });
    $('#balNeedle').style.transform = 'scaleX(' + clamp(s.pressure / s.popP, 0, 1) + ')';
    $('#balPct').textContent = Math.round(s.pressure / Math.max(1, s.targetP) * 100) + '%';
    this.draw(t, wind, inZone && s.phase === 'play');
  },
  draw: function (t, wind, inZone) {
    var c = this.cx, W = this.W, H = this.H, s = balloonState, i;
    c.fillStyle = this.g; c.fillRect(0, 0, W, H);
    c.fillStyle = 'rgba(255,246,227,.8)';
    for (i = 0; i < 24; i++) { var x = (i * 97.3) % W, y = (i * 57.7) % (H * .4); c.globalAlpha = (.4 + .6 * Math.abs(Math.sin(t * 1.5 + i))) * .7; c.fillRect(x, y, 2, 2); }
    c.globalAlpha = 1;
    for (i = 0; i < s.ff.length; i++) {
      var f = s.ff[i], fx = f.x * W + Math.sin(t * .6 + f.p) * 30, fy = f.y * H + Math.cos(t * .5 + f.p) * 22, fa = .35 + .5 * Math.abs(Math.sin(t * 2 + f.p));
      var fg = c.createRadialGradient(fx, fy, 0, fx, fy, 7 * f.s);
      fg.addColorStop(0, 'rgba(255,220,120,' + fa + ')'); fg.addColorStop(1, 'rgba(255,220,120,0)');
      c.fillStyle = fg; c.beginPath(); c.arc(fx, fy, 7 * f.s, 0, TAU); c.fill();
    }
    c.fillStyle = '#0B2E22'; c.beginPath(); c.moveTo(0, H);
    for (var gx = 0; gx <= W; gx += 30) c.lineTo(gx, H - 26 - Math.sin(gx * .05) * 8);
    c.lineTo(W, H); c.closePath(); c.fill();
    var r = 24 + s.pressure, bx = W * .56 + s.fly.x, by = H * .42 + s.fly.y, tx = W * .17, ty = H - 58;
    c.save(); c.translate(tx, ty);
    c.strokeStyle = '#0E7DC2'; c.lineWidth = 8; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-38, 12); c.quadraticCurveTo(-62, 4 + Math.sin(t * 2) * 6, -58, -18); c.stroke();
    c.fillStyle = '#E8332F'; c.strokeStyle = '#33200F'; c.lineWidth = 3;
    c.beginPath(); c.ellipse(0, 4, 42, 34, 0, 0, TAU); c.fill(); c.stroke();
    c.fillStyle = '#FFC53D'; c.beginPath(); c.ellipse(6, 14, 20, 16, 0, 0, TAU); c.fill();
    c.fillStyle = '#0E7DC2'; c.beginPath(); c.ellipse(-22, 0, 14, 22, .4, 0, TAU); c.fill(); c.stroke();
    var wv = s.phase === 'fly' ? Math.sin(t * 10) * .5 : 0;
    c.save(); c.translate(28, -10); c.rotate(-.5 + wv);
    c.fillStyle = '#0E7DC2'; c.beginPath(); c.ellipse(14, -8, 18, 9, -.5, 0, TAU); c.fill(); c.stroke(); c.restore();
    ShipGame.parrotFace(c, -4, -42, 24); c.restore();
    if (s.phase === 'play') {
      c.strokeStyle = 'rgba(255,246,227,.85)'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(tx + 52, ty - 30); c.quadraticCurveTo((tx + 52 + bx) / 2 + Math.sin(t * 1.6) * 16, (ty - 30 + by + r * 1.12) / 2 + 20, bx, by + r * 1.12 + 6); c.stroke();
      c.setLineDash([10, 8]); c.strokeStyle = '#FFC53D'; c.lineWidth = 2.5;
      c.beginPath(); c.arc(W * .56, H * .42, s.targetP + 24, 0, TAU); c.stroke();
      c.setLineDash([4, 10]); c.strokeStyle = 'rgba(255,77,94,.4)'; c.lineWidth = 2;
      c.beginPath(); c.arc(W * .56, H * .42, s.popP + 24, 0, TAU); c.stroke(); c.setLineDash([]);
      c.fillStyle = '#FFC53D'; c.font = '900 13px Nunito, sans-serif'; c.textAlign = 'center'; c.fillText('🎯 метка', W * .56, H * .42 - s.targetP - 34);
    } else if (s.phase === 'fly') {
      c.strokeStyle = 'rgba(255,246,227,.85)'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(bx, by + r * 1.12 + 6); c.quadraticCurveTo(bx + Math.sin(t * 4) * 10, by + r * 1.12 + 34, bx - 6, by + r * 1.12 + 56); c.stroke();
    }
    if (s.phase === 'play' || s.phase === 'fly') {
      var bg = c.createRadialGradient(bx - r * .32, by - r * .38, r * .1, bx, by, r * 1.2);
      bg.addColorStop(0, '#FF9ECF'); bg.addColorStop(.55, '#E84393'); bg.addColorStop(1, '#A61E68');
      c.fillStyle = bg; c.strokeStyle = inZone ? '#7ED321' : '#8F1B57'; c.lineWidth = inZone ? 4 : 3;
      c.beginPath(); c.ellipse(bx, by, r, r * 1.12, 0, 0, TAU); c.fill(); c.stroke();
      c.fillStyle = 'rgba(255,255,255,.4)'; c.beginPath(); c.ellipse(bx - r * .34, by - r * .42, r * .2, r * .3, -.5, 0, TAU); c.fill();
      c.fillStyle = '#8F1B57'; c.beginPath(); c.moveTo(bx - 6, by + r * 1.12); c.lineTo(bx + 6, by + r * 1.12); c.lineTo(bx, by + r * 1.12 + 8); c.closePath(); c.fill();
      if (s.hold > 0) {
        c.strokeStyle = '#7ED321'; c.lineWidth = 7; c.lineCap = 'round';
        c.beginPath(); c.arc(bx, by, r + 16, -Math.PI / 2, -Math.PI / 2 + TAU * (s.hold / s.cfg.hold)); c.stroke();
      }
    }
    for (i = 0; i < s.shards.length; i++) {
      var p = s.shards[i];
      c.save(); c.globalAlpha = 1 - p.t / p.life; c.translate(p.x, p.y); c.rotate(p.rot);
      c.fillStyle = p.sz > 7 ? '#E84393' : '#FF6FB0'; c.fillRect(-p.sz / 2, -p.sz / 3, p.sz, p.sz * .66); c.restore();
    }
    if (wind > .1 && s.phase === 'play') {
      c.strokeStyle = 'rgba(180,230,255,' + wind * .7 + ')'; c.lineWidth = 2.5; c.lineCap = 'round';
      for (i = 0; i < 3; i++) {
        var ph = (t * 2.2 + i * .33) % 1, x0 = tx + 18, y0 = ty - 52;
        var wx = x0 + ph * (bx - x0 - 30), wy = y0 + ph * (by - y0) + Math.sin(ph * 9 + i) * 8;
        c.beginPath(); c.moveTo(wx, wy); c.quadraticCurveTo(wx + 12, wy - 4, wx + 24, wy); c.stroke();
      }
    }
  }
};
$('#balRestart').addEventListener('click', function () { AudioFX.click(); BalloonGame.restart(); UI.toast('Новые шарики! 🎈'); });

```

## `js/games/odd.js`

```javascript
/* js/games/odd.js — механический сплит из app.js, секции: GAME: odd one out. Контракт: глобалы в window. */
'use strict';
/* ==================== GAME: odd one out ==================== */
var OddGame = {
  id: 'odd', name: Core.GAMES.odd.name, emoji: '🧩', color: Core.GAMES.odd.color, skill: Core.GAMES.odd.skill, desc: Core.GAMES.odd.desc,
  artBg: 'linear-gradient(160deg,#C4E86B,#7ED321 55%,#4CA818)', st: null,
  art: function () { return '<span class="art-odd"><span>🍎</span><span>🍐</span><span>🍌</span><span>🥕</span></span>'; },
  getDifficulty: function () { return S().settings.difficulty.odd; },
  start: function () { $('#oddSound').value = S().settings.oddSound; this.restart(); },
  restart: function () {
    var c = cfg('odd'), snd = S().settings.oddSound;
    var pool = snd === 'all' ? Core.ODD_DATA : Core.ODD_DATA.filter(function (r) { return r.snd === snd; });
    if (!pool.length) pool = Core.ODD_DATA;
    var n = Math.min(c.rounds, pool.length);
    var rounds = shuffle(pool).slice(0, n).map(function (r) {
      var o = shuffle([0, 1, 2, 3]);
      return Object.assign({}, r, { items: o.map(function (i) { return r.it[i]; }), oddPos: o.indexOf(3) });
    });
    this.st = { cfg: c, rounds: rounds, idx: 0, phase: 'pick', wrong: 0, hint: false, total: 0, firstTry: 0, n: n };
    UI.praise.breakStreak();
    $('#oddSub').textContent = c.words ? 'Нажми на картинку, которая не подходит к трём другим' : 'Слова спрятаны: назови картинки сам, потом выбери лишнюю';
    this.renderRound();
  },
  pause: function () { KeshaVoice.stop(); },
  resume: function () {},
  cleanup: function () { KeshaVoice.stop(); this.st = null; },
  dots: function () {
    var s = this.st, box = $('#oddDots'); box.innerHTML = '';
    s.rounds.forEach(function (_, i) { var d = document.createElement('i'); if (i < s.idx) d.className = 'done'; else if (i === s.idx) d.className = 'cur'; box.appendChild(d); });
    $('#oddRoundLabel').textContent = Math.min(s.idx + 1, s.n) + '/' + s.n;
    $('#oddStars').textContent = s.total;
  },
  renderRound: function () {
    var self = this, s = this.st, r = s.rounds[s.idx];
    s.phase = 'pick'; s.wrong = 0; s.hint = false;
    var grid = $('#oddGrid'); grid.classList.remove('revealed'); grid.innerHTML = '';
    var colors = ['#FF7A1A', '#29B6E8', '#7ED321', '#E84393'];
    r.items.forEach(function (item, i) {
      var d = document.createElement('div');
      d.className = 'ocard'; d.setAttribute('role', 'button'); d.tabIndex = 0;
      d.style.setProperty('--cc', colors[i]);
      d.innerHTML = '<span class="key">' + (i + 1) + '</span><span class="em">' + item[0] + '</span>' +
        '<span class="wd' + (s.cfg.words ? '' : ' hidden') + '">' + (s.cfg.words ? esc(item[1]) : 'назови сам') + '</span>' +
        '<button class="say" aria-label="Послушать слово">🔊</button>';
      d.querySelector('.say').addEventListener('click', function (e) { e.stopPropagation(); KeshaVoice.sayText(item[1], {}); });
      d.addEventListener('click', function () { self.pick(i, d); });
      d.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); self.pick(i, d); } });
      grid.appendChild(d);
    });
    $('#oddBanner').hidden = true; $('#oddHintText').textContent = ''; $('#oddHintBtn').disabled = false;
    this.dots();
  },
  pick: function (i, el) {
    var s = this.st; if (!s || s.phase !== 'pick') return;
    var r = s.rounds[s.idx];
    if (i === r.oddPos) {
      s.phase = 'reveal';
      var stars = s.hint ? (s.cfg.freeHint ? 2 : 1) : Math.max(1, 3 - s.wrong);
      s.total += stars;
      var first = s.wrong === 0 && !s.hint;
      if (first) s.firstTry++;
      $('#oddGrid').classList.add('revealed'); el.classList.add('hit'); AudioFX.collect();
      var b = el.getBoundingClientRect(); UI.confetti.burst(b.left + b.width / 2, b.top + b.height / 2, 22);
      praise(first && UI.praise.hit() ? 'streak' : 'round');
      $('#oddCat').textContent = r.cat + ' • звук [' + r.snd + ']';
      $('#oddWhy').textContent = r.why; $('#oddSay').textContent = r.say;
      $('#oddBanner').hidden = false; $('#oddHintBtn').disabled = true;
      $('#oddNext').textContent = s.idx < s.n - 1 ? 'Дальше →' : 'Результаты 🏆';
      this.dots(); $('#oddBanner').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } else {
      s.wrong++; AudioFX.wrong(); UI.mascot.pose('sad'); UI.praise.breakStreak();
      el.classList.remove('wrong'); void el.offsetWidth; el.classList.add('wrong');
      $('#oddHintText').textContent = s.wrong >= 2 ? 'Возьми подсказку 💡' : 'Не то! Попробуй ещё 🪶';
    }
  },
  next: function () {
    var s = this.st; if (!s || s.phase !== 'reveal') return;
    AudioFX.click();
    if (s.idx < s.n - 1) { s.idx++; this.renderRound(); return; }
    var max = s.n * 3, metric = { total: s.total, max: max, firstTry: s.firstTry, rounds: s.n };
    var stars = Core.starsFor('odd', metric);
    if (s.firstTry === s.n) praise('perfect');
    var lines = ['Звёзды: ' + s.total + '/' + max, 'С первого раза: ' + s.firstTry + '/' + s.n, 'Режим: ' + Core.DIFF_NAME[this.getDifficulty()]];
    award('odd', stars, lines, metric);
    var self = this;
    KeshaVoice.say('odd.outtro', { fallbackText: Core.OUTRO.odd });
    UI.result.show({ emoji: '🧠', title: 'Отличная работа!', stars: stars, lines: lines, replay: function () { self.restart(); } });
  }
};
$('#oddNext').addEventListener('click', function () { OddGame.next(); });
$('#oddRestart').addEventListener('click', function () { AudioFX.click(); OddGame.restart(); });
$('#oddHintBtn').addEventListener('click', function () {
  var s = OddGame.st; if (!s || s.phase !== 'pick' || s.hint) return;
  s.hint = true; AudioFX.click(); $('#oddHintText').textContent = '💡 ' + s.rounds[s.idx].hint; $('#oddHintBtn').disabled = true;
});
$('#oddSayBtn').addEventListener('click', function () { var s = OddGame.st; if (s) KeshaVoice.sayText(s.rounds[s.idx].say, {}); });
$('#oddSound').addEventListener('change', function (e) {
  Store.dispatch({ type: 'settings/patch', payload: { oddSound: e.target.value } });
  AudioFX.click(); OddGame.restart();
});

```

## `js/games/rhythm.js`

```javascript
/* js/games/rhythm.js — механический сплит из app.js, секции: GAME: rhythm. Контракт: глобалы в window. */
'use strict';
/* ==================== GAME: rhythm ==================== */
var RhythmGame = {
  id: 'rhythm', name: Core.GAMES.rhythm.name, emoji: '🥁', color: Core.GAMES.rhythm.color, skill: Core.GAMES.rhythm.skill, desc: Core.GAMES.rhythm.desc,
  artBg: 'linear-gradient(160deg,#FFE9A8,#FFC53D 55%,#F5A623)', st: null, timers: [],
  art: function () { return '<span class="art-rhy"><i class="d1"></i><i class="d2"></i></span>'; },
  getDifficulty: function () { return S().settings.difficulty.rhythm; },
  clear: function () { this.timers.forEach(clearTimeout); this.timers = []; },
  later: function (fn, ms) { this.timers.push(setTimeout(fn, ms)); },
  start: function () { this.restart(); },
  restart: function () {
    this.clear();
    var c = cfg('rhythm');
    this.st = { cfg: c, pats: Core.RHY_PATTERNS.slice(0, c.count), lvl: 0, phase: 'idle', input: [], attempts: 0, first: 0 };
    $('#rFirst').textContent = '0'; UI.praise.breakStreak(); this.play();
  },
  pause: function () { this.clear(); },
  resume: function () { if (this.st && this.st.phase === 'listen') this.play(); },
  cleanup: function () { this.clear(); this.st = null; },
  levelUI: function () {
    var s = this.st;
    $('#rLevel').textContent = (s.lvl + 1) + '/' + s.cfg.count;
    var box = $('#rDotsLevel'); box.innerHTML = '';
    s.pats.forEach(function (_, i) { var d = document.createElement('i'); if (i < s.lvl) d.className = 'done'; else if (i === s.lvl) d.className = 'cur'; box.appendChild(d); });
    var dots = $('#rDots'); dots.innerHTML = '';
    s.pats[s.lvl].forEach(function (v) { var d = document.createElement('i'); d.className = v ? 'high' : 'low'; dots.appendChild(d); });
  },
  flash: function (v) {
    var pad = v ? $('#padHigh') : $('#padLow'), self = this;
    pad.classList.remove('flash'); void pad.offsetWidth; pad.classList.add('flash');
    this.later(function () { pad.classList.remove('flash'); }, 280);
    if (v) AudioFX.drumHigh(); else AudioFX.drumLow();
    var tg = $('#rParrot'); tg.classList.add('hit'); this.later(function () { tg.classList.remove('hit'); }, 140);
  },
  play: function () {
    var s = this.st, self = this;
    this.clear(); s.phase = 'listen'; s.input = [];
    $('#rPads').classList.add('locked');
    var ph = $('#rPhase'); ph.textContent = 'Слушай… 👂'; ph.className = 'rPhase listen';
    $('#rMsg').textContent = s.attempts ? 'Слушай ещё раз внимательно' : 'Кеша стучит — запоминай!';
    this.levelUI();
    var pat = s.pats[s.lvl], dots = $$('#rDots i');
    pat.forEach(function (v, i) {
      self.later(function () {
        self.flash(v); dots[i].classList.add('played');
        if (i === pat.length - 1) self.later(function () {
          s.phase = 'input'; $('#rPads').classList.remove('locked');
          ph.textContent = 'Твоя очередь! 🥁'; ph.className = 'rPhase go';
          $('#rMsg').textContent = 'Повтори ритм на барабанах';
          dots.forEach(function (d) { d.classList.remove('played'); });
          dots[0].classList.add('now'); AudioFX.chime();
        }, s.cfg.step);
      }, 600 + i * s.cfg.step);
    });
  },
  tap: function (v) {
    var s = this.st; if (!s || s.phase !== 'input') return;
    var self = this;
    this.flash(v);
    var pat = s.pats[s.lvl], idx = s.input.length, dots = $$('#rDots i');
    if (pat[idx] === v) {
      s.input.push(v); dots[idx].classList.remove('now'); dots[idx].classList.add('played');
      if (s.input.length < pat.length) dots[s.input.length].classList.add('now');
      if (s.input.length === pat.length) {
        s.phase = 'wait'; $('#rPads').classList.add('locked');
        var first = s.attempts === 0;
        if (first) { s.first++; $('#rFirst').textContent = s.first; }
        AudioFX.collect(); praise(first && UI.praise.hit() ? 'streak' : 'round');
        var ph = $('#rPhase'); ph.textContent = 'Верно! 🎉'; ph.className = 'rPhase go';
        this.later(function () {
          if (s.lvl < s.cfg.count - 1) { s.lvl++; s.attempts = 0; self.play(); }
          else {
            var metric = { first: s.first, count: s.cfg.count };
            var stars = Core.starsFor('rhythm', metric);
            if (s.first === s.cfg.count) praise('perfect');
            var lines = ['Узоры: ' + s.cfg.count + '/' + s.cfg.count, 'С первого раза: ' + s.first + '/' + s.cfg.count, 'Режим: ' + Core.DIFF_NAME[self.getDifficulty()]];
            award('rhythm', stars, lines, metric);
            KeshaVoice.say('rhythm.outtro', { fallbackText: Core.OUTRO.rhythm });
            UI.result.show({ emoji: '🥁', title: 'Ты — мастер ритма!', stars: stars, lines: lines, replay: function () { self.restart(); } });
          }
        }, 950);
      }
    } else {
      s.phase = 'wait'; s.attempts++; $('#rPads').classList.add('locked');
      AudioFX.wrong(); UI.mascot.pose('sad'); UI.praise.breakStreak();
      var ph2 = $('#rPhase'); ph2.textContent = 'Ой, не так 😅'; ph2.className = 'rPhase bad';
      $('#rMsg').textContent = 'Ничего! Послушай ещё раз';
      this.later(function () { self.play(); }, 1100);
    }
  }
};
$('#padLow').addEventListener('pointerdown', function (e) { e.preventDefault(); RhythmGame.tap(0); });
$('#padHigh').addEventListener('pointerdown', function (e) { e.preventDefault(); RhythmGame.tap(1); });
$('#rRestart').addEventListener('click', function () { AudioFX.click(); RhythmGame.restart(); });

```

## `js/games/hard.js`

```javascript
/* js/games/hard.js — механический сплит из app.js, секции: GAME: hard / soft. Контракт: глобалы в window. */
'use strict';
/* ==================== GAME: hard / soft ==================== */
var HardGame = {
  id: 'hard', name: Core.GAMES.hard.name, emoji: '🪨', color: Core.GAMES.hard.color, skill: Core.GAMES.hard.skill, desc: Core.GAMES.hard.desc,
  artBg: 'linear-gradient(160deg,#D9A8C9,#B0568C 55%,#7A2E5E)', st: null, _t: null,
  art: function () { return '<span class="art-hard"><span class="h1">🪨</span><span class="h2">🌿</span></span>'; },
  getDifficulty: function () { return S().settings.difficulty.hard; },
  start: function () { this.restart(); },
  restart: function () {
    clearTimeout(this._t); KeshaVoice.stop();
    var c = cfg('hard'), rounds = shuffle(Core.HARD_POOLS[c.pool]).slice(0, c.n);
    this.st = { cfg: c, rounds: rounds, idx: 0, phase: 'ask', errors: 0, n: rounds.length };
    $('#hardErr').textContent = '0'; UI.praise.breakStreak(); this.renderRound();
  },
  pause: function () { clearTimeout(this._t); KeshaVoice.stop(); $('#hardParrot').classList.remove('speaking'); },
  resume: function () { if (this.st && this.st.phase === 'ask') this.say(); },
  cleanup: function () { clearTimeout(this._t); KeshaVoice.stop(); this.st = null; },
  dots: function () {
    var s = this.st, box = $('#hardDots'); box.innerHTML = '';
    s.rounds.forEach(function (_, i) { var d = document.createElement('i'); if (i < s.idx) d.className = 'done'; else if (i === s.idx) d.className = 'cur'; box.appendChild(d); });
    $('#hardRoundLabel').textContent = Math.min(s.idx + 1, s.n) + '/' + s.n;
  },
  notice: function () {
    var n = $('#hardNotice'), tx = $('#hardNoticeText'), b = $('#hardNoticeBtn'), st = S().settings;
    if (!Adapters.speech()) { n.hidden = false; tx.textContent = 'Озвучка недоступна — читаем слово глазами.'; b.hidden = true; return; }
    if (AudioFX.muted || !st.voice.enabled) { n.hidden = false; tx.textContent = 'Звук или озвучка выключены — игра про слух!'; b.hidden = false; return; }
    n.hidden = true;
  },
  renderRound: function () {
    var s = this.st, self = this;
    s.phase = 'ask';
    $('#hardWord').innerHTML = '<span class="mystery">? ? ?</span>';
    $('#hardBanner').hidden = true; $('#hardBtns').classList.remove('locked');
    $('#hmHard').classList.remove('right', 'wrongPick'); $('#hmSoft').classList.remove('right', 'wrongPick');
    this.notice(); this.dots();
    this._t = setTimeout(function () { self.say(); }, 450);
  },
  say: function () {
    var s = this.st; if (!s || s.phase !== 'ask') return;
    this.notice();
    var item = s.rounds[s.idx];
    if (!Adapters.speech() || AudioFX.muted || !S().settings.voice.enabled) { $('#hardWord').innerHTML = this.markup(item); return; }
    var p = $('#hardParrot'); p.classList.add('speaking');
    KeshaVoice.sayText(item.t, { rate: s.cfg.rate, onEnd: function () { p.classList.remove('speaking'); } });
    setTimeout(function () { p.classList.remove('speaking'); }, 1200);
    if (s.cfg.noise) AudioFX.noise({ d: 1.1, v: .05, f: 900 });
  },
  markup: function (item) {
    var i = item.t.indexOf(item.c);
    return i < 0 ? esc(item.t) : esc(item.t.slice(0, i)) + '<b>' + esc(item.c) + '</b>' + esc(item.t.slice(i + 1));
  },
  answer: function (softPick) {
    var s = this.st; if (!s || s.phase !== 'ask') return;
    s.phase = 'reveal'; clearTimeout(this._t); KeshaVoice.stop(); $('#hardParrot').classList.remove('speaking');
    var item = s.rounds[s.idx], correct = item.soft === softPick;
    var picked = softPick ? $('#hmSoft') : $('#hmHard'), other = softPick ? $('#hmHard') : $('#hmSoft');
    $('#hardBtns').classList.add('locked'); $('#hardWord').innerHTML = this.markup(item);
    if (correct) {
      picked.classList.add('right'); AudioFX.collect();
      var b = picked.getBoundingClientRect(); UI.confetti.burst(b.left + b.width / 2, b.top + b.height / 2, 20);
      praise(UI.praise.hit() ? 'streak' : 'round');
    } else {
      s.errors++; $('#hardErr').textContent = s.errors;
      picked.classList.add('wrongPick'); other.classList.add('right');
      AudioFX.wrong(); UI.mascot.pose('sad'); UI.praise.breakStreak();
    }
    $('#hardCat').textContent = (item.soft ? 'Мягкий согласный' : 'Твёрдый согласный') + (correct ? ' • верно ✅' : ' • запомни 👇');
    $('#hardCat').style.background = item.soft ? 'var(--leaf-deep)' : 'var(--sea)';
    $('#hardExplain').textContent = item.soft
      ? 'Слышишь [' + item.c + "'] — язык поднимается к нёбу, звук мягкий. «" + item.t + '» — как травка 🌿'
      : 'Слышишь [' + item.c + '] — язык у верхних зубов, звук твёрдый. «' + item.t + '» — как камень 🪨';
    $('#hardBanner').hidden = false;
    $('#hardNext').textContent = s.idx < s.n - 1 ? 'Дальше →' : 'Результаты 🏆';
    $('#hardBanner').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  },
  next: function () {
    var s = this.st; if (!s || s.phase !== 'reveal') return;
    AudioFX.click();
    if (s.idx < s.n - 1) { s.idx++; this.renderRound(); return; }
    var metric = { errors: s.errors, rounds: s.n, diff: this.getDifficulty() };
    var stars = Core.starsFor('hard', metric);
    if (s.errors === 0) praise('perfect');
    var lines = ['Ошибки: ' + s.errors + '/' + s.n, 'Режим: ' + Core.DIFF_NAME[this.getDifficulty()]];
    award('hard', stars, lines, metric);
    var self = this;
    KeshaVoice.say('hard.outtro', { fallbackText: Core.OUTRO.hard });
    UI.result.show({ emoji: '🪨', title: s.errors === 0 ? 'Слух как у орла!' : 'Хорошая тренировка!', stars: stars, lines: lines, replay: function () { self.restart(); } });
  }
};
$('#hmHard').addEventListener('click', function () { HardGame.answer(false); });
$('#hmSoft').addEventListener('click', function () { HardGame.answer(true); });
$('#hardRepeat').addEventListener('click', function () { AudioFX.click(); HardGame.say(); });
$('#hardNext').addEventListener('click', function () { HardGame.next(); });
$('#hardRestart').addEventListener('click', function () { AudioFX.click(); HardGame.restart(); });
$('#hardNoticeBtn').addEventListener('click', function () {
  if (AudioFX.muted) AudioFX.toggle();
  if (!S().settings.voice.enabled) Store.dispatch({ type: 'settings/patch', payload: { voice: { enabled: true } } });
  HardGame.notice(); HardGame.say();
});

```

## `js/games/syll.js`

```javascript
/* js/games/syll.js — механический сплит из app.js, секции: GAME: syllable paths. Контракт: глобалы в window. */
'use strict';
/* ==================== GAME: syllable paths ==================== */
var SyllGame = {
  id: 'syll', name: Core.GAMES.syll.name, emoji: '👏', color: Core.GAMES.syll.color, skill: Core.GAMES.syll.skill, desc: Core.GAMES.syll.desc,
  artBg: 'linear-gradient(160deg,#FFC99A,#FF9243 55%,#E85D04)', st: null, timers: [],
  art: function () { return '<span class="art-syll"><i></i><i></i><i></i><i></i></span>'; },
  getDifficulty: function () { return S().settings.difficulty.syll; },
  clear: function () { this.timers.forEach(clearTimeout); this.timers = []; },
  later: function (fn, ms) { this.timers.push(setTimeout(fn, ms)); },
  start: function () { this.restart(); this.micNote(); },
  restart: function () {
    this.clear();
    var c = cfg('syll');
    this.st = { cfg: c, rounds: shuffle(Core.SYLL_POOLS[c.pool]).slice(0, 6), idx: 0, phase: 'idle', taps: [], expected: [], perfect: 0, exact: 0, total: 0, tempo: c.tempo };
    $('#syllPerfect').textContent = '0'; UI.praise.breakStreak(); this.startRound(0);
  },
  pause: function () { this.clear(); $('#syllPad').classList.remove('beat'); },
  resume: function () { if (this.st && (this.st.phase === 'listen' || this.st.phase === 'repeat')) this.startRound(this.st.idx); },
  cleanup: function () { this.clear(); this.st = null; },
  micNote: function () { $('#syllMicState').textContent = Mic.enabled ? 'ловим слоги ✅' : 'микрофон выкл'; },
  dots: function () {
    var s = this.st, box = $('#syllDots'); box.innerHTML = '';
    s.rounds.forEach(function (_, i) { var d = document.createElement('i'); if (i < s.idx) d.className = 'done'; else if (i === s.idx) d.className = 'cur'; box.appendChild(d); });
    $('#syllRoundLabel').textContent = Math.min(s.idx + 1, 6) + '/6';
  },
  startRound: function (i) {
    var s = this.st, self = this;
    this.clear(); s.idx = i; s.taps = []; s.expected = []; s.phase = 'listen';
    s.tempo = Math.max(380, s.cfg.tempo - s.cfg.accel * i);
    var word = s.rounds[i], parts = word.w.split('-'); s.parts = parts;
    $('#syllWordEm').textContent = word.em; $('#syllWordText').textContent = word.w;
    var track = $('#syllTrack'); track.innerHTML = '';
    parts.forEach(function (p) { var d = document.createElement('div'); d.className = 'stone'; d.textContent = p; track.appendChild(d); });
    var ph = $('#syllPhase'); ph.textContent = 'Слушай… 👂'; ph.className = 'rPhase listen';
    $('#syllMsg').textContent = 'Кеша хлопает: ' + word.w + '. Темп ' + s.tempo + ' мс.';
    $('#syllPad').classList.add('locked'); this.dots();
    var stones = $$('#syllTrack .stone');
    parts.forEach(function (_, k) {
      self.later(function () {
        AudioFX.clap();
        var st = stones[k]; st.classList.add('clap', 'wave');
        var p = $('#syllParrot'); p.classList.add('hit');
        self.later(function () { st.classList.remove('clap', 'wave'); p.classList.remove('hit'); }, 260);
        if (k === parts.length - 1) self.later(function () { self.beginRepeat(); }, s.tempo);
      }, 600 + k * s.tempo);
    });
  },
  beginRepeat: function () {
    var s = this.st, self = this;
    s.phase = 'repeat'; s.taps = [];
    var ph = $('#syllPhase'); ph.textContent = 'Твоя очередь! 👏'; ph.className = 'rPhase go';
    $('#syllMsg').textContent = 'Хлопай в такт: пробел, кнопка или голосом 🎤';
    $('#syllPad').classList.remove('locked');
    var t0 = Adapters.perf() + s.tempo;
    s.expected = s.parts.map(function (_, k) { return t0 + k * s.tempo; });
    var pad = $('#syllPad');
    s.expected.forEach(function (tm) {
      self.later(function () {
        if (s.phase !== 'repeat') return;
        AudioFX.tick(); pad.classList.add('beat'); self.later(function () { pad.classList.remove('beat'); }, 200);
      }, Math.max(0, tm - Adapters.perf()));
    });
    this.later(function () {
      if (s.phase !== 'repeat') return;
      var stones = $$('#syllTrack .stone');
      while (s.taps.length < s.parts.length) { stones[s.taps.length].classList.add('mid', 'wave'); s.taps.push(false); }
      self.completeRound();
    }, Math.max(0, s.expected[s.parts.length - 1] - Adapters.perf()) + s.tempo * 1.6);
  },
  tap: function () {
    var s = this.st; if (!s || s.phase !== 'repeat' || s.taps.length >= s.parts.length) return;
    var self = this, k = s.taps.length, ok = Math.abs(Adapters.perf() - s.expected[k]) <= 120;
    s.taps.push(ok);
    var st = $$('#syllTrack .stone')[k]; st.classList.add(ok ? 'ok' : 'mid', 'wave');
    AudioFX.clap(); buzz(10);
    var pad = $('#syllPad'); pad.classList.add('flash'); this.later(function () { pad.classList.remove('flash'); }, 180);
    if (s.taps.length === s.parts.length) this.later(function () { self.completeRound(); }, 260);
  },
  completeRound: function () {
    var s = this.st; if (s.phase !== 'repeat') return;
    var self = this;
    s.phase = 'done'; this.clear(); $('#syllPad').classList.add('locked');
    var allOk = s.taps.every(Boolean);
    s.exact += s.taps.filter(Boolean).length; s.total += s.taps.length;
    if (allOk) {
      s.perfect++; $('#syllPerfect').textContent = s.perfect; AudioFX.collect();
      $('#syllPhase').textContent = 'Точно в такт! 🎯'; $('#syllPhase').className = 'rPhase go';
      praise(UI.praise.hit() ? 'streak' : 'round');
    } else {
      AudioFX.chime(); UI.praise.breakStreak();
      $('#syllPhase').textContent = 'Хорошо! Жёлтые — чуть мимо такта'; $('#syllPhase').className = 'rPhase listen';
      praise('round', { text: 'Хорошо! Ещё точнее 🎯' });
    }
    this.later(function () {
      if (s.idx < 5) self.startRound(s.idx + 1);
      else {
        var metric = { perfect: s.perfect, exact: s.exact, total: s.total };
        var stars = Core.starsFor('syll', metric);
        if (s.perfect === 6) praise('perfect');
        var pct = Math.round(s.exact / Math.max(1, s.total) * 100);
        var lines = ['Слов: 6/6', 'Точных хлопков: ' + s.exact + '/' + s.total + ' (' + pct + '%)', 'Идеальных слов: ' + s.perfect + '/6'];
        award('syll', stars, lines, metric);
        KeshaVoice.say('syll.outtro', { fallbackText: Core.OUTRO.syll });
        UI.result.show({ emoji: '👏', title: 'Дорожка пройдена!', stars: stars, lines: lines, replay: function () { self.restart(); } });
      }
    }, 950);
  },
  update: function () { var s = this.st; if (s && s.phase === 'repeat' && Mic.enabled && Mic.onset) this.tap(); }
};
$('#syllPad').addEventListener('pointerdown', function (e) { e.preventDefault(); SyllGame.tap(); });
$('#syllRestart').addEventListener('click', function () { AudioFX.click(); SyllGame.restart(); });

```

## `js/games/math.js`

```javascript
/* js/games/math.js — механический сплит из app.js, секции: GAME: math. Контракт: глобалы в window. */
'use strict';
/* ==================== GAME: math ==================== */
var MathGame = {
  id: 'math', name: Core.GAMES.math.name, emoji: '🐛', color: Core.GAMES.math.color, skill: Core.GAMES.math.skill, desc: Core.GAMES.math.desc,
  artBg: 'linear-gradient(160deg,#9FE3C4,#38B87C 55%,#0C8A5A)', st: null, _t: null,
  art: function () { return '<span class="art-math"><span class="row"><span>🍎</span><span>🍎</span><span>🍎</span></span><b>1 2 3</b></span>'; },
  getDifficulty: function () { return S().settings.difficulty.math; },
  start: function () { this.restart(); },
  restart: function () {
    clearTimeout(this._t); KeshaVoice.stop();
    var c = cfg('math'), mode = S().settings.mathMode, base = (Adapters.now() % 100000) | 0, rounds = [];
    for (var i = 0; i < c.n; i++) rounds.push(Core.generateMathRound(mode, this.getDifficulty(), base + i * 977 + 13));
    this.st = { cfg: c, rounds: rounds, idx: 0, errors: 0, phase: 'ask', n: rounds.length, firstTry: 0, wrongThis: 0 };
    $('#mathErr').textContent = '0'; UI.praise.breakStreak(); this.syncMode(); this.renderRound();
  },
  syncMode: function () {
    var easy = this.getDifficulty() === 'easy', sel = $('#mathMode');
    Array.prototype.forEach.call(sel.options, function (o) { o.disabled = easy && (o.value === 'pattern' || o.value === 'shape'); });
    if (easy && (sel.value === 'pattern' || sel.value === 'shape')) {
      sel.value = 'mix'; Store.dispatch({ type: 'settings/patch', payload: { mathMode: 'mix' } });
    }
    sel.value = S().settings.mathMode;
  },
  pause: function () { clearTimeout(this._t); KeshaVoice.stop(); $('#mathParrot').classList.remove('speaking'); },
  resume: function () { if (this.st && this.st.phase === 'ask') this.say(); },
  cleanup: function () { clearTimeout(this._t); KeshaVoice.stop(); this.st = null; },
  dots: function () {
    var s = this.st, box = $('#mathDots'); box.innerHTML = '';
    s.rounds.forEach(function (_, i) { var d = document.createElement('i'); if (i < s.idx) d.className = 'done'; else if (i === s.idx) d.className = 'cur'; box.appendChild(d); });
    $('#mathRoundLabel').textContent = Math.min(s.idx + 1, s.n) + '/' + s.n;
  },
  renderRound: function () {
    var s = this.st, self = this, r = s.rounds[s.idx];
    s.phase = 'ask'; s.wrongThis = 0;
    $('#mathIcon').textContent = r.icon; $('#mathPrompt').textContent = r.prompt;
    $('#mathFeedback').textContent = ''; $('#mathOptions').classList.remove('locked');
    var stage = $('#mathStage'); stage.innerHTML = '';
    if (r.mode === 'count') {
      var box = document.createElement('div'); box.className = 'mathItems';
      r.items.forEach(function (e, i) { var sp = document.createElement('span'); sp.textContent = e; sp.style.animationDelay = (i * .06) + 's'; box.appendChild(sp); });
      stage.appendChild(box);
    } else if (r.mode === 'compare') {
      var wrap = document.createElement('div'); wrap.className = 'mathClouds';
      r.groups.forEach(function (g) {
        var cl = document.createElement('div'); cl.className = 'mathCloud';
        var html = '<b>' + g.label + '</b>';
        for (var i = 0; i < g.n; i++) html += '<span>' + g.emoji + '</span>';
        cl.innerHTML = html; wrap.appendChild(cl);
      });
      stage.appendChild(wrap);
    } else if (r.mode === 'pattern') {
      var row = document.createElement('div'); row.className = 'mathRow';
      r.sequence.forEach(function (e) { var sp = document.createElement('span'); sp.textContent = e; row.appendChild(sp); });
      var miss = document.createElement('div'); miss.className = 'miss'; miss.textContent = '?'; row.appendChild(miss);
      stage.appendChild(row);
    } else {
      var sm = document.createElement('div'); sm.className = 'mathSample';
      sm.innerHTML = '<small>Такой же:</small><span style="font-size:' + (r.sample.big ? 54 : 34) + 'px;line-height:1">' + r.sample.emoji + '</span>';
      stage.appendChild(sm);
    }
    var opts = $('#mathOptions'); opts.innerHTML = '';
    r.options.forEach(function (o, i) {
      var b = document.createElement('button'); b.className = 'mathOpt'; b.dataset.i = i;
      if (o.emoji) b.innerHTML = '<span class="em" style="font-size:' + (o.big === undefined ? 38 : (o.big ? 46 : 28)) + 'px">' + o.emoji + '</span><small>' + (i + 1) + '</small>';
      else b.innerHTML = esc(o.label) + (o.sub ? '<small>' + esc(o.sub) + '</small>' : '<small>' + (i + 1) + '</small>');
      b.addEventListener('click', function () { self.answer(i, b); });
      opts.appendChild(b);
    });
    this.dots();
    this._t = setTimeout(function () { self.say(); }, 400);
  },
  say: function () {
    var s = this.st; if (!s || s.phase !== 'ask') return;
    var r = s.rounds[s.idx], p = $('#mathParrot');
    if (!S().settings.voice.enabled || AudioFX.muted || !Adapters.speech()) { $('#mathFeedback').textContent = '🔇 Включи звук, чтобы услышать вопрос'; return; }
    p.classList.add('speaking');
    KeshaVoice.sayText(r.speak, { rate: s.cfg.rate, onEnd: function () { p.classList.remove('speaking'); } });
    setTimeout(function () { p.classList.remove('speaking'); }, 1600);
  },
  answer: function (i, btn) {
    var s = this.st; if (!s || s.phase !== 'ask') return;
    var self = this;
    AudioFX.click();
    btn.style.transform = 'scale(.94)'; setTimeout(function () { btn.style.transform = ''; }, 160);
    var r = s.rounds[s.idx];
    if (i === r.correctIndex) {
      s.phase = 'reveal'; $('#mathOptions').classList.add('locked'); btn.classList.add('right');
      AudioFX.collect();
      var b = btn.getBoundingClientRect(); UI.confetti.burst(b.left + b.width / 2, b.top + b.height / 2, 18);
      if (s.wrongThis === 0) s.firstTry++;
      praise(UI.praise.hit() ? 'streak' : 'round');
      $('#mathFeedback').textContent = 'Верно! ✅';
      this._t = setTimeout(function () {
        if (s.idx < s.n - 1) { s.idx++; self.renderRound(); } else self.finish();
      }, 1000);
    } else {
      s.errors++; s.wrongThis++; $('#mathErr').textContent = s.errors;
      btn.classList.remove('wrong'); void btn.offsetWidth; btn.classList.add('wrong');
      AudioFX.wrong(); UI.mascot.pose('sad'); UI.praise.breakStreak();
      $('#mathFeedback').textContent = 'Попробуй ещё 🪶';
      KeshaVoice.sayText('Попробуй ещё', { rate: s.cfg.rate });
    }
  },
  finish: function () {
    var s = this.st, metric = { errors: s.errors, rounds: s.n, firstTry: s.firstTry, diff: this.getDifficulty() };
    var stars = Core.starsFor('math', metric);
    if (s.errors === 0) praise('perfect');
    var lines = ['Раундов: ' + s.n, 'Ошибок: ' + s.errors, 'С первого раза: ' + s.firstTry + '/' + s.n, 'Уровень: ' + Core.DIFF_NAME[this.getDifficulty()]];
    award('math', stars, lines, metric);
    var self = this;
    KeshaVoice.say('math.outtro', { fallbackText: Core.OUTRO.math });
    UI.result.show({ emoji: '🐛', title: s.errors === 0 ? 'Гусеница гордится!' : 'Отличный счёт!', stars: stars, lines: lines, replay: function () { self.restart(); } });
  }
};
$('#mathRepeat').addEventListener('click', function () { AudioFX.click(); MathGame.say(); });
$('#mathRestart').addEventListener('click', function () { AudioFX.click(); MathGame.restart(); });
$('#mathMode').addEventListener('change', function (e) {
  Store.dispatch({ type: 'settings/patch', payload: { mathMode: e.target.value } });
  AudioFX.click(); MathGame.restart();
});

```

## `js/games/scales.js`

```javascript
/* js/games/scales.js — «Математические весы»: перетаскивай предметы на правую чашу,
   чтобы сумма совпала с весом на левой. Предметы — эмодзи (яблоко = 1, две ягоды = 2 …).
   Drag через window-слушатели (мышь и палец), без pointer capture; прилипание к чаше.
   Глобал: ScalesGame (подключается в games/registry.js). Читает: $, Adapters, AudioFX, award, UI. */
'use strict';
var ScalesGame = {
  id: 'scales', name: 'Математические весы', emoji: '⚖️', color: '#1F8A70',
  skill: 'счёт и композиция числа', desc: 'Перетаскивай предметы на правую чашу, чтобы сумма совпала с весом на левой.',
  artBg: 'linear-gradient(160deg,#D8F3E8,#7ED9BC 55%,#1F8A70)',
  art: function () { return '<div style="font-size:50px;line-height:1">⚖️</div>'; },

  /* предмет со значением N = N одинаковых эмодзи: считай и складывай */
  _EMOJI: { 1: '🍎', 2: '🍓', 3: '⭐', 4: '🎁', 5: '🍇', 6: '🐝', 7: '🍪' },

  target: 0, current: 0, isPlaying: false,
  _over: false, /* перебор уже был: второй подряд — проигрыш */
  _bound: false, _drag: null, _dx: 0, _dy: 0,

  start: function () { this._bind(); this.restart(); },
  cleanup: function () { this.isPlaying = false; this._dropCancel(); },
  pause: function () { this.isPlaying = false; },
  resume: function () { this.isPlaying = true; },
  resize: function () {},

  /* слушатели вешаем один за всё время страницы — повторный start() их не дублирует */
  _bind: function () {
    if (this._bound) return;
    var self = this, stage = $('#scalesStage');

    stage.addEventListener('pointerdown', function (e) {
      if (!self.isPlaying) return;
      var item = e.target.closest('.scale-weight');
      if (!item) return;
      var fromBowl = item.parentElement.id === 'scalesRightPan';
      if (fromBowl) {
        /* вытаскиваем обратно: сумма уменьшается, перебор может «рассосаться» */
        self.current -= parseInt(item.dataset.val, 10);
        self.checkBalance();
      }
      var rect = item.getBoundingClientRect();
      self._dx = e.clientX - rect.left; self._dy = e.clientY - rect.top;
      self._drag = item;
      item.classList.add('dragging');
      item.style.width = rect.width + 'px'; item.style.height = rect.height + 'px';
      item.style.margin = '0';
      item.style.position = 'fixed'; item.style.zIndex = '1000';
      item.style.left = (e.clientX - self._dx) + 'px'; item.style.top = (e.clientY - self._dy) + 'px';
      document.body.appendChild(item); /* над всем интерфейсом, ничего не обрезает */
      e.preventDefault();
    });

    window.addEventListener('pointermove', function (e) {
      if (!self._drag) return;
      self._drag.style.left = (e.clientX - self._dx) + 'px';
      self._drag.style.top = (e.clientY - self._dy) + 'px';
      e.preventDefault();
    });

    window.addEventListener('pointerup', function (e) {
      if (!self._drag) return;
      var item = self._drag; self._drag = null;
      var bowl = $('#scalesRightPan'), r = bowl.getBoundingClientRect();
      var hit = e.clientX >= r.left - 22 && e.clientX <= r.right + 22 && e.clientY >= r.top - 26 && e.clientY <= r.bottom + 18;
      item.classList.remove('dragging');
      self._dropX = e.clientX; self._dropY = e.clientY;
      if (hit) self._place(item); else self._return(item);
    });

    $('#scalesRestart').addEventListener('click', function () { AudioFX.click(); self.restart(); });
    this._bound = true;
  },

  /* прилипание к чаше: предмет возвращается в поток и «доскользывает» на место */
  _place: function (item) {
    var val = parseInt(item.dataset.val, 10);
    var dropX = this._dropX, dropY = this._dropY;
    item.style.cssText = ''; item.style.opacity = '0';
    $('#scalesRightPan').appendChild(item);
    var rect = item.getBoundingClientRect();
    item.style.transform = 'translate(' + (dropX - rect.left - rect.width / 2) + 'px,' + (dropY - rect.top - rect.height / 2) + 'px) scale(1.1)';
    item.style.transition = 'transform .18s ease-out, opacity .1s';
    item.style.opacity = '1';
    requestAnimationFrame(function () {
      item.style.transform = 'translate(0,0) scale(1)';
      setTimeout(function () { item.style.transition = ''; item.style.transform = ''; }, 220);
    });
    this.current += val;
    AudioFX.click();
    this.checkBalance();
  },

  _return: function (item) {
    item.style.cssText = '';
    $('#scalesPool').appendChild(item);
  },

  _dropCancel: function () {
    if (this._drag) { this._return(this._drag); this._drag = null; }
  },

  /* точка отпускания — для анимации прилипания */
  _dropX: 0, _dropY: 0,

  checkBalance: function () {
    var tilt = Math.max(-14, Math.min(14, (this.current - this.target) * 4.5));
    $('#scalesBeam').style.transform = 'translateX(-50%) rotate(' + tilt + 'deg)';
    $('#scalesRightDisplay').textContent = this.current;
    $('#scalesPanSum').textContent = this.current;
    if (this.current === this.target) {
      this._over = false;
      this.isPlaying = false;
      AudioFX.success(); UI.mascot.pose('happy');
      award('scales', 3, ['Уровень пройден! Весы уравновешены.'], { score: 3 });
      UI.result.show({ emoji: '⚖️', title: 'Идеальный баланс!', stars: 3, lines: ['Сумма совпала!'], replay: this.restart.bind(this) });
    } else if (this.current > this.target) {
      if (this._over) {
        /* второй перебор подряд — весы падают: проигрыш */
        this.isPlaying = false; this._over = false;
        AudioFX.wrong(); UI.mascot.pose('sad');
        UI.result.show({ emoji: '💥', title: 'Весы упали!', stars: 0, lines: ['Перебор два раза подряд.', 'Вытащи лишнее или нажми ↻'], replay: this.restart.bind(this) });
      } else {
        this._over = true;
        AudioFX.wrong();
        UI.toast('Перебор! Ещё один предмет — и весы упадут ⚖️', { label: 'Сброс', fn: this.restart.bind(this) });
      }
    } else {
      this._over = false; /* вытаскивание исправило перебор */
    }
  },

  restart: function () {
    if (!this._bound) this._bind();
    this._dropCancel();
    this._over = false;
    var ghost = document.querySelector('body > .scale-weight'); /* предмет, «застрявший» в руке */
    if (ghost) ghost.remove();
    this.current = 0;
    this.target = 3 + Math.floor(Adapters.random() * 5); /* 3–7 */
    $('#scalesLeftDisplay').textContent = this.target;
    $('#scalesRightDisplay').textContent = '0';
    $('#scalesPanSum').textContent = '0';
    $('#scalesBeam').style.transform = 'translateX(-50%) rotate(0deg)';
    var bowl = $('#scalesRightPan');
    bowl.querySelectorAll('.scale-weight').forEach(function (w) { w.remove(); });
    var pool = $('#scalesPool'); pool.innerHTML = '';
    for (var i = 1; i <= this.target; i++) {
      var w = document.createElement('div');
      w.className = 'scale-weight'; w.dataset.val = i;
      w.innerHTML = '<span class="wEmoji">' + this._EMOJI[i] + '</span><span class="wVal">' + i + '</span>';
      pool.appendChild(w);
    }
    this.isPlaying = true;
  }
};
```

## `js/games/maze.js`

```javascript
/* js/games/maze.js — «Сказочный лабиринт»: ведение пальцем/мышью строго по дорожке (Canvas 2D).
   Глобал: MazeGame (подключается в games/registry.js). Читает: $, AudioFX, award, UI.
   Отличие от первоисточника: window-слушатель pointerup ставится один раз,
   resize пересобирает уровень под новый размер холста. */
'use strict';
var MazeGame = {
  id: 'maze', name: 'Сказочный лабиринт', emoji: '🌀', color: '#B8860B',
  skill: 'моторика и самоконтроль', desc: 'Веди Кешу по золотой дорожке от старта к трофею — не выходи за край.',
  artBg: 'linear-gradient(160deg,#FFE9C2,#F2B23C 55%,#B8860B)',
  art: function () { return '<div style="font-size:50px;line-height:1">🌀</div>'; },

  _canvas: null, _ctx: null, _drawing: false, _won: false,
  _path: null, _start: null, _end: null, _pathWidth: 40, _boundUp: false, _boundCanvas: false,
  _last: null, _hintAt: 0, /* след + троттлинг подсказки старта */

  start: function () { this._init(); },
  cleanup: function () { this._drawing = false; },
  pause: function () { this._drawing = false; },
  resume: function () { this._draw(); },
  resize: function () { this._resize(); },

  _init: function () {
    var self = this;
    this._canvas = $('#mazeCanvas');
    this._ctx = this._canvas.getContext('2d');
    this._resize(); this._buildLevel();
    /* все слушатели — ровно один раз на страницу: каждый вход в игру
       иначе добавлял бы вторую копию (двойные тосты, двойная отрисовка) */
    if (!this._boundUp) {
      window.addEventListener('pointerup', function () { self._onUp(); });
      this._boundUp = true;
    }
    if (!this._boundCanvas) {
      this._canvas.addEventListener('pointerdown', function (e) { self._onDown(e); });
      this._canvas.addEventListener('pointermove', function (e) { self._onMove(e); });
      $('#mazeRestart').addEventListener('click', function () { AudioFX.click(); self._buildLevel(); });
      this._boundCanvas = true;
    }
  },

  _resize: function () {
    if (!this._canvas) return;
    var rect = this._canvas.parentElement.getBoundingClientRect();
    this._canvas.width = rect.width;
    this._canvas.height = rect.height;
    this._buildLevel();
  },

  _buildLevel: function () {
    this._won = false; this._drawing = false;
    var w = this._canvas.width, h = this._canvas.height;
    this._start = { x: 50, y: h - 50 };
    this._end = { x: w - 50, y: 50 };
    this._path = new Path2D();
    this._path.moveTo(this._start.x, this._start.y);
    this._path.lineTo(w / 2, this._start.y);
    this._path.lineTo(w / 2, h / 2);
    this._path.lineTo(w - 100, h / 2);
    this._path.lineTo(w - 100, this._end.y);
    this._path.lineTo(this._end.x, this._end.y);
    this._draw();
  },

  _draw: function () {
    var ctx = this._ctx;
    if (!ctx) return;
    ctx.clearRect(0, 0, this._canvas.width, this._canvas.height);
    ctx.fillStyle = '#1E6E46';
    ctx.fillRect(0, 0, this._canvas.width, this._canvas.height);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = '#FFF6E3'; ctx.lineWidth = this._pathWidth + 10; ctx.stroke(this._path);
    ctx.strokeStyle = '#FFC53D'; ctx.lineWidth = this._pathWidth; ctx.stroke(this._path);
    ctx.fillStyle = '#0E7DC2';
    ctx.beginPath(); ctx.arc(this._start.x, this._start.y, 15, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#E8332F';
    ctx.beginPath(); ctx.arc(this._end.x, this._end.y, 15, 0, Math.PI * 2); ctx.fill();
    ctx.font = '20px Arial';
    ctx.fillText('🦜', this._start.x - 10, this._start.y + 7);
    ctx.fillText('🏆', this._end.x - 10, this._end.y + 7);
  },

  /* курсор в виде круга: рисуем точку там, где ведут */
  _dot: function (x, y) {
    var ctx = this._ctx;
    ctx.beginPath(); ctx.arc(x, y, 11, 0, Math.PI * 2);
    ctx.fillStyle = '#FF4D5E'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = '#FFF6E3'; ctx.stroke();
  },

  _onDown: function (e) {
    if (this._won) return;
    var rect = this._canvas.getBoundingClientRect();
    var x = e.clientX - rect.left, y = e.clientY - rect.top;
    if (Math.hypot(x - this._start.x, y - this._start.y) < 44) {
      this._drawing = true; this._last = { x: x, y: y };
      this._dot(x, y);
      AudioFX.click();
    } else {
      /* молчание выглядело как «не рисует» — подсказываем, где старт */
      var now = Adapters.perf();
      if (!this._hintAt || now - this._hintAt > 2500) {
        this._hintAt = now;
        UI.toast('Начни с синего кружка 🦜', { label: 'К старту', fn: this._buildLevel.bind(this) });
      }
    }
  },

  _onMove: function (e) {
    if (!this._drawing || this._won) return;
    var rect = this._canvas.getBoundingClientRect();
    var x = e.clientX - rect.left, y = e.clientY - rect.top;
    if (!this._ctx.isPointInStroke(this._path, x, y)) {
      this._drawing = false;
      AudioFX.wrong();
      UI.toast('Вышел за линию 🌀', { label: 'Сначала', fn: this._buildLevel.bind(this) });
      return;
    }
    /* след: линия от прошлой точки + круг-курсор */
    var ctx = this._ctx;
    ctx.beginPath();
    ctx.moveTo(this._last.x, this._last.y);
    ctx.lineTo(x, y);
    ctx.lineWidth = 9; ctx.lineCap = 'round';
    ctx.strokeStyle = '#FF4D5E';
    ctx.stroke();
    this._dot(x, y);
    this._last = { x: x, y: y };
    if (Math.hypot(x - this._end.x, y - this._end.y) < 30) {
      this._drawing = false; this._won = true;
      AudioFX.success();
      award('maze', 3, ['Лабиринт пройден!'], { score: 3 });
      UI.result.show({ emoji: '🦜', title: 'Успех!', stars: 3, lines: ['Ты провёл Кешу к цели.'], replay: this._buildLevel.bind(this) });
    }
  },

  _onUp: function () {
    if (this._drawing && !this._won) {
      this._drawing = false;
      AudioFX.wrong();
      UI.toast('Отпустил палец — попробуй ещё 🌀', { label: 'Сначала', fn: this._buildLevel.bind(this) });
    }
  }
};
```

## `js/games/logic.js`

```javascript
/* js/games/logic.js — «Логические цепочки»: найди закономерность в ряду фигур и продолжи его.
   Глобал: LogicGame (подключается в games/registry.js). Читает: $, Adapters, AudioFX, award, UI. */
'use strict';
var LogicGame = {
  id: 'logic', name: 'Логические цепочки', emoji: '🧠', color: '#8E44AD',
  skill: 'закономерности', desc: 'Найди закономерность в ряду фигур и выбери, какая фигура будет следующей.',
  artBg: 'linear-gradient(160deg,#EADDF7,#C9A0F0 55%,#8E44AD)',
  art: function () { return '<div style="font-size:50px;line-height:1">🧠</div>'; },

  _sequence: [], _answer: '', _options: [],
  _shapes: ['🔴', '🔵', '🟢', '🔺', '⭐', '🔶'],

  start: function () { this._bindRestart(); this.generateRound(); },
  cleanup: function () {},
  pause: function () {},
  resume: function () {},
  resize: function () {},

  _bindRestart: function () {
    if (this._bound) return;
    var self = this;
    $('#logicRestart').addEventListener('click', function () { AudioFX.click(); self.generateRound(); });
    this._bound = true;
  },

  generateRound: function () {
    var self = this;
    var type = Math.floor(Adapters.random() * 3);
    var s1 = this._shapes[Math.floor(Adapters.random() * this._shapes.length)];
    var s2 = this._shapes[Math.floor(Adapters.random() * this._shapes.length)];
    while (s1 === s2) s2 = this._shapes[Math.floor(Adapters.random() * this._shapes.length)];

    if (type === 0) { this._sequence = [s1, s2, s1, s2, s1]; this._answer = s2; }       // чередование
    else if (type === 1) { this._sequence = [s1, s1, s2, s2, s1]; this._answer = s1; } // пары
    else { this._sequence = [s1, s1, s2, s1, s1]; this._answer = s2; }                 // с «одиночкой»

    this._options = [this._answer];
    while (this._options.length < 3) {
      var opt = this._shapes[Math.floor(Adapters.random() * this._shapes.length)];
      if (this._options.indexOf(opt) === -1) this._options.push(opt);
    }
    this._options.sort(function () { return Adapters.random() - 0.5; });
    this._render();
  },

  _render: function () {
    var seqHost = $('#logicSequence'); seqHost.innerHTML = '';
    this._sequence.forEach(function (s) {
      var el = document.createElement('div');
      el.className = 'logic-item'; el.textContent = s;
      seqHost.appendChild(el);
    });
    var miss = document.createElement('div');
    miss.className = 'logic-item logic-miss'; miss.textContent = '?';
    seqHost.appendChild(miss);

    var optHost = $('#logicOptions'); optHost.innerHTML = '';
    this._options.forEach(function (opt) {
      var btn = document.createElement('button');
      btn.className = 'logic-opt'; btn.textContent = opt;
      btn.addEventListener('click', function () { LogicGame._check(opt, btn); });
      optHost.appendChild(btn);
    });
  },

  _check: function (opt, btn) {
    if (opt === this._answer) {
      btn.classList.add('right');
      AudioFX.success();
      var self = this;
      setTimeout(function () {
        award('logic', 3, ['Закономерность найдена!'], { score: 3 });
        UI.result.show({ emoji: '🧠', title: 'Верно!', stars: 3, lines: ['Ты нашёл правильную фигуру!'], replay: self.generateRound.bind(self) });
      }, 600);
    } else {
      btn.classList.add('wrong');
      AudioFX.wrong();
      setTimeout(function () { btn.classList.remove('wrong'); }, 500);
    }
  }
};
```

## `js/games/paint.js`

```javascript
/* js/games/paint.js — «Творческая мастерская»: кисти с текстурами (ручка, карандаш,
   мелки), ластик, фигуры с превью-слоем (линия/квадрат/круг), заливка цветом
   (flood fill), сохранение рисунка в профиль ребёнка.
   Хранение: localStorage 'kesha_drawings_<pid>' через PaintStore (ниже), webp 0.6, FIFO 10.
   Глобалы: PaintStore, PaintGame. Читает: $, $$, Adapters, AudioFX, KeshaVoice, Toast, award. */
'use strict';

/* Хранилище рисунков: отдельные ключи на ребёнка (вне основной БД — как ДЗ и «Обо мне») */
var PaintStore = {
  MAX: 10,
  key: function (pid) { return 'kesha_drawings_' + pid; },
  list: function (pid) {
    try { return JSON.parse(Adapters.storage.get(this.key(pid)) || '[]') || []; } catch (e) { return []; }
  },
  add: function (pid, dataUrl, title) {
    var arr = this.list(pid);
    arr.push({ id: 'd' + Adapters.now(), dataUrl: dataUrl, date: Adapters.now(), title: String(title || 'Мой рисунок').slice(0, 40) });
    while (arr.length > this.MAX) arr.shift(); /* FIFO: старые вытесняются */
    /* QuotaExceededError не роняет приложение: сначала выбрасываем самые старые
       рисунки, если не помогло — честно сообщаем и теряем только новое */
    var self = this;
    var ok = Adapters.storage.setSafe(this.key(pid), JSON.stringify(arr), function () {
      while (arr.length > 0) {
        arr.shift();
        if (Adapters.storage.set(self.key(pid), JSON.stringify(arr))) return;
      }
    });
    if (!ok) {
      Toast.show({ kind: 'warn', text: 'Память устройства заполнена — рисунок не поместился 🧹' });
      return this.list(pid);
    }
    return arr;
  },
  remove: function (pid, id) {
    var arr = this.list(pid).filter(function (d) { return d.id !== id; });
    Adapters.storage.set(this.key(pid), JSON.stringify(arr));
    return arr;
  }
};

var PaintGame = {
  id: 'paint', name: 'Творческая мастерская', emoji: '🎨', color: '#A83279',
  skill: 'творчество и моторика', desc: 'Нарисуй свой шедевр и сохрани его в профиль — он появится в галерее.',
  artBg: 'linear-gradient(160deg,#FFE3F2,#E88AC9 55%,#A83279)',
  art: function () { return '<div style="font-size:50px;line-height:1">🎨</div>'; },

  COLORS: ['#E8332F', '#FF7A1A', '#FFC53D', '#4CA818', '#0E7DC2', '#8E44AD', '#E84393', '#33200F'],
  SIZES: [4, 10, 22],
  STICKERS: ['❤️', '⭐', '🌈', '🦄', '🌸', '☀️', '🎈', '🐞'],

  _ctx: null, _pctx: null, _bound: false, _drawing: false, _shapeMode: false,
  _tool: 'pen', _activeTool: 'pen', _eraser: false, _fillShape: false, _sticker: '❤️',
  _color: '#E8332F', _size: 10,
  _sx: 0, _sy: 0, _cx: 0, _cy: 0, _last: null,

  start: function () { this._bind(); this._resize(true); },
  cleanup: function () { this._drawing = false; this._shapeMode = false; },
  pause: function () { this._drawing = false; this._shapeMode = false; },
  resume: function () {},
  resize: function () { this._resize(true); },

  /* тулбар строится один раз — повторный вход в игру не дублирует слушатели */
  _bind: function () {
    if (this._bound) return;
    var self = this;
    var colors = $('#paintColors'), sizes = $('#paintSizes'), tools = $('#paintTools');
    colors.innerHTML = this.COLORS.map(function (c) {
      return '<button class="colorDot' + (c === self._color ? ' on' : '') + '" data-c="' + c + '" style="background:' + c + '" aria-label="Цвет"></button>';
    }).join('');
    sizes.innerHTML = this.SIZES.map(function (s) {
      return '<button class="sizeBtn' + (s === self._size ? ' on' : '') + '" data-s="' + s + '" aria-label="Кисть ' + s + '"><i style="width:' + Math.min(26, 4 + s) + 'px;height:' + Math.min(26, 4 + s) + 'px"></i></button>';
    }).join('');
    var TOOLS = [['pen', '🖊️', 'Ручка'], ['pencil', '✏️', 'Карандаш'], ['crayon', '🖍️', 'Мелки'], ['eraser', '🧽', 'Ластик'],
                 ['line', '➖', 'Линия'], ['rect', '⬜', 'Квадрат'], ['circle', '🔴', 'Круг'], ['fill', '🪣', 'Заливка'], ['sticker', '⭐', 'Стикеры']];
    tools.innerHTML = TOOLS.map(function (t) {
      return '<button class="tool paintToolBtn' + (t[0] === self._tool ? ' on' : '') + '" data-tool="' + t[0] + '" title="' + t[2] + '" aria-label="' + t[2] + '" aria-pressed="' + (t[0] === self._tool) + '">' + t[1] + '</button>';
    }).join('');
    var stickers = $('#paintStickers');
    stickers.innerHTML = this.STICKERS.map(function (s, i) {
      return '<button class="stkDot' + (s === self._sticker ? ' on' : '') + '" data-st="' + i + '" aria-label="Стикер" aria-pressed="' + (s === self._sticker) + '">' + s + '</button>';
    }).join('');
    stickers.hidden = this._tool !== 'sticker';
    stickers.addEventListener('click', function (e) {
      var b = e.target.closest('[data-st]'); if (!b) return;
      self._sticker = self.STICKERS[parseInt(b.dataset.st, 10)];
      $$('#paintStickers .stkDot').forEach(function (x) { x.classList.toggle('on', x === b); });
      AudioFX.click();
    });

    colors.addEventListener('click', function (e) {
      var b = e.target.closest('[data-c]'); if (!b) return;
      self._color = b.dataset.c;
      if (self._tool === 'eraser') self.setTool('pen'); /* выбрали цвет — выходим из ластика */
      $$('#paintColors .colorDot').forEach(function (x) { x.classList.toggle('on', x === b); });
      AudioFX.click();
    });
    sizes.addEventListener('click', function (e) {
      var b = e.target.closest('[data-s]'); if (!b) return;
      self._size = parseInt(b.dataset.s, 10);
      $$('#paintSizes .sizeBtn').forEach(function (x) { x.classList.toggle('on', x === b); });
      AudioFX.click();
    });
    tools.addEventListener('click', function (e) {
      var b = e.target.closest('[data-tool]'); if (!b) return;
      self.setTool(b.dataset.tool);
    });
    $('#paintFillShape').addEventListener('click', function () {
      self._fillShape = !self._fillShape;
      this.setAttribute('aria-pressed', String(self._fillShape));
      this.classList.toggle('on', self._fillShape);
      AudioFX.click();
    });
    $('#paintClear').addEventListener('click', function () {
      self._fillWhite(); self._clearPreview();
      AudioFX.click();
      UI.toast('Холст чистый 🧼');
    });
    $('#paintSave').addEventListener('click', function () { self._saveDialog(); });

    var cv = $('#paintCanvas');
    cv.addEventListener('pointerdown', function (e) { self._down(e); });
    window.addEventListener('pointermove', function (e) { self._move(e); });
    window.addEventListener('pointerup', function (e) { self._up(e); });
    this._bound = true;
  },

  /* смена инструмента: если что-то рисовалось — корректно завершаем,
     чтобы «начал круг → переключил на карандаш» не оставляло мусора */
  setTool: function (t) {
    if (t === this._tool) return;
    AudioFX.click();
    if (this._drawing && this._shapeMode) { this._commitShape(); } /* недорисованная фигура остаётся как есть */
    this._drawing = false; this._shapeMode = false;
    this._tool = t;
    $$('#paintTools .paintToolBtn').forEach(function (b) {
      var on = b.dataset.tool === t;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    $('#paintStickers').hidden = t !== 'sticker'; /* палитра стикеров видна только с ними */
    this._clearPreview();
  },

  /* размеры: основной холст + прозрачный превью-слой той же площади */
  _resize: function (preserve) {
    var cv = $('#paintCanvas'), pv = $('#paintPreviewCanvas');
    if (!cv || !cv.parentElement) return;
    var rect = cv.parentElement.getBoundingClientRect();
    if (rect.width < 10) return;
    var old = preserve && cv.width > 0 ? cv : null;
    var tmp = null;
    if (old) { tmp = document.createElement('canvas'); tmp.width = cv.width; tmp.height = cv.height; tmp.getContext('2d').drawImage(cv, 0, 0); }
    cv.width = rect.width; cv.height = rect.height;
    this._ctx = cv.getContext('2d');
    this._fillWhite();
    if (tmp) this._ctx.drawImage(tmp, 0, 0);
    pv.width = rect.width; pv.height = rect.height;
    this._pctx = pv.getContext('2d');
  },

  _fillWhite: function () {
    var cv = $('#paintCanvas');
    this._ctx.fillStyle = '#FFFFFF';
    this._ctx.fillRect(0, 0, cv.width, cv.height);
  },
  _clearPreview: function () {
    var pv = $('#paintPreviewCanvas');
    if (this._pctx && pv.width) this._pctx.clearRect(0, 0, pv.width, pv.height);
  },

  _pos: function (e) {
    var r = $('#paintCanvas').getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(e.clientX - r.left, r.width)),
      y: Math.max(0, Math.min(e.clientY - r.top, r.height))
    };
  },

  _isShape: function (t) { return t === 'line' || t === 'rect' || t === 'circle'; },

  _down: function (e) {
    if (!this._ctx) return;
    var p = this._pos(e);
    if (this._tool === 'sticker') { this._stamp(p.x, p.y); return; }
    if (this._tool === 'fill') {
      this.floodFill(Math.round(p.x), Math.round(p.y), this._color);
      AudioFX.click();
      return;
    }
    this._activeTool = this._tool; /* фиксируем инструмент на всё время касания */
    if (this._isShape(this._activeTool)) {
      this._shapeMode = true;
      this._sx = p.x; this._sy = p.y; this._cx = p.x; this._cy = p.y;
      this._drawing = true;
      this._clearPreview();
      return;
    }
    this._drawing = true;
    this._last = p;
    this._strokeSeg(p, p); /* точка */
    e.preventDefault();
  },

  _move: function (e) {
    if (!this._drawing) return;
    var p = this._pos(e);
    this._cx = p.x; this._cy = p.y;
    if (this._shapeMode) {
      /* черновик фигуры — только на превью-слое */
      this._clearPreview();
      this._drawShape(this._pctx, this._sx, this._sy, p.x, p.y, true);
      return;
    }
    this._strokeSeg(this._last, p);
    this._last = p;
    e.preventDefault();
  },

  _up: function () {
    if (!this._drawing) return;
    if (this._shapeMode) { this._commitShape(); return; }
    this._drawing = false;
  },

  /* фигура с превью переносится на основной холст */
  _commitShape: function () {
    this._drawShape(this._ctx, this._sx, this._sy, this._cx, this._cy, false);
    this._shapeMode = false;
    this._drawing = false;
    this._clearPreview();
  },

  _strokeSeg: function (a, b) {
    var ctx = this._ctx, tool = this._activeTool;
    var col = tool === 'eraser' ? '#FFFFFF' : this._color;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = col;
    function seg(x0, y0, x1, y1) {
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1 + 0.01, y1 + 0.01);
      ctx.stroke();
    }
    if (tool === 'pencil') {          /* тонкая полупрозрачная */
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = Math.max(1, this._size / 2);
      seg(a.x, a.y, b.x, b.y);
    } else if (tool === 'crayon') {   /* мелки: «пыльный» след из 5 смещённых проходов */
      ctx.lineWidth = this._size;
      for (var k = 0; k < 5; k++) {
        ctx.globalAlpha = 0.2;
        var jx = (Adapters.random() * 4 - 2), jy = (Adapters.random() * 4 - 2);
        seg(a.x + jx, a.y + jy, b.x + jx, b.y + jy);
      }
    } else if (tool === 'eraser') {   /* ластик = белая широкая кисть */
      ctx.globalAlpha = 1;
      ctx.lineWidth = this._size * 1.6;
      seg(a.x, a.y, b.x, b.y);
    } else {                          /* ручка: чёткая линия */
      ctx.globalAlpha = 1;
      ctx.lineWidth = this._size;
      seg(a.x, a.y, b.x, b.y);
    }
    ctx.globalAlpha = 1; /* сброс: дальше рисуем и экспортируем в полной непрозрачности */
  },

  /* линия / квадрат / круг: fill — если включён тумблер «Залить цветом» */
  _drawShape: function (ctx, x0, y0, x1, y1, draft) {
    var col = this._eraser ? '#FFFFFF' : this._color;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2, this._size);
    ctx.strokeStyle = col; ctx.fillStyle = col;
    if (draft) ctx.globalAlpha = 0.85;
    var x = Math.min(x0, x1), y = Math.min(y0, y1);
    var w = Math.abs(x1 - x0), h = Math.abs(y1 - y0);
    if (this._activeTool === 'line') {
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    } else if (this._activeTool === 'rect') {
      if (this._fillShape) ctx.fillRect(x, y, w, h); else ctx.strokeRect(x, y, w, h);
    } else if (this._activeTool === 'circle') {
      var r = Math.hypot(x1 - x0, y1 - y0);
      ctx.beginPath(); ctx.arc(x0, y0, r, 0, Math.PI * 2);
      if (this._fillShape) ctx.fill(); else ctx.stroke();
    }
    ctx.globalAlpha = 1;
  },

  /* ---------- Стикеры-штампы: эмодзи на холсте + DOM-всплывашка ---------- */
  _stamp: function (x, y) {
    var size = Math.round(28 + this._size * 2.2); /* размер стикера = размеру кисти */
    var ctx = this._ctx;
    ctx.font = size + 'px serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(this._sticker, x, y + size * 0.06);
    ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
    AudioFX.click();
    var r = $('#paintCanvas').getBoundingClientRect();
    var pop = document.createElement('span');
    pop.className = 'stickerPop';
    pop.textContent = this._sticker;
    pop.style.left = (r.left + x) + 'px';
    pop.style.top = (r.top + y) + 'px';
    pop.style.fontSize = Math.round(size * 0.7) + 'px';
    document.body.appendChild(pop);
    setTimeout(function () { pop.remove(); }, 400);
  },

  /* ---------- Заливка (flood fill, стековый, с допуском на антиалиасинг) ---------- */
  hexToRgb: function (hex) {
    var m = hex.replace('#', '');
    return { r: parseInt(m.substr(0, 2), 16), g: parseInt(m.substr(2, 2), 16), b: parseInt(m.substr(4, 2), 16) };
  },
  floodFill: function (x, y, hex) {
    var cv = $('#paintCanvas'), w = cv.width, h = cv.height;
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    var ctx = this._ctx;
    var img = ctx.getImageData(0, 0, w, h), data = img.data;
    var fill = this.hexToRgb(hex);
    var i0 = (y * w + x) * 4;
    var tr = data[i0], tg = data[i0 + 1], tb = data[i0 + 2];
    /* целевой цвет уже равен цвету заливки — выходим */
    if (tr === fill.r && tg === fill.g && tb === fill.b) return;
    var TOL = 48; /* допуск на сглаженные края линий — но не сквозь 3px+ strokes */
    function match(i) {
      return Math.abs(data[i] - tr) <= TOL && Math.abs(data[i + 1] - tg) <= TOL && Math.abs(data[i + 2] - tb) <= TOL;
    }
    var stack = [x, y];
    while (stack.length) {
      var cy = stack.pop(), cx = stack.pop();
      if (cx < 0 || cy < 0 || cx >= w || cy >= h) continue;
      var i = (cy * w + cx) * 4;
      if (!match(i)) continue;
      data[i] = fill.r; data[i + 1] = fill.g; data[i + 2] = fill.b; data[i + 3] = 255;
      stack.push(cx + 1, cy, cx - 1, cy, cx, cy + 1, cx, cy - 1);
    }
    ctx.putImageData(img, 0, 0);
  },

  /* ---------- сохранение в профиль ---------- */
  _saveDialog: function () {
    var self = this;
    UI.drawer.open('💾 Сохранить рисунок',
      '<p class="lead">Придумай название — рисунок появится в твоём профиле.</p>' +
      '<div class="field"><label for="paintTitle">Название</label><input class="inp" id="paintTitle" type="text" maxlength="40" value="Мой рисунок"></div>' +
      '<div class="dActions"><button class="btnP green" id="paintSaveGo">💾 Сохранить</button><button class="btnG" id="paintSaveCancel">Отмена</button></div>',
      function () {
        $('#paintTitle').focus();
        $('#paintSaveCancel').addEventListener('click', function () { UI.drawer.close(); });
        $('#paintSaveGo').addEventListener('click', function () {
          var title = $('#paintTitle').value.trim() || 'Мой рисунок';
          var dataUrl = self._export();
          if (!dataUrl) { UI.toast('Холст пуст 🤔'); return; }
          PaintStore.add(currentChild().id, dataUrl, title);
          UI.drawer.close();
          award('paint', 1, ['Творчество!'], { score: 1 });
          Toast.reward('Рисунок сохранён в профиль!', '🎨');
          AudioFX.success();
        });
      });
  },

  /* экспорт: уменьшение до 800px; globalAlpha уже сброшен после каждого штриха,
     так что экспорт всегда в полной непрозрачности */
  _export: function () {
    var cv = $('#paintCanvas');
    if (!cv.width) return null;
    var scale = Math.min(1, 800 / cv.width);
    var out = document.createElement('canvas');
    out.width = Math.round(cv.width * scale);
    out.height = Math.round(cv.height * scale);
    var c = out.getContext('2d');
    c.fillStyle = '#FFFFFF';
    c.fillRect(0, 0, out.width, out.height);
    c.drawImage(cv, 0, 0, out.width, out.height);
    try { return out.toDataURL('image/webp', 0.6); }
    catch (e) { return out.toDataURL('image/png'); }
  }
};
```

## `js/games/wordbuilder.js`

```javascript
/* js/games/wordbuilder.js — «Собери слово»: картинки-подсказки, первые буквы
   которых складываются в загаданное слово. Ребёнок выбирает буквы-пузыри
   по порядку; неверная буква трясётся, верная встаёт в слот (popIn).
   Победа: оверлей с эмодзи-ответом, конфетти, award 3★ за каждый раунд.
   Глобал: WordBuilderGame (подключается в games/registry.js).
   Читает: Core.WORDBUILDER_DATA, $, $$, Adapters, AudioFX, KeshaVoice, award, UI. */
'use strict';
var WordBuilderGame = {
  id: 'wordbuilder', name: 'Собери слово', emoji: '🔤', color: '#0E7DC2',
  skill: 'чтение и звуковой анализ', desc: 'Картинки подскажут буквы — собери из них секретное слово!',
  artBg: 'linear-gradient(160deg,#D6ECFF,#7FC6F2 55%,#0E7DC2)',
  art: function () { return '<div style="font-size:50px;line-height:1">🔤</div>'; },

  _bound: false, _puzzle: null, _idx: 0, _lock: false,

  start: function () { this._bind(); this.restart(); },
  cleanup: function () { this._lock = false; },
  pause: function () { this._lock = true; },
  resume: function () { this._lock = false; },
  resize: function () {},

  /* слушатели — один раз на страницу */
  _bind: function () {
    if (this._bound) return;
    var self = this;
    $('#wbPool').addEventListener('click', function (e) {
      var b = e.target.closest('.wbBubble');
      if (b) self.onBubble(b);
    });
    /* озвучка картинок — делегирование тут, а не в renderImages:
       иначе каждый рестарт добавлял бы копию слушателя (утечка) */
    $('#wbImages').addEventListener('click', function (e) {
      var b = e.target.closest('.wbSay');
      if (b) KeshaVoice.say('wb.' + b.dataset.say, { fallbackText: b.dataset.say });
    });
    $('#wbRestart').addEventListener('click', function () { AudioFX.click(); self.restart(); });
    $('#wbNext').addEventListener('click', function () { AudioFX.click(); self.restart(); });
    this._bound = true;
  },

  restart: function () {
    if (!this._bound) this._bind();
    this._lock = false;
    this._idx = 0;
    var data = Core.WORDBUILDER_DATA;
    this._puzzle = data[Math.floor(Adapters.random() * data.length)];
    document.getElementById('wbAnswer').hidden = true;
    document.getElementById('wbAnswer').classList.remove('show');
    this.renderImages();
    this.renderSlots();
    this.renderPool();
  },

  renderImages: function () {
    var host = $('#wbImages');
    host.innerHTML = '';
    this._puzzle.letters.forEach(function (l) {
      var card = document.createElement('div');
      card.className = 'wb-imgCard';
      card.innerHTML =
        '<button class="wbSay" data-say="' + esc(l.name) + '" aria-label="Кеша произнесёт: ' + esc(l.name) + '">🔊</button>' +
        '<div class="wbe">' + l.emoji + '</div>' +
        '<div class="wbPlate"><span>?</span></div>';
      host.appendChild(card);
    });
  },

  renderSlots: function () {
    var host = $('#wbSlots');
    host.innerHTML = '';
    this._puzzle.word.split('').forEach(function (_, i) {
      var s = document.createElement('div');
      s.className = 'wbSlot' + (i === 0 ? ' cur' : '');
      s.dataset.i = i;
      host.appendChild(s);
    });
  },

  /* буквы слова в перемешку + 2 буквы-обманки из других загадок */
  renderPool: function () {
    var host = $('#wbPool');
    host.innerHTML = '';
    var chars = this._puzzle.word.split('');
    var others = [];
    Core.WORDBUILDER_DATA.forEach(function (p) {
      if (p.word === this._puzzle.word) return;
      p.letters.forEach(function (l) {
        if (chars.indexOf(l.char) < 0 && others.indexOf(l.char) < 0) others.push(l.char);
      });
    }, this);
    while (others.length > 2) others.splice(Math.floor(Adapters.random() * others.length), 1);
    var all = chars.concat(others);
    /* перемешивание */
    for (var i = all.length - 1; i > 0; i--) {
      var j = Math.floor(Adapters.random() * (i + 1));
      var t = all[i]; all[i] = all[j]; all[j] = t;
    }
    all.forEach(function (c) {
      var b = document.createElement('button');
      b.className = 'wbBubble';
      b.dataset.char = c;
      b.textContent = c;
      b.setAttribute('aria-label', 'Буква ' + c);
      host.appendChild(b);
    });
  },

  onBubble: function (bubble) {
    if (this._lock) return;
    var self = this;
    var need = this._puzzle.letters[this._idx];
    var slots = $$('#wbSlots .wbSlot');
    if (bubble.dataset.char === need.char) {
      /* верная буква: призрачная буква летит из пузыря в слот по дуге */
      var slot = slots[this._idx];
      var place = function () {
        bubble.classList.add('used');
        slot.classList.add('filled');
        slot.classList.remove('cur');
        slot.innerHTML = '<span class="popIn">' + need.char + '</span>';
        var plate = $$('#wbImages .wb-imgCard')[self._idx];
        if (plate) { plate.classList.add('solved'); plate.querySelector('.wbPlate').innerHTML = '<span>' + need.char + '</span>'; }
        AudioFX.click();
        self._idx++;
        if (slots[self._idx]) slots[self._idx].classList.add('cur');
        if (self._idx >= self._puzzle.word.length) self.win();
      };
      var reduced = (typeof reducedMotion === 'function' && reducedMotion());
      if (!reduced && typeof bubble.animate === 'function') {
        this._flyLetter(bubble, slot, need.char, place);
      } else place();
    } else {
      /* неверная буква: трясём пузырь, ничего не ставим */
      bubble.classList.remove('wrong');
      void bubble.offsetWidth;
      bubble.classList.add('wrong');
      AudioFX.wrong();
    }
  },

  /* призрачная буква летит из пузыря в слот по дуге (Web Animations API) */
  _flyLetter: function (bubble, slot, ch, onDone) {
    var b = bubble.getBoundingClientRect();
    var s = slot.getBoundingClientRect();
    var fly = document.createElement('div');
    fly.className = 'wbFly';
    fly.textContent = ch;
    fly.style.left = (b.left + b.width / 2 - 30) + 'px';
    fly.style.top = (b.top + b.height / 2 - 30) + 'px';
    document.body.appendChild(fly);
    var dx = (s.left + s.width / 2) - (b.left + b.width / 2);
    var dy = (s.top + s.height / 2) - (b.top + b.height / 2);
    var arc = Math.min(90, Math.abs(dx) * 0.3 + 30); /* дуга вверх */
    var anim = fly.animate([
      { transform: 'translate(0,0) scale(1.05)', opacity: 1 },
      { transform: 'translate(' + dx * 0.5 + 'px,' + (dy * 0.5 - arc) + 'px) scale(1.18)', opacity: 1, offset: 0.55 },
      { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(0.72)', opacity: 0.9 }
    ], { duration: 430, easing: 'cubic-bezier(.3,.7,.4,1)' });
    anim.onfinish = function () { fly.remove(); onDone(); };
  },

  win: function () {
    this._lock = true;
    var word = this._puzzle.word;
    AudioFX.fanfare();
    UI.confetti.rain(70);
    UI.mascot.pose('happy');
    KeshaVoice.say('wb.done', { fallbackText: 'Молодец! Ты собрал слово ' + word + '!' });
    award('wordbuilder', 3, ['Слово собрано: ' + word], { score: 3 });
    var ov = document.getElementById('wbAnswer');
    document.getElementById('wbAnswerEmoji').textContent = this._puzzle.answerEmoji;
    document.getElementById('wbAnswerWord').textContent = word;
    ov.hidden = false;
    ov.classList.add('show');
  }
};
```

## `js/games/registry.js`

```javascript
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
```

## `js/wiring.js`

```javascript
/* js/wiring.js — механический сплит из app.js, секции: static wiring + keyboard + cursor/feathers/ambience + single animation loop. Контракт: глобалы в window. */
'use strict';
/* ==================== static wiring ==================== */
$('#btnBack').addEventListener('click', function () { AudioFX.click(); KeshaVoice.say('nav.backToGames', { fallbackText: 'Возвращаемся к играм.' }); Screens.go('hub'); });
$('#logoBtn').addEventListener('click', function () { AudioFX.click(); Screens.go('hub'); });
$('#heroStart').addEventListener('click', function () { AudioFX.click(); Cabinet.open(); });
$('#btnCabinet').addEventListener('click', function () { AudioFX.click(); Cabinet.open(); });
$('#sessChip').addEventListener('click', function () { AudioFX.click(); Cabinet.open(); });
$('#kidFab').addEventListener('click', function () { AudioFX.click(); Cabinet.profileForm(null); });
$('#childChip').addEventListener('click', function () {
  AudioFX.click();
  if (!S().profiles.length) { UI.onboard.open(); return; }
  UI.profile.open(); /* экран «Профиль ребёнка»: внутри — смена профиля и линзы */
});
$('#schedPrev').addEventListener('click', function () { Cabinet.weekOffset--; Cabinet.renderSchedule(); AudioFX.click(); });
$('#schedNext').addEventListener('click', function () { Cabinet.weekOffset++; Cabinet.renderSchedule(); AudioFX.click(); });
$('#schedToday').addEventListener('click', function () { Cabinet.weekOffset = 0; Cabinet.renderSchedule(); AudioFX.click(); $('#cab-schedule').scrollIntoView({ behavior: 'smooth' }); });
$('#jSearch').addEventListener('input', function (e) { Cabinet.filters.q = e.target.value; Cabinet.renderJournal(); });
$('#jFilter').addEventListener('change', function (e) { Cabinet.filters.pid = e.target.value; Cabinet.renderJournal(); });
$('#jSort').addEventListener('change', function (e) { Cabinet.filters.sort = e.target.value; Cabinet.renderJournal(); });
$('#jFrom').addEventListener('change', function (e) { Cabinet.filters.from = e.target.value; Cabinet.renderJournal(); });
$('#jTo').addEventListener('change', function (e) { Cabinet.filters.to = e.target.value; Cabinet.renderJournal(); });
$('#jStars').addEventListener('change', function (e) { Cabinet.filters.stars = +e.target.value; Cabinet.renderJournal(); });
$('#jPrint').addEventListener('click', function () { window.print(); });
$('#jCols').addEventListener('click', function () {
  var cols = S().settings.journalCols, names = { date: 'Дата и время', kid: 'Ребёнок', games: 'Игры', stars: 'Звёзды', note: 'Заметка' };
  UI.drawer.open('Колонки журнала', '<p class="lead">Выберите, что показывать в списке и на печати.</p>' +
    Object.keys(names).map(function (k) { return '<div class="setRow"><label class="switch"><input type="checkbox" data-col="' + k + '"' + (cols[k] ? ' checked' : '') + '> ' + names[k] + '</label></div>'; }).join('') +
    '<div class="dActions"><button class="btnP" id="colsSave">Готово</button></div>',
    function () {
      $('#colsSave').addEventListener('click', function () {
        var patch = {};
        $$('#dPanel [data-col]').forEach(function (c) { patch[c.dataset.col] = c.checked; });
        Store.dispatch({ type: 'settings/patch', payload: { journalCols: patch } });
        UI.drawer.close(); Cabinet.renderJournal(); UI.toast('Колонки обновлены ⚙️');
      });
    });
});
$('#jCsv').addEventListener('click', function () {
  var rows = [['Дата', 'Ребёнок', 'Возраст', 'Минуты', 'Игры', 'Звёзды', 'Заметка']];
  Core.filterSessions(S(), Cabinet.filters, Adapters.now()).forEach(function (s) {
    var p = childById(s.pid) || { name: '—', birthDate: null };
    rows.push([new Date(s.date).toLocaleString('ru-RU'), p.name, Core.ageFromBirth(p.birthDate, 5, Adapters.now()), s.minutes,
      s.entries.map(function (e) { return Core.GAMES[e.game].name + ' ' + e.stars + '★'; }).join('; '),
      Core.sessionStars(s), (s.note || '').replace(/\s+/g, ' ')]);
  });
  var csv = '\uFEFF' + rows.map(function (r) { return r.map(function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; }).join(';'); }).join('\r\n');
  UI.download('kesha-zhurnal.csv', csv, 'text/csv;charset=utf-8'); AudioFX.chime(); UI.toast('CSV выгружен ⬇');
});
$('#jJson').addEventListener('click', function () {
  UI.download('kesha-journal.json', JSON.stringify(Core.filterSessions(S(), Cabinet.filters, Adapters.now()), null, 2), 'application/json');
  AudioFX.chime(); UI.toast('JSON выгружен ⬇');
});
$('#progChild').addEventListener('change', function (e) { Cabinet.prog.pid = e.target.value; Cabinet.renderProgress(); });
$('#progMetric').addEventListener('change', function (e) { Cabinet.prog.metric = e.target.value; Cabinet.renderProgress(); });
$('#progPeriod').addEventListener('change', function (e) { Cabinet.prog.period = e.target.value; Cabinet.renderProgress(); });
$('#progSvg').addEventListener('click', function () {
  var svg = $('#progSvgEl'); if (!svg) { UI.toast('График пуст — нечего выгружать'); return; }
  var clone = svg.cloneNode(true);
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.querySelectorAll('[fill="currentColor"]').forEach(function (n) { n.setAttribute('fill', '#33200F'); });
  clone.querySelectorAll('[stroke="currentColor"]').forEach(function (n) { n.setAttribute('stroke', '#999999'); });
  UI.download('kesha-progress.svg', '<?xml version="1.0" encoding="UTF-8"?>\n' + clone.outerHTML, 'image/svg+xml');
  UI.toast('График сохранён ⬇');
});
$('#progReport').addEventListener('click', function () {
  var text = Core.buildReport(S(), Cabinet.prog, Adapters.now());
  UI.drawer.open('📄 Отчёт для родителей', '<p class="lead">Готовое текстовое резюме по выбранным фильтрам.</p>' +
    '<div class="field"><textarea class="inp" id="repText" style="min-height:280px;font-family:ui-monospace,monospace;font-size:12.5px">' + esc(text) + '</textarea></div>' +
    '<div class="dActions"><button class="btnP sky" id="repCopy">📋 Копировать</button><button class="btnP green" id="repDl">⬇ Скачать .txt</button><button class="btnG" id="repClose">Закрыть</button></div>',
    function () {
      $('#repClose').addEventListener('click', function () { UI.drawer.close(); });
      $('#repCopy').addEventListener('click', function () {
        var v = $('#repText').value;
        var ok = function () { UI.toast('Отчёт скопирован 📋'); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(v).then(ok, function () { $('#repText').select(); try { document.execCommand('copy'); ok(); } catch (e) { UI.toast('Скопируйте текст вручную'); } });
        else { $('#repText').select(); try { document.execCommand('copy'); ok(); } catch (e) { UI.toast('Скопируйте текст вручную'); } }
      });
      $('#repDl').addEventListener('click', function () { UI.download('kesha-report-' + isoDay(Adapters.now()) + '.txt', $('#repText').value, 'text/plain;charset=utf-8'); UI.toast('Отчёт сохранён ⬇'); });
    });
});
$('#goalChild').addEventListener('change', function () { Cabinet.renderGoals(); });
$('#goalAdd').addEventListener('click', function () { Cabinet.goalDrawer(); });
$('#achChild').addEventListener('change', function () { Cabinet.renderAchievements(); });
$('#achGift').addEventListener('click', function () {
  var p = childById($('#achChild').value);
  if (!p) { UI.toast('Сначала добавьте ребёнка 👧'); return; }
  Cabinet.giftDrawer(p);
});
AudioFX.onchange = function () {
  updateSoundUI();
  UI.toast(AudioFX.muted ? 'Звук выключен 🔇' : 'Звук включён 🔊');
  if (Screens.cur === 'hard') HardGame.notice();
  if (Screens.cur === 'cabinet') Cabinet.renderSettings();
};
$('#btnSound').addEventListener('click', function () { AudioFX.toggle(); });
var lastVoiceToast = 0;
Mic.onstate = function (r) {
  updateMicUI();
  if (r === 'on') { UI.toast('Микрофон включён — дуй! 🌬️🎤'); AudioFX.chirp(); KeshaVoice.say('mic.ready', { fallbackText: 'Микрофон готов. Дуй!' }); }
  else if (r === 'off') UI.toast('Микрофон выключен');
  else if (r === 'req') KeshaVoice.say('mic.requested', { fallbackText: 'Разреши доступ к микрофону.' });
  else if (r === 'denied') { UI.toast(UI.phone.env() === 'secure' ? 'Нет доступа к микрофону — играй кнопкой «Ветер» 🌬️' : 'Микрофон работает только по https 📲'); KeshaVoice.say('mic.denied', { fallbackText: 'Микрофон недоступен. Держи кнопку Ветер.' }); }
  else if (r === 'cal-start') UI.toast('Тс-с… слушаю тишину 1 секунду 🤫');
  else if (r === 'cal-done') { UI.toast('Калибровка готова — дуй 🌬️'); AudioFX.chime(); }
  else if (r === 'cal-no-mic') UI.toast('Сначала включи микрофон 🎤');
};
$('#micChip').addEventListener('click', function () { Mic.toggle(); });
$$('.micToggle').forEach(function (b) { b.addEventListener('click', function () { Mic.toggle(); }); });
$$('.calBtn').forEach(function (b) { b.addEventListener('click', function () { Mic.calibrate(); }); });
$$('.pacerBtn').forEach(function (b) { b.addEventListener('click', function () { Breath.toggle(); }); });
$$('.sensInput').forEach(function (inp) {
  inp.value = S().settings.mic.defaultSens;
  inp.addEventListener('input', function () {
    Store.dispatch({ type: 'settings/patch', payload: { mic: { defaultSens: parseFloat(inp.value) } } });
    Mic.sens = parseFloat(inp.value);
    $$('.sensInput').forEach(function (o) { if (o !== inp) o.value = inp.value; });
  });
});
$$('.diffSelect').forEach(function (sel) {
  var g = sel.dataset.game;
  sel.value = S().settings.difficulty[g];
  sel.addEventListener('change', function () {
    var patch = {}; patch[g] = sel.value;
    Store.dispatch({ type: 'settings/patch', payload: { difficulty: patch } });
    AudioFX.click(); GameRegistry[g].restart();
    UI.toast(Core.GAMES[g].name + ': режим «' + Core.DIFF_NAME[sel.value] + '»');
  });
});

/* ==================== keyboard ==================== */
document.addEventListener('keydown', function (e) {
  if (e.target.matches('input,textarea,select')) return;
  if (UI.onboard.isOpen() || UI.pin.isOpen()) return;
  if (UI.tutorial.isOpen()) {
    if (e.key === 'Enter') { e.preventDefault(); UI.tutorial.finish(!KeshaVoice.isPlaying()); }
    if (e.key === 'Escape') { e.preventDefault(); UI.tutorial.finish(false); }
    return;
  }
  if (e.key === 'Escape') {
    if (UI.drawer.isOpen()) { UI.drawer.close(); return; }
    if (UI.phone.isOpen()) { UI.phone.close(); return; }
    if (UI.result.isOpen()) return;
    if (GameRegistry[Screens.cur]) { if (Screens.paused) UI.pause.close(); else UI.pause.open(); }
    return;
  }
  if (UI.drawer.isOpen() || UI.result.isOpen() || Screens.paused || UI.phone.isOpen()) return;
  var cur = Screens.cur;
  if ((cur === 'ship' || cur === 'balloon') && e.code === 'Space') { e.preventDefault(); Input.held = true; $$('.windBtn').forEach(function (b) { b.classList.add('blowing'); }); return; }
  if (cur === 'syll' && e.code === 'Space') { e.preventDefault(); if (!e.repeat) SyllGame.tap(); return; }
  if (cur === 'rhythm') {
    if (e.key === '1' || e.key === 'ArrowLeft') { e.preventDefault(); RhythmGame.tap(0); }
    if (e.key === '2' || e.key === 'ArrowRight') { e.preventDefault(); RhythmGame.tap(1); }
  }
  if (cur === 'hard' && HardGame.st && HardGame.st.phase === 'ask') {
    if (e.key === '1') { e.preventDefault(); HardGame.answer(false); }
    if (e.key === '2') { e.preventDefault(); HardGame.answer(true); }
  }
  if (cur === 'math' && MathGame.st && MathGame.st.phase === 'ask' && /^[1-7]$/.test(e.key)) {
    var i = Number(e.key) - 1, btn = $$('#mathOptions .mathOpt')[i];
    if (btn) { e.preventDefault(); MathGame.answer(i, btn); }
  }
  if (cur === 'odd' && OddGame.st && OddGame.st.phase === 'pick' && ['1', '2', '3', '4'].indexOf(e.key) >= 0) {
    var cards = $$('#oddGrid .ocard'), k = Number(e.key) - 1;
    if (cards[k]) OddGame.pick(k, cards[k]);
  }
});
document.addEventListener('keyup', function (e) { if (e.code === 'Space') UI.releaseWind(); });

/* ==================== cursor, feathers, ambience, scrollspy ==================== */
var FEATHER_SVG = '<svg viewBox="0 0 28 28" width="28" height="28"><path d="M5 5C14 6.5 21 13 23 23 13 21 6.5 14 5 5Z" fill="#FF7A1A" stroke="#33200F" stroke-width="1.8"/><path d="M8 8L20 20" stroke="#FFF6E3" stroke-width="1.5" stroke-linecap="round"/></svg>';
var lastMove = Adapters.perf(), mmPending = false, mmX = 0, mmY = 0;
document.addEventListener('mousemove', function (e) {
  mmX = e.clientX; mmY = e.clientY; lastMove = Adapters.perf();
  document.body.classList.remove('cursor-idle');
  document.body.style.setProperty('--mx', (e.clientX - 6) + 'px');
  document.body.style.setProperty('--my', (e.clientY - 6) + 'px');
  if (!mmPending) { mmPending = true; Adapters.raf(function () { mmPending = false; UI.mascot.track(mmX, mmY); }); }
}, { passive: true });
document.addEventListener('pointerdown', function (e) {
  UI.mascot.wake(); Cabinet.idle = 0;
  if (!finePointer || reducedMotion() || coarse) return;
  if (!e.target.closest('button,a,[role=button],.gcard,.ocard,.mathOpt,.pick,.pickS,.slot,.achCard,input,select,label')) return;
  if (document.querySelectorAll('.featherFx').length > 10) return;
  var f = document.createElement('span'); f.className = 'featherFx'; f.innerHTML = FEATHER_SVG;
  f.style.left = (e.clientX - 6) + 'px'; f.style.top = (e.clientY - 6) + 'px';
  f.style.rotate = (Adapters.random() * 40 - 20) + 'deg';
  document.body.appendChild(f);
  f.addEventListener('animationend', function () { f.remove(); });
  setTimeout(function () { f.remove(); }, 1400);
}, { capture: true });
document.addEventListener('keydown', function () { Cabinet.idle = 0; UI.mascot.wake(); }, { capture: true });

var hubPhrases = ['Привет! Я Кеша 🦜', 'Чик-чирик! Во что поиграем?', 'Дуй сильнее — кораблик плывёт! ⛵', 'Найди лишнюю картинку! 🧩', 'Ла — твёрдо, ля — мягко! 🪨🌿', 'Хлопай: со-ба-ка! 👏', 'Посчитаем яблоки? 🍎', 'Собери все награды! 🏆'];
var phIdx = 0;
setInterval(function () {
  if (Screens.cur !== 'hub' || document.hidden || UI.mascot.sleep) return;
  var b = $('#bubble'); b.style.opacity = 0;
  setTimeout(function () { phIdx = (phIdx + 1) % hubPhrases.length; b.textContent = hubPhrases[phIdx]; b.style.opacity = 1; }, 320);
}, 5200);
setInterval(function () {
  if (Screens.cur !== 'hub' || document.hidden || AudioFX.muted) return;
  if (Adapters.random() < .5) AudioFX.pad();
  if (!reducedMotion() && Adapters.random() < .6) {
    var bird = document.createElement('div'); bird.className = 'bird';
    bird.style.top = (10 + Adapters.random() * 22) + 'vh'; bird.innerHTML = '<span>🦜</span>';
    $('#birdLayer').appendChild(bird); AudioFX.bird();
    bird.addEventListener('animationend', function () { bird.remove(); });
    setTimeout(function () { bird.remove(); }, 10000);
  }
}, 11000);
if (!reducedMotion()) {
  for (var li = 0; li < 6; li++) {
    var leaf = document.createElement('div'); leaf.className = 'leafP'; leaf.textContent = ['🍃', '🌿', '🪶'][li % 3];
    leaf.style.left = (4 + Adapters.random() * 88) + 'vw';
    leaf.style.animationDuration = (14 + Adapters.random() * 12) + 's';
    leaf.style.animationDelay = (-Adapters.random() * 20) + 's';
    leaf.style.fontSize = (15 + Adapters.random() * 11) + 'px';
    $('#bg').appendChild(leaf);
  }
}
/* системная настройка reduce меняется на лету — синхронизируем атрибут темы,
   чтобы CSS- и JS-гейты (включая уже созданные листья) слушали одно и то же */
if (mqReduce.addEventListener) {
  mqReduce.addEventListener('change', function (e) {
    document.documentElement.setAttribute('data-motion', e.matches || S().settings.motion === 'reduced' ? 'reduced' : 'full');
    if (e.matches) $$('.leafP').forEach(function (l) { l.remove(); });
  });
}
var scrollTick = false;
window.addEventListener('scroll', function () {
  if (scrollTick) return;
  scrollTick = true;
  Adapters.raf(function () {
    var y = scrollY;
    if (Screens.cur === 'hub') {
      $('#sun').style.transform = 'translateY(' + y * .12 + 'px)';
      $('#leavesBack').style.transform = 'translateY(' + y * .06 + 'px)';
      $('#leavesFront').style.transform = 'translateY(' + y * .025 + 'px)';
    }
    var links = Screens.cur === 'cabinet' ? $$('.tabsIn a') : Screens.cur === 'hub' ? $$('#hubNav a') : [];
    if (links.length) {
      var best = null, bestTop = -1e9;
      links.forEach(function (a) {
        var el = document.getElementById(a.dataset.spy); if (!el) return;
        var top = el.getBoundingClientRect().top - (Screens.cur === 'cabinet' ? 140 : 100);
        if (top <= 0 && top > bestTop) { bestTop = top; best = a; }
      });
      links.forEach(function (a) { a.classList.toggle('active', a === best || (best === null && a === links[0])); });
    }
    scrollTick = false;
  });
}, { passive: true });

/* ==================== single animation loop ==================== */
window.addEventListener('resize', function () {
  UI.confetti.resize(); UI.measureDock();
  var g = GameRegistry[Screens.cur]; if (g && g.resize) g.resize();
});
if (window.visualViewport) visualViewport.addEventListener('resize', function () {
  var g = GameRegistry[Screens.cur]; if (g && g.resize) g.resize();
});
var meterFills = $$('.micMeterFill'), voiceWarns = $$('.voiceWarn');
var rafId = 0, last = Adapters.perf(), sessionAcc = 0;
function tick(now) {
  var dt = Math.min((now - last) / 1000, .05); last = now;
  if (document.hidden) { rafId = Adapters.raf(tick); return; } /* батарея: фон = ноль работы */
  var t = now / 1000;
  Mic.update(dt, t); Input.update(dt); UI.mascot.tick(dt);
  var g = GameRegistry[Screens.cur];
  var wind = Math.max(Mic.enabled ? Mic.level : 0, Input.wind);
  var blocked = Screens.paused || UI.drawer.isOpen() || UI.phone.isOpen() || UI.onboard.isOpen() || UI.pin.isOpen() || UI.tutorial.isOpen() || document.hidden;
  if (g && g.update && !blocked) g.update(dt, t, wind);
  AudioFX.setWind(g && g.windSound && !blocked ? wind : 0);
  UI.confetti.update(dt);
  if (S().session) {
    sessionAcc += dt;
    if (sessionAcc > .5) {
      sessionAcc = 0;
      var txt = UI.sessionFmt(UI.sessionElapsed());
      $('#sessTime').textContent = txt;
      var live = $('#sessTimerLive'); if (live) live.textContent = txt;
    }
  }
  var lv = Mic.level;
  meterFills.forEach(function (m) { m.style.transform = 'scaleX(' + lv + ')'; });
  voiceWarns.forEach(function (w) { w.classList.toggle('show', Mic.enabled && Mic.voiceOnly); });
  if (Mic.voiceOnly && t - lastVoiceToast > 7) { lastVoiceToast = t; UI.toast('Это голос 🗣️ А нужен выдох — подуй 🌬️'); }
  if (finePointer && !coarse && Adapters.perf() - lastMove > 6000) document.body.classList.add('cursor-idle');
  if (Screens.cur === 'cabinet') {
    Cabinet.idle += dt;
    var acc = S().settings.access;
    if (acc.pinHash && Cabinet.unlocked && Cabinet.idle > acc.autoLockMin * 60) {
      Cabinet.unlocked = false; Screens.go('hub'); UI.pin.open(); UI.toast('Кабинет заблокирован 🔒');
    }
  }
  rafId = Adapters.raf(tick);
}
function startLoop() { if (rafId) Adapters.caf(rafId); last = Adapters.perf(); rafId = Adapters.raf(tick); }

```

## `js/boot.js`

```javascript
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
```

## `README.md`

```markdown
# Игры Попугая 🦜

Логопедический PWA-комплекс для детей: 7 мини-игр, говорящий маскот Кеша, кабинет специалиста, профиль ребёнка с тремя линзами. Работает офлайн, устанавливается на телефон, все данные остаются на устройстве.

## Стек

- **Vanilla JavaScript (ES5)** — без сборки и зависимостей; классические `<script defer>` в фиксированном порядке
- **Canvas 2D** — игры «Кораблик и ветер», «Воздушный шарик»
- **Web Audio API** — синтез эффектов (AudioFX), нейро-озвучка Кеши (KeshaVoice: MP3 → SpeechSynthesis), анализ дыхания
- **MediaRecorder** — запись речевых попыток ребёнка для специалиста
- **Service Worker + Web App Manifest** — офлайн-режим (cache-first) и установка на телефон
- **localStorage** — версионированное хранилище (Store + DB с миграциями)

## Запуск

Нужен любой статический сервер (Service Worker работает только по http/localhost):

```bash
npx serve .          # или: python -m http.server 8080
# или в Windows: powershell -File tools/serve.ps1
```

Открыть `http://127.0.0.1:8080/`. Для проверки PWA: DevTools → Application → Manifest / Service Workers; офлайн — вкладка Network → Offline и перезагрузка.

## Структура

```
index.html          разметка + подключение css/ и js/ (порядок важен!)
manifest.json       PWA-манифест (иконки, тема, standalone)
sw.js               Service Worker: пре-кэш ядра + runtime-кэш шрифтов/озвучек
assets/icons/       icon.svg (из логотипа) + PNG 192/512/maskable
tools/              split.sh (история сплита), serve.ps1, make-icons.html

css/  base · background · hub · games · cabinet · overlays · toast ·
      profile · responsive · a11y · print

js/   adapters.js     единственная граница с платформой (localStorage, media, raf…)
      utils.js        $, $$, clamp, lerp, esc, isoDay…
      core.js         ЧИСТЫЕ данные и правила: игры, профили, уровни, отчёты (без DOM)
      store.js        Store (редьюсер/подписки) + DB (версии, миграции)
      audio-fx.js     синтезированные звуки
      kesha-voice.js  озвучка Кеши
      recorder.js     общий микрофонный поток + MediaRecorder (клипы занятий)
      mic.js          гейт «ветер ≠ голос»: ВЧ-полоса 2–8 кГц + жёсткое отсечение речи
      achievements.js каталог наград и условия выдачи
      ui/             toast · mascot · hub · screens · cabinet · streak · profile
      games/          ship · balloon · odd · rhythm · hard · syll · math · registry
      wiring.js       статические обработчики, клавиатура, анимационный цикл
      boot.js         запуск (строго последним)
```

Правило порядка: список `<script defer>` в index.html повторяет порядок секций исходного монолита (см. `tools/split.sh`); `boot.js` подключается последним.

## Архитектура

Слои: **Adapters → Core (чистые функции) → Store → DB → AudioFX / KeshaVoice / Recorder / Mic → UI / Games → wiring → boot**.

- Core не трогает DOM, window и хранилище — только Adapters.
- Все результаты игр проходят через единую точку `award()` (js/ui/mascot.js): обновление best/серии раундов, запись в занятие, начисление звёзд в дневную цель (`Streak.onStars`), проверки достижений.
- Достижения — чистые условия над состоянием (`Achievements.check`), выдача с тостом `Toast.reward`.
- Уведомления — модуль `Toast` (типы reward/stars/streak/info/warn); старая сигнатура `UI.toast(msg, action)` сохранена как шим.
- Микрофон один на всех: `Recorder.ensure()` даёт общий поток; `Mic` считает «ветер» (выдох), `Recorder.start/stop` пишет клипы занятия. Голос отсекается жёстко: гласные (форманты 300–800 Гц в НЧ-полосе или пиковый спектр) → airflow = 0.
- Экран «Профиль ребёнка» (`js/ui/profile.js`) — обложка с аватаром-эволюцией (🥚→🐣→🦜→🏆 по `Core.LEVELS`), три линзы: ребёнок (плитки игр, «Мой путь»), родитель (домашка, дневник), специалист (PIN как в кабинете, статистика, тепловая карта игр). «Сохранить в PDF» — `window.print()` + правила `@media print` в css/print.css (режим `body.print-profile`).

## Правило релиза

При любом изменении js/css/html **поднять `VERSION` в sw.js** — иначе клиенты останутся на старом кэше (cache-first). Список `PRECACHE` должен совпадать с фактическими подключениями index.html.

## Политика приватности

- **Все данные хранятся только на устройстве** (localStorage): имя ребёнка, возраст, аватар, прогресс, журнал занятий, настройки. Ни один байт не отправляется на сервер — серверов у проекта нет.
- **Микрофон включается только по кнопке** и используется для двух задач: анализ дыхания (энергия полос в браузере, в реальном времени, никуда не записывается) и запись попыток через MediaRecorder. Записи (clips) живут в памяти страницы до перезагрузки, воспроизводятся только локально в кабинете/профиле специалиста и не сохраняются на диск.
- **Нет** телеметрии, аналитики, рекламы, cookies, аккаунтов и сетевых запросов, кроме Google Fonts (шрифты; при офлайне используется системный шрифт) и опциональных MP3-озвучек из локальной папки assets/audio.
- Данные ребёнка минимальны: имя, аватар, возраст. Удаление профиля в кабинете удаляет все связанные данные безвозвратно.
- PIN специалиста хранится как SHA-256-хеш (или FNV-1a fallback) — пароль в открытом виде не сохраняется.
```


---

# ЧАСТЬ 4: СПЕЦИФИКАЦИЯ ДЛЯ ПОРТИРОВАНИЯ НА UNITY

Проверочный список «что учесть при переносе». Порядок — по подсистемам. Пометки: 🟢 переносится напрямую, 🟡 нужна реализация на Unity API, 🔴 требуется плагин/нативный код.

## Ядро и данные

- 🟢 **SaveState** (см. таблицу 1.3) → сериализуемый класс + JSON (`JsonUtility` или Newtonsoft). Сохранять в `Application.persistentDataPath/save.json`, хранить поле версии `v` и написать миграции `v3/v4 → текущая`.
- 🟡 **Store (Redux)** → `GameStateManager : MonoBehaviour` (или чистый C#-класс) с `Dispatch(GameAction)`, `Reducer(GameState, GameAction)`, `event Action<GameState, GameAction> OnChanged`. 30 экшенов из ЧАСТИ 1 — один switch. UI подписывается через `OnChanged`.
- 🟢 **Core.GAMES / Core.ZONES** → `ScriptableObject`-каталог (`GameDefinition`: id, name, emoji, color, zone, skill, desc; `ZoneDefinition`: name, emoji, color, x, y) + `Dictionary<string, GameDefinition>`.
- 🟢 `Core.normalizeProfile` / `Core.normalize` — портировать как чистые C#-функции нормализации сохранений (обязательны: старые сохранения без новых полей).
- 🟡 `Streak` / дневная цель: расчёт «локального дня» (`isoDay`) — в Unity использовать локальное время устройства, НЕ UTC.

## Игры

- 🟢 **wordbuilder.js / logic.js / math.js / odd.js / hard.js** — DOM-логика → Unity UI (Canvas + Button/GridLayoutGroup). Для **wordbuilder** потребуется система Drag-and-Drop на Unity UI (EventSystem + `IBeginDragHandler/IDragHandler/IEndDragHandler`) — сейчас это клики по пузырям-кнопкам; также сохранить логику «2 буквы-обманки + перемешивание» и «неверная буква трясётся» (анимация shake через DOTween/Animation).
- 🟡 **scales.js** — Pointer-drag с «прилипанием» к чаше и наклоном коромысла (`transform.rotation` по перегрузу). В Unity — тот же стейт-машина: place → checkBalance → win/lose (перебор дважды = проигрыш).
- 🟡 **maze.js** — `Path2D` + `isPointInStroke` → Unity: `LineRenderer`/`EdgeCollider2D` по тем же опорным точкам (маршрут зашит в `_buildLevel`), ведение пальцем + проверка попадания в коллайдер; след — `TrailRenderer`.
- 🟡 **paint.js** — рисование → `RenderTexture` + кисти (текстура «мелки» = 5 смещённых проходов с alpha 0.2 — алгоритм в `_strokeSeg`); flood fill → `Texture2D.GetPixels32/SetPixels32` + стековый алгоритм с допуском TOL=48 (алгоритм в `floodFill`); экспорт рисунков → `Texture2D.EncodeToPNG` вместо webp; хранение галереи (FIFO 10) → файлы в persistentDataPath + индекс JSON.
- 🔴 **ship.js / balloon.js (микрофон-выдох)** — потребуется плагин микрофона из Unity (`Microphone` API + FFT): перенести алгоритм из `mic.js`/`recorder.js` — полоса выдоха 1800–8000 Гц через `lowpass/highpass` фильтры, спектральная плоскостность, жёсткий гейт голоса (НЧ-энергия > порога → airflow = 0). Плюс фолбэк-кнопка «Ветер» (удержание) — уже есть в UI.
- 🔴 **Recorder (запись попыток)** — `Microphone.Start` + `AudioClip.EncodeToWAV`; клипы в постоянное хранилище (в веб-версии они только в памяти).
- 🔴 **kesha-voice.js (TTS)** — нативный TTS-плагин (Android: `TextToSpeech`, iOS: `AVSpeechSynthesizer`); логика «MP3 → fallback TTS» сохраняется.
- 🟡 **audio-fx.js (синтез WebAudio)** — заменить набором AudioClip (библиотека звуков); `AudioFX.chime/chirp/fanfare/wrong` — обычные `AudioSource.PlayOneShot`.

## UI и прочее

- 🟡 **Карта островов** (hub.js рендерит острова по процентным координатам `Core.ZONES`) → Unity UI/спрайты с anchored-позициями в тех же процентах; пунктирный маршрут — `LineRenderer` с анимацией dashoffset; летающий Кеша — аниматор по тем же вейпоинтам.
- 🟢 **Toast / GiftBox / ZoneCover** — обычные UI-префабы; тайминги анимаций брать из CSS-keyframes (shake 0.5s×2, candyPop cubic-bezier(.2,1.6,.4,1) 0.7s).
- 🟢 **Achievements** — чистые условия `condition(state, context)` → C#-предикаты; каталог 16 наград с эмодзи/описаниями из `achievements.js`.
- 🟢 **Биомы** (zones.css) → фон-префабы (градиенты + паттерны в Unity — спрайты или шейдер); частицы (листья/ноты/пузыри) → `ParticleSystem` (те же ключевые параметры: 13 штук на десктопе, 8 на мобилках, скорость/ротация — из keyframes `leafFall/noteFloat`).
- 🔴 **Service Worker / PWA** — не переносится (нативное приложение); офлайн-режим Unity обеспечивается локальными данными.
- 🟢 **Музыка/звук**: `music.js` — `AudioSource` loop (файл background-jungle.mp3 уже в assets/audio); глобальный mute — тумблер настроек.
- 🟢 **Спец-примечания**: `kesha_specialist` (localStorage) → отдельный JSON в persistentDataPath; фото специалиста — файл в хранилище.

## Порядок портирования (рекомендация)

1. Ядро: SaveState + Store + Core-каталоги (без UI) + автотесты на редьюсере (30 экшенов).
2. Игры без микрофона: odd → math → logic → wordbuilder (DnD) → scales (drag) → maze (trail) → paint (brush+fill).
3. UI-оболочка: хаб-карта, кабинет, профиль с линзами, диаграммы родителя.
4. Микрофон-игры: ship → balloon (алгоритм из mic.js уже описан — портируется последним, т.к. требует устройство).
5. Аудио/TTS/музыка + достижения/подарки/стикеры.
