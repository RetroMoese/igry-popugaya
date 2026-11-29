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
  { min: 0, emoji: '🥚', name: 'Новичок', ring: '#4A90D9' },
  { min: 10, emoji: '🐣', name: 'Ученик', ring: '#4CA818' },
  { min: 30, emoji: '🦜', name: 'Говорун', ring: '#FFC53D' },
  { min: 60, emoji: '🏆', name: 'Мастер', ring: '#FF4D6D' }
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

