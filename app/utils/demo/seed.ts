/**
 * Сид демо-данных: два курса, пять аккаунтов, насыщенный контент.
 * Пароли не проверяются — любой непустой пароль подходит demo-*.
 */
import type { DemoState } from './types'

const now = Date.now()
const DAY = 86_400_000
const iso = (offsetDays: number, hour = 12) =>
  new Date(now + offsetDays * DAY + (hour - new Date().getHours()) * 3_600_000).toISOString()
const date = (offsetDays: number) => new Date(now + offsetDays * DAY).toISOString().slice(0, 10)
const uid = (() => { let n = 0; return () => `demo${++n}` })()

export function seedState(): DemoState {
  uid() // не сбрасываем — id должны быть стабильны между сидами? нет, uid локален
  return {
    session: null,
    users: [
      { username: 'demo-admin', pseudonym: 'Демид Администраторов', role: 'admin', createdAt: iso(-120) },
      { username: 'demo-teacher', pseudonym: 'Анна Учителева', role: 'teacher', createdAt: iso(-120) },
      { username: 'demo-colleague', pseudonym: 'Игорь Коллегин', role: 'teacher', createdAt: iso(-120) },
      { username: 'demo-student', pseudonym: 'Артём Учеников', role: 'student', createdAt: iso(-90) },
      { username: 'demo-student2', pseudonym: 'Мария Ученикова', role: 'student', createdAt: iso(-90) },
    ],
    courses: [
      seedWebDev(),
      seedAlgebra(),
    ],
    activity: {
      'demo-admin': { lastSeenAt: iso(0, 9), days: [date(-2), date(-1), date(0)] },
      'demo-teacher': { lastSeenAt: iso(0, 10), days: [date(-6), date(-3), date(-1), date(0)] },
      'demo-colleague': { lastSeenAt: iso(-1, 15), days: [date(-4), date(-1)] },
      'demo-student': { lastSeenAt: iso(0, 8), days: [date(-5), date(-2), date(0)] },
      'demo-student2': { lastSeenAt: iso(-1, 20), days: [date(-7), date(-3)] },
    },
  }
}

function seedWebDev() {
  const slug = 'web-dev'
  return {
    slug,
    title: 'Веб-разработка',
    description: 'Интенсив по фронтенду с нуля: как устроен интернет и браузер, вёрстка на HTML и CSS (семантика, Flexbox и Grid, адаптив), основы JavaScript — переменные, функции, массивы. В курсе 6 конспектов со встроенными проверочными квизами, лабораторная по вёрстке лендинга и домашние задания с проверкой. Лента для вопросов, журнал посещаемости и оценки 2–5. Это демо: войдите как demo-student (пароль любой) и попробуйте сдать задание или пройти квиз.',
    teacher: 'demo-teacher',
    gradingScale: { type: 'grade5' } as const,
    createdAt: iso(-60),
    students: ['demo-student', 'demo-student2'],
    groups: [
      { id: 'grp-a', title: 'Поток А', members: ['demo-student'], createdAt: iso(-50) },
      { id: 'grp-b', title: 'Поток Б', members: ['demo-student2'], createdAt: iso(-50) },
    ],
    materials: [
      {
        id: 'm-internet',
        slug: 'internet',
        title: 'Как устроен интернет',
        type: 'doc',
        createdAt: iso(-55),
        updatedAt: iso(-10),
        groups: ['public'],
        content: `## Что происходит, когда вы открываете сайт

Каждый раз, когда вы вводите адрес в браузере, за кулисами происходит целая цепочка событий. Разберём её по шагам.

### Шаг 1. DNS — телефонная книга интернета

Браузер знает адрес сайта как \`example.com\`, но серверам нужны числа. DNS (Domain Name System) превращает имя в IP-адрес — например, \`93.184.216.34\`.

> DNS работает как телефонная книга: имя → номер.

### Шаг 2. HTTP-запрос

Браузер открывает TCP-соединение и отправляет HTTP-запрос:

\`\`\`http
GET /index.html HTTP/1.1
Host: example.com
\`\`\`

Сервер отвечает HTML-документом, а затем браузер догружает CSS, JS и картинки — часто параллельно.

### Шаг 3. Рендеринг

Браузер строит DOM и CSSOM, объединяет их в render tree и рисует страницу. JavaScript может менять DOM в любой момент — отсюда и «реактивность» современных сайтов.

## Полезные термины

| Термин | Что это |
| ------ | ------- |
| HTTP | протокол запросов и ответов |
| HTTPS | то же + шифрование (TLS) |
| CDN | сеть серверов, отдающих статику ближе к пользователю |
| SSR | рендеринг на сервере |

## Домашнее обдумывание

1. Почему HTTPS важен даже для обычного блога?
2. Что произойдёт, если DNS-сервер недоступен?
`,
        attachments: [],
        links: [{ title: 'MDN: Как работает веб', url: 'https://developer.mozilla.org/ru/docs/Learn/Getting_started_with_the_web' }],
        quizzes: [],
      },
      {
        id: 'm-html',
        slug: 'html-css',
        title: 'HTML и CSS: первые шаги',
        type: 'doc',
        createdAt: iso(-50),
        updatedAt: iso(-6),
        groups: ['public'],
        content: `## Анатомия HTML-документа

Каждая веб-страница — это дерево элементов. Минимальный документ выглядит так:

\`\`\`html
<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <title>Моя страница</title>
</head>
<body>
  <h1>Привет!</h1>
</body>
</html>
\`\`\`

### Семантика важна

\`<header>\`, \`<nav>\`, \`<main>\`, \`<article>\`, \`<footer>\` — не просто div'ы. Скринридеры и поисковики понимают структуру по семантическим тегам.

## CSS: три способа подключить

1. **Инлайн** — \`style="..."\` прямо в атрибуте (только для экспериментов)
2. **Внутренний** — \`<style>\` в \`<head>\`
3. **Внешний файл** — \`<link rel="stylesheet" href="style.css">\` — так делают всегда

### Каскад и специфичность

Когда два правила конфликтуют, побеждает более специфичное:

- \`p\` — специфичность (0,0,1)
- \`.intro\` — (0,1,0)
- \`#main\` — (1,0,0)

При равной специфичности побеждает то, что **ниже** в файле.

## Практика

Сверстайте визитку: шапка с именем, пара абзацев о себе, список навыков. Без JavaScript — только HTML и CSS.
`,
        attachments: [],
        links: [],
        quizzes: [
          {
            id: 'q-html-basics',
            title: 'Проверка: HTML и CSS',
            showAnswers: true,
            createdAt: iso(-45),
            updatedAt: iso(-8),
            questions: [
              {
                id: 'q1', type: 'single', points: 1,
                prompt: 'Какой тег задаёт заголовок первого уровня?',
                options: [
                  { id: 'a', text: '<h1>' }, { id: 'b', text: '<head>' },
                  { id: 'c', text: '<header>' }, { id: 'd', text: '<title>' },
                ],
                correct: 'a',
              },
              {
                id: 'q2', type: 'multi', points: 2,
                prompt: 'Что из перечисленного — семантические теги?',
                options: [
                  { id: 'a', text: '<main>' }, { id: 'b', text: '<div>' },
                  { id: 'c', text: '<article>' }, { id: 'd', text: '<span>' },
                ],
                correct: ['a', 'c'],
              },
              {
                id: 'q3', type: 'truefalse', points: 1,
                prompt: 'Инлайн-стили (style="...") — рекомендуемый способ подключения CSS.',
                options: [
                  { id: 't', text: 'Правда' }, { id: 'f', text: 'Неправда' },
                ],
                correct: 'f',
              },
              {
                id: 'q4', type: 'fill', points: 1,
                prompt: 'Заполните пропуск: атрибут {{1}} подключает внешний файл стилей.',
                blanks: [{ answers: ['href', 'ссылка'] }],
              },
            ],
            attempts: {
              'demo-student': [
                {
                  submittedAt: iso(-4),
                  answers: { q1: 'a', q2: ['a', 'c'], q3: 'f', q4: 'href' },
                  score: 5, total: 5,
                  results: {
                    q1: { correct: true, score: 1 }, q2: { correct: true, score: 2 },
                    q3: { correct: true, score: 1 }, q4: { correct: true, score: 1 },
                  },
                },
              ],
            },
          },
        ],
      },
      {
        id: 'm-js',
        slug: 'javascript',
        title: 'JavaScript: основы',
        type: 'doc',
        createdAt: iso(-40),
        updatedAt: iso(-2),
        groups: ['public'],
        content: `## Переменные и типы

JavaScript — язык с динамической типизацией. Основные типы:

- \`number\` — и целые, и дробные
- \`string\` — строки в кавычках
- \`boolean\` — \`true\` / \`false\`
- \`undefined\` — «значения нет»
- \`object\` — массивы, объекты, \`null\` тоже object (исторически)

\`\`\`js
let count = 0          // let — можно переприсвоить
const PI = 3.14        // const — нельзя
var old = 'legacy'     // var — не используем
\`\`\`

## Функции

\`\`\`js
function greet(name) {
  return \`Привет, \${name}!\`
}

const square = (x) => x * x   // стрелочная функция
\`\`\`

## Массивы и методы

\`\`\`js
const nums = [1, 2, 3, 4]
nums.map(x => x * 2)      // [2, 4, 6, 8] — преобразовать
nums.filter(x => x > 2)   // [3, 4] — отобрать
nums.reduce((a, b) => a + b, 0)  // 10 — свёртка
\`\`\`

## DOM — управление страницей

\`\`\`js
document.querySelector('#app')       // найти элемент
el.textContent = 'Новый текст'       // поменять текст
el.classList.add('active')           // добавить класс
el.addEventListener('click', fn)     // подписаться на событие
\`\`\`

> Правило номер один: весь JS оборачивайте в функции и не пишите «лапшой» в глобальной области.
`,
        attachments: [],
        links: [{ title: 'MDN: JavaScript', url: 'https://developer.mozilla.org/ru/docs/Web/JavaScript' }],
        quizzes: [],
      },
    ],
    assignments: [
      {
        id: 'a-layout',
        slug: 'lab-layout',
        title: 'Лабораторная: вёрстка лендинга',
        type: 'general',
        audience: [],
        status: 'published',
        due: iso(5),
        maxPoints: null,
        createdAt: iso(-20),
        updatedAt: iso(-3),
        descriptionMd: `## Задание

Сверстайте одностраничный лендинг воображаемого кофе-проекта «Зерно».

### Требования

- шапка с логотипом и навигацией
- hero-блок с заголовком и кнопкой
- секция «О нас» в две колонки
- подвал с контактами

### Критерии оценки

- валидная HTML5-разметка
- адаптивность (проверим на мобильном)
- аккуратный CSS: переменные, flexbox/grid

Сдача — архивом с файлами \`index.html\`, \`style.css\` и скриншотом результата.
`,
        links: [{ title: 'Figma-макет (пример)', url: 'https://www.figma.com' }],
        groups: ['public'],
        allowResubmit: true,
        submissions: {
          'demo-student': {
            username: 'demo-student',
            status: 'returned',
            grade: 5,
            feedback: 'Отличная работа! Адаптивность на высоте, Grid использован правильно. Мелочь: добавьте `alt` картинкам.',
            answer: 'Сделал лендинг по макету. Использовал CSS Grid для сетки и CSS-переменные для цветов. Скриншот и архив во вложении.',
            html: '<p>Сделал лендинг по макету. Использовал CSS Grid для сетки и CSS-переменные для цветов. Скриншот и архив во вложении.</p>',
            submittedAt: iso(-12),
            updatedAt: iso(-6),
            attachments: ['layout-demo.zip', 'screenshot.png'],
            comments: [
              { id: 'c1', author: 'demo-teacher', text: 'Красивая работа! Проверьте контраст текста на кнопке — он на грани.', html: '<p>Красивая работа! Проверьте контраст текста на кнопке — он на грани.</p>', createdAt: iso(-8) },
              { id: 'c2', author: 'demo-student', text: 'Исправил — поднял до #1a1a1a, стало читабельнее. Спасибо!', html: '<p>Исправил — поднял до #1a1a1a, стало читабельнее. Спасибо!</p>', createdAt: iso(-7) },
            ],
          },
          'demo-student2': {
            username: 'demo-student2',
            status: 'submitted',
            grade: null,
            feedback: '',
            answer: 'Пока только index.html готов, CSS допишу сегодня вечером. Сетка через flex, надеюсь прокатит.',
            html: '<p>Пока только index.html готов, CSS допишу сегодня вечером. Сетка через flex, надеюсь прокатит.</p>',
            submittedAt: iso(-2),
            updatedAt: iso(-2),
            attachments: [],
            comments: [],
          },
        },
      },
      {
        id: 'a-css-selectors',
        slug: 'css-selectors',
        title: 'Домашнее задание: CSS-селекторы',
        type: 'general',
        audience: [],
        status: 'published',
        due: iso(-3),
        maxPoints: null,
        createdAt: iso(-15),
        updatedAt: iso(-4),
        descriptionMd: `## Задание

Дан фрагмент HTML — напишите CSS-селекторы, которые:

1. выберут все ссылки внутри \`nav\`
2. выберут кнопку с классом \`primary\` внутри \`form\`
3. выберут первый элемент списка \`li\`

\`\`\`html
<nav><a href="#">Меню</a></nav>
<form><button class="primary">OK</button></form>
<ul><li>раз</li><li>два</li></ul>
\`\`\`

Ответ — текстом, по одному селектору на строку.
`,
        links: [],
        groups: ['public'],
        allowResubmit: true,
        submissions: {
          'demo-student': {
            username: 'demo-student',
            status: 'returned',
            grade: 4,
            feedback: 'Второй селектор можно короче: `form .primary`. Остальное верно.',
            answer: 'nav a\nform button.primary\nul li:first-child',
            html: '<p>nav a<br>form button.primary<br>ul li:first-child</p>',
            submittedAt: iso(-8),
            updatedAt: iso(-5),
            attachments: [],
            comments: [],
          },
        },
      },
      {
        id: 'a-js-basics',
        slug: 'js-basics',
        title: 'ДЗ: функции и массивы',
        type: 'private',
        audience: ['demo-student2'],
        status: 'draft',
        due: null,
        maxPoints: null,
        createdAt: iso(-2),
        updatedAt: iso(-1),
        descriptionMd: `Черновик: написать три функции — сумму массива, максимум и проверку на чётность.`,
        links: [],
        groups: [],
        allowResubmit: true,
        submissions: {},
      },
    ],
    stream: [
      {
        id: 'p1', author: 'demo-teacher',
        text: 'Всем привет! Завтра **не будет** пары — перенос на четверг, 14:00. Не забудьте про лабораторную, дедлайн в пятницу.',
        html: '<p>Всем привет! Завтра <strong>не будет</strong> пары — перенос на четверг, 14:00. Не забудьте про лабораторную, дедлайн в пятницу.</p>',
        createdAt: iso(-1, 18),
        lastCommentAt: iso(-1, 19),
        groups: ['public'],
        comments: [
          { id: 'cm1', author: 'demo-student', text: 'Понял, спасибо! А консультация в четверг будет?', html: '<p>Понял, спасибо! А консультация в четверг будет?</p>', createdAt: iso(-1, 18, 30) },
          { id: 'cm2', author: 'demo-teacher', text: 'Да, после пары, в аудитории 305.', html: '<p>Да, после пары, в аудитории 305.</p>', createdAt: iso(-1, 19) },
        ],
      },
      {
        id: 'p2', author: 'demo-student',
        text: 'Всем привет! Вопрос по квизу «HTML и CSS» — в 4-м вопросе ответ `href` не засчитался, хотя он верный. Это баг?',
        html: '<p>Всем привет! Вопрос по квизу «HTML и CSS» — в 4-м вопросе ответ <code>href</code> не засчитался, хотя он верный. Это баг?</p>',
        createdAt: iso(-3, 20),
        lastCommentAt: null,
        groups: ['public'],
        comments: [
          { id: 'cm3', author: 'demo-teacher', text: 'Хороший поймал! Проверю — возможно, проблема с регистром. Пересдайте попытку, пожалуйста.', html: '<p>Хороший поймал! Проверю — возможно, проблема с регистром. Пересдайте попытку, пожалуйста.</p>', createdAt: iso(-3, 21) },
        ],
      },
      {
        id: 'p3', author: 'demo-teacher',
        text: 'Напоминаю: во вторник контрольная по теме «DOM и события». Повторите материал и задачи из тетради.',
        html: '<p>Напоминаю: во вторник контрольная по теме «DOM и события». Повторите материал и задачи из тетради.</p>',
        createdAt: iso(-6, 10),
        lastCommentAt: null,
        groups: ['public'],
        comments: [],
      },
      {
        id: 'p4', author: 'demo-student2',
        text: 'Кто-нибудь подсказать, как в CSS сделать элемент по центру и по горизонтали, и по вертикали? Flex у меня не выравнивает по вертикали :(',
        html: '<p>Кто-нибудь подсказать, как в CSS сделать элемент по центру и по горизонтали, и по вертикали? Flex у меня не выравнивает по вертикали :(</p>',
        createdAt: iso(-4, 22),
        lastCommentAt: iso(-4, 23),
        groups: ['grp-a'],
        comments: [],
      },
    ],
    attendance: [
      {
        id: 'att1', date: date(-14), title: 'Теория: HTTP и DNS',
        comment: 'Разобрали цепочку запроса, практика — traceroute.',
        marks: {
          'demo-student': { status: 'present' },
          'demo-student2': { status: 'late', note: 'опоздала на 10 минут' },
        },
        author: 'demo-teacher', createdAt: iso(-14, 15), updatedAt: iso(-14, 15),
      },
      {
        id: 'att2', date: date(-7), title: 'Практика: вёрстка',
        comment: '',
        marks: {
          'demo-student': { status: 'present' },
          'demo-student2': { status: 'absent', note: 'болезнь, справка будет' },
        },
        author: 'demo-teacher', createdAt: iso(-7, 15), updatedAt: iso(-7, 15),
      },
      {
        id: 'att3', date: date(-1), title: 'DOM и события',
        comment: 'Контрольная в следующий вторник.',
        marks: {
          'demo-student': { status: 'present' },
          'demo-student2': { status: 'excused', note: 'олимпиада' },
        },
        author: 'demo-teacher', createdAt: iso(-1, 15), updatedAt: iso(-1, 15),
      },
    ],
    schedule: {
      slots: [
        { id: 'slot-wd-1', repeat: 'weekly', weekday: 1, time: '18:00', durationMin: 90, groups: ['public'], color: 'blue', note: 'Теория + практика' },
        { id: 'slot-wd-3', repeat: 'weekly', weekday: 3, time: '18:00', durationMin: 90, groups: ['grp-a'], color: 'violet', note: 'Поток А: разбор ДЗ' },
        { id: 'slot-wd-5', repeat: 'weekly', weekday: 5, time: '17:00', durationMin: 60, groups: ['public'], color: 'green', note: 'Консультации' },
        { id: 'slot-wd-7', repeat: 'weekly', weekday: 7, time: '17:00', durationMin: 90, groups: ['grp-b'], color: 'amber', note: 'Поток Б: разбор ДЗ' },
        { id: 'slot-daily', repeat: 'daily', time: '19:00', durationMin: 45, groups: ['public'], color: 'gray', note: 'Разбор задач дня' },
        { id: 'slot-wd-once', repeat: 'once', date: date(14), time: '12:00', durationMin: 45, groups: ['public'], color: 'red', note: 'Экзамен по вёрстке' },
        { id: 'slot-once-past', repeat: 'once', date: date(-9), time: '18:00', durationMin: 90, groups: ['public'], note: 'Вводное занятие' },
        // плотный день: 10 слотов во вторник — проверка переполнения «+N»
        { id: 'slot-tue-1', repeat: 'weekly', weekday: 2, time: '09:00', durationMin: 45, groups: ['public'], color: 'blue', note: 'Утренний клуб' },
        { id: 'slot-tue-2', repeat: 'weekly', weekday: 2, time: '10:30', durationMin: 60, groups: ['grp-a'], color: 'violet' },
        { id: 'slot-tue-3', repeat: 'weekly', weekday: 2, time: '12:00', durationMin: 45, groups: ['public'], color: 'green', note: 'Разбор ДЗ' },
        { id: 'slot-tue-4', repeat: 'weekly', weekday: 2, time: '13:30', durationMin: 90, groups: ['grp-b'], color: 'amber', note: 'Поток Б' },
        { id: 'slot-tue-5', repeat: 'weekly', weekday: 2, time: '15:30', durationMin: 60, groups: ['public'], color: 'red' },
        { id: 'slot-tue-6', repeat: 'weekly', weekday: 2, time: '17:00', durationMin: 45, groups: ['grp-a'], color: 'gray', note: 'Практикум' },
        { id: 'slot-tue-7', repeat: 'weekly', weekday: 2, time: '18:00', durationMin: 60, groups: ['public'], color: 'violet', note: 'Лекция' },
        { id: 'slot-tue-8', repeat: 'weekly', weekday: 2, time: '19:30', durationMin: 45, groups: ['public'], color: 'blue' },
        { id: 'slot-tue-9', repeat: 'weekly', weekday: 2, time: '21:00', durationMin: 60, groups: ['grp-b'], color: 'green', note: 'Вечерняя группа' },
        { id: 'slot-tue-10', repeat: 'weekly', weekday: 2, time: '22:30', durationMin: 30, groups: ['public'], color: 'amber', note: 'Кинопросмотр' },
      ],
    },
  } as never
}

function seedAlgebra() {
  return {
    slug: 'algebra',
    title: 'Алгебра и геометрия',
    description: 'Курс для 9 «Б»: тригонометрические функции и уравнения, векторы, начала стереометрии. Конспекты с формулами и разбором задач, домашние задания, лента для вопросов, журнал посещаемости и оценивание по 100-балльной шкале. Курс ведёт demo-colleague — войдите под ним, чтобы увидеть свой журнал и список учеников.',
    teacher: 'demo-colleague',
    gradingScale: { type: 'points', max: 100 } as const,
    createdAt: iso(-45),
    students: ['demo-student2'],
    groups: [],
    materials: [
      {
        id: 'm-trig',
        slug: 'trigonometry',
        title: 'Тригонометрические функции',
        type: 'doc',
        createdAt: iso(-40),
        updatedAt: iso(-5),
        groups: ['public'],
        content: `## Единичная окружность

Определения синуса, косинуса и тангенса через единичную окружность.

### Основные тождества

- \`sin²x + cos²x = 1\`
- \`tg x = sin x / cos x\`

### Формулы приведения

Запомнить таблицу знаков по четвертям — половина успеха на контрольной.
`,
        attachments: [],
        links: [],
        quizzes: [],
      },
    ],
    assignments: [
      {
        id: 'a-trig-task',
        slug: 'trig-task',
        title: 'ДЗ: тригонометрические уравнения',
        type: 'general',
        audience: [],
        status: 'published',
        due: iso(9),
        maxPoints: 20,
        createdAt: iso(-12),
        updatedAt: iso(-8),
        descriptionMd: `Решите уравнения из варианта №3, №7 и №12. Оформление — в тетради, фото решения загрузите в ответ.`,
        links: [],
        groups: ['public'],
        allowResubmit: true,
        submissions: {
          'demo-student2': {
            username: 'demo-student2',
            status: 'submitted',
            grade: null,
            feedback: '',
            answer: 'Фото тетради с решениями уравнений №3, №7, №12 — во вложении.',
            html: '<p>Фото тетради с решениями уравнений №3, №7, №12 — во вложении.</p>',
            submittedAt: iso(-2, 20),
            updatedAt: iso(-2, 20),
            attachments: [],
            comments: [],
          },
        },
      },
    ],
    stream: [
      {
        id: 'p1', author: 'demo-colleague',
        text: 'Объявление: в четверг контрольная по в/sec — повторите формулы приведения.',
        html: '<p>Объявление: в четверг контрольная по в/sec — повторите формулы приведения.</p>',
        createdAt: iso(-5, 9),
        lastCommentAt: null,
        groups: ['public'],
        comments: [],
      },
    ],
    attendance: [
      {
        id: 'att1', date: date(-10), title: 'Векторы',
        comment: '',
        marks: { 'demo-student2': { status: 'present', note: '' } },
        author: 'demo-colleague', createdAt: iso(-10, 14), updatedAt: iso(-10, 14),
      },
      {
        id: 'att2', date: date(-3), title: 'Тригонометрические уравнения',
        comment: '',
        marks: { 'demo-student2': { status: 'late', note: 'Опоздала на 10 минут' } },
        author: 'demo-colleague', createdAt: iso(-3, 14), updatedAt: iso(-3, 14),
      },
    ],
    schedule: {
      slots: [
        { id: 'slot-al-2', repeat: 'weekly', weekday: 2, time: '16:00', durationMin: 60, groups: ['public'], color: 'amber' },
        { id: 'slot-al-4', repeat: 'weekly', weekday: 4, time: '16:00', durationMin: 60, groups: ['public'], color: 'gray', note: 'Повторение' },
        { id: 'slot-al-once', repeat: 'once', date: date(5), time: '10:00', durationMin: 120, groups: ['public'], color: 'red', note: 'Пробное ОГЭ' },
        { id: 'slot-al-past', repeat: 'once', date: date(-7), time: '16:00', durationMin: 60, groups: ['public'], color: 'blue', note: 'Вводная лекция' },
      ],
    },
  } as never
}
