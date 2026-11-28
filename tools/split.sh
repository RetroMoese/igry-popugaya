#!/usr/bin/env bash
# split.sh — механический сплит монолита app.js (3904 строки) и styles.css (922 строки)
# в модули js/ и css/. Ноль правок логики: только перенос строк по границам секций.
# Правки против оригинала: удалены строки 7-8 app.js ((function () { + 'use strict';)
# и строка 3904 (})();). Каждый js-файл получает свой 'use strict'.
# Проверка: реконкатенация (без шапок) == оригинал минус эти 3 строки.
set -euo pipefail
cd "$(dirname "$0")/.."

mkdir -p js/ui js/games css assets/icons

mkjs() { # $1=относительный путь  $2=диапазон  $3=описание секций
  { printf '/* js/%s — механический сплит из app.js, секции: %s. Контракт: глобалы в window. */\r\n' "$1" "$3"
    printf "'use strict';\r\n"
    sed -n "${2}p" app.js
  } > "js/$1"
}

mkjs adapters.js    '1,35'      'шапка + Adapters (строки 1-35, без 7-8: снята обёртка IIFE)'
mkjs utils.js       '36,74'     'utils'
mkjs core.js        '75,527'    'Core: pure data + rules'
mkjs store.js       '528,734'   'Store + DB (versioned persistence + migration)'
mkjs audio-fx.js    '735,815'   'AudioFX: synthesized effects'
mkjs kesha-voice.js '816,914'   'KeshaVoice: MP3 first, SpeechSynthesis fallback'
mkjs mic.js         '915,997'   'Mic: airflow-only analysis'
mkjs achievements.js '998,1054' 'Achievements: pure conditions + granting'
mkjs ui/toast.js    '1055,1073' 'UI: toasts (шаг 3 заменит на модуль Toast)'
mkjs ui/mascot.js   '1074,1228' 'UI: confetti + mascot + praise/award'
mkjs ui/hub.js      '1229,1370' 'UI: drawer/download/autocal + header/shelf/hub + session helpers'
mkjs ui/screens.js  '1371,1759' 'UI: result/pause/tutorial/onboarding + cabinet PIN + phone/QR + Breath pacer + Screens'
mkjs games/ship.js    '1760,1966' 'GAME: ship'
mkjs games/balloon.js '1967,2154' 'GAME: balloon'
mkjs games/odd.js     '2155,2253' 'GAME: odd one out'
mkjs games/rhythm.js  '2254,2347' 'GAME: rhythm'
mkjs games/hard.js    '2348,2446' 'GAME: hard / soft'
mkjs games/syll.js    '2447,2557' 'GAME: syllable paths'
mkjs games/math.js    '2558,2677' 'GAME: math'
mkjs games/registry.js '2678,2684' 'GameRegistry: one interface for all games'
mkjs ui/cabinet.js  '2685,3569' 'Cabinet: 9 tabs + settings application + mic UI'
mkjs wiring.js      '3570,3873' 'static wiring + keyboard + cursor/feathers/ambience + single animation loop'
# boot.js: 3874-3903; строка 3904 (})();) не переносится
mkjs boot.js        '3874,3903' 'boot'

# adapters.js — особый: строки 7-8 ((function () { и 'use strict';) удаляются
{ printf '/* js/adapters.js — механический сплит из app.js, секции: шапка + Adapters (строки 1-35, без 7-8). */\r\n'
  printf "'use strict';\r\n"
  sed -n '1,35p' app.js | sed '7,8d'
} > js/adapters.js

echo '--- JS: проверка реконкатенации ---'
: > /tmp/recomb.js
for f in adapters.js utils.js core.js store.js audio-fx.js kesha-voice.js mic.js achievements.js \
         ui/toast.js ui/mascot.js ui/hub.js ui/screens.js \
         games/ship.js games/balloon.js games/odd.js games/rhythm.js games/hard.js games/syll.js games/math.js games/registry.js \
         ui/cabinet.js wiring.js boot.js; do
  tail -n +3 "js/$f" >> /tmp/recomb.js
done
sed '7,8d' app.js | sed '$d' | tr -d '\r' > /tmp/expected.js
if diff -q /tmp/recomb.js /tmp/expected.js >/dev/null; then echo 'JS SPLIT OK: реконкатенация построчно равна оригиналу (без обёртки IIFE, LF)'; else echo 'JS SPLIT MISMATCH!'; diff /tmp/recomb.js /tmp/expected.js | head -20; exit 1; fi

mkcss() { # $1=имя  $2=диапазон  $3=описание
  { printf '/* css/%s — механический сплит из styles.css, секции: %s */\r\n' "$1" "$3"
    sed -n "${2}p" styles.css
  } > "css/$1"
}

mkcss base.css       '1,87'   'шапка + :root-переменные + base'
mkcss background.css '88,112' 'ambient background (#bg, blobs, leaves, birds, grain)'
mkcss hub.css        '161,287' 'hero + mascot + game grid + reward shelf + about/footer'
mkcss games.css      '288,493' 'canvas game shell + dock + 7 игр (odd/rhythm/hard/syll/math)'
mkcss cabinet.css    '494,676' 'cabinet shell + session/schedule/kids/journal/progress/goals/achievements/settings/method'
mkcss overlays.css   '677,785' 'overlays + Kesha bubble/toasts/fx'
mkcss responsive.css '786,897' 'hover-only + responsive'
mkcss a11y.css       '898,905' 'reduced motion'
mkcss print.css      '906,923' 'print: journal only (последняя строка 923 без \\n)'

# base.css — особый: два диапазона (1-87 и 113-160), ambient (88-112) вынесен в background.css
{ printf '/* css/base.css — механический сплит из styles.css, секции: шапка/:root/base + header + screens. */\r\n'
  sed -n '1,87p' styles.css
  sed -n '113,160p' styles.css
} > css/base.css

echo '--- CSS: проверка реконкатенации ---'
{ tail -n +2 css/base.css | sed -n '1,87p'
  tail -n +2 css/background.css
  tail -n +2 css/base.css | sed -n '88,$p'
  tail -n +2 css/hub.css
  tail -n +2 css/games.css
  tail -n +2 css/cabinet.css
  tail -n +2 css/overlays.css
  tail -n +2 css/responsive.css
  tail -n +2 css/a11y.css
  tail -n +2 css/print.css
} > /tmp/recomb.css
tr -d '\r' < styles.css > /tmp/expected.css
if diff -q /tmp/recomb.css /tmp/expected.css >/dev/null; then echo 'CSS SPLIT OK: реконкатенация построчно равна оригиналу'; else echo 'CSS SPLIT MISMATCH!'; diff /tmp/recomb.css /tmp/expected.css | head -20; exit 1; fi

echo '--- Размеры ---'
wc -l js/*.js js/ui/*.js js/games/*.js css/*.css | sort -k2
