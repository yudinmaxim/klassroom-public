---
version: alpha
name: Klassroom
description: Визуальная система самохостной площадки для проведения занятий.
colors:
  primary: "#1F5F8B"
  accent-bright: "#2B7AAD"
  background: "#E9EDF3"
  background-soft: "#F2F5F9"
  surface: "#FFFFFF"
  sidebar: "#F7F9FC"
  auth-bg: "#FEFBF4"
  text: "#232A35"
  text-muted: "#64748B"
  border: "#E3E7F0"
  on-primary: "#FFFFFF"
  warning: "#F0D070"
  warning-text: "#7A5B00"
  danger: "#CE3F3F"
  success: "#2E9E5B"
typography:
  2xs:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: 0.625rem
  xs:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: 0.75rem
  sm:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: 0.8125rem
  md:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: 0.875rem
  lg:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: 0.9375rem
    lineHeight: 1.5
  xl:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: 1rem
  2xl:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: 1.125rem
  3xl:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: 1.375rem
  4xl:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: 1.5rem
rounded:
  control: 8px
  field: 10px
  card: 12px
  pill: 999px
spacing:
  px: 1px
  "0-5": 0.125rem
  "1": 0.25rem
  "1-5": 0.375rem
  "2": 0.5rem
  "2-5": 0.625rem
  "3": 0.75rem
  "3-5": 0.875rem
  "4": 1rem
  "5": 1.25rem
  "6": 1.5rem
  "7": 1.75rem
  "8": 2rem
  "9": 2.25rem
  "10": 2.5rem
  "12": 3rem
  "14": 3.5rem
  "16": 4rem
  "18": 4.5rem
  "20": 5rem
  "24": 6rem
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.control}"
    padding: "0.5rem 1rem"
  button-primary-hover:
    backgroundColor: "{colors.accent-bright}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.control}"
  button-secondary:
    backgroundColor: "{colors.background-soft}"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    padding: "0.5rem 1rem"
  button-danger:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.control}"
    padding: "0.5rem 1rem"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.card}"
    padding: 1.25rem
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.field}"
    height: 2.5rem
  alert-error:
    textColor: "{colors.danger}"
  alert-success:
    textColor: "{colors.success}"
  secret:
    backgroundColor: "color-mix(in srgb, {colors.warning} 22%, {colors.surface})"
    textColor: "{colors.warning-text}"
    rounded: "{rounded.control}"
  chip:
    backgroundColor: "{colors.background-soft}"
    textColor: "{colors.primary}"
  avatar:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "50%"
  sidebar:
    backgroundColor: "{colors.sidebar}"
  auth-screen:
    backgroundColor: "{colors.auth-bg}"
  metadata:
    textColor: "{colors.text-muted}"
---

## Overview

Klassroom — рабочее пространство для учителей и учеников. Интерфейс должен помогать быстро ориентироваться в курсах, материалах и учебных действиях. Визуальный тон спокойный и собранный: светлая нейтральная основа, сдержанный синий для навигации и главных действий, понятная иерархия и минимум декоративного шума.

## Colors

Основной фон серо-голубой, поверхности карточек белые, боковая навигация слегка отделена от рабочей области. Тёмно-синий — основной интерактивный акцент и активное состояние навигации. Для обратной связи используйте зелёный для успеха, красный для ошибок и разрушительных действий, жёлтый — для предупреждений и одноразовых секретов. Цвет не должен быть единственным способом передать состояние.

Auth-экраны (вход, QR-вход, первый запуск) — исключение: у них собственный тёплый кремовый фон `auth-bg`, повторяющий фон логотипа; карточки на нём тоже кремовые.

## Typography

Используйте системный sans-serif стек, чтобы интерфейс оставался быстрым и нативным на разных устройствах. Размеры шрифта берите только из шкалы `typography` (`2xs`–`4xl`): базовый текст — `lg` (0.9375rem), заголовки разделов — `2xl`, заголовки страниц — `3xl`, метаданные и подписи — `sm`/`xs` и приглушённый цвет. Не вводите промежуточные или половинчатые размеры и декоративные шрифты без отдельного основания.

## Layout

Основной экран приложения строится как левый сайдбар и гибкая рабочая колонка с липкой верхней панелью и хлебными крошками. Контент страниц ограничен по ширине, если задача не требует широкого представления данных. Внутри курса разделы оформляются вкладками и вложенными страницами. На узких экранах сайдбар становится горизонтальной верхней навигацией, а контент получает уменьшенные боковые отступы.

Используйте только шаги шкалы `spacing` (rem-значения, 1 единица = 0.25rem): для элементов — `1`–`4`, для крупных областей — `5`–`8` и крупнее. Произвольные пиксельные значения отступов не вводите. Списки и таблицы должны оставаться компактными, но иметь ясные границы строк, активные состояния и достаточную область нажатия.

## Elevation & Depth

Основное разделение достигается фоном, тонкими границами и небольшими тенями. Карточки слегка приподняты над фоном; выпадающие меню и модальные поверхности имеют более заметную тень. Не добавляйте тяжёлые тени к обычным карточкам.

## Shapes

Карточки имеют скругление `card`, поля форм — `field`, кнопки и небольшие интерактивные элементы — `control`; чипы и бейджи — `pill`, аватары и точки-индикаторы — круги. Других радиусов не вводите.

## Motion & Micro-interaction

Короткие переходы помогают показать появление модального окна, боковой панели и изменение интерактивного состояния. Длительности держите в диапазоне 150–200ms: ~150ms для состояний полей и подсказок, ~180ms для модальных окон, ~200ms для боковых панелей; easing — `ease`/`ease-out`. Движение должно быть ненавязчивым и не задерживать работу. Уважайте `prefers-reduced-motion` и отключайте декоративную анимацию при соответствующей системной настройке.

## Voice & Content Strategy

Пишите интерфейсные сообщения простым и конкретным языком. Используйте короткие подписи действий, называйте результат действия и объясняйте ошибки так, чтобы пользователь понимал, что можно сделать дальше. Термины курса и роли должны оставаться последовательными.

## Components

- Для модальных окон используйте `BaseModal`, для подтверждений — `ConfirmModal`, для правых выдвижных панелей — `SidePanel`.
- Иконочные действия оформляйте через `IconBtn` с понятной подписью и доступным именем.
- Одноразовые секреты показывайте через `SecretReveal`.
- Секции страниц используют заголовок и слот действий; повторно применяйте существующие компоненты проекта вместо создания параллельных вариантов.
- Кнопка без класса — нейтральное secondary-действие; `.primary` выделяет главное действие страницы, `.danger-btn` — разрушительное и должно быть явно обозначено.
- Обратную связь оформляйте через `.error` (ошибка), `.secret` (одноразовый секрет) и токен успеха (`text-ok` / `bg-ok/10`); чипы групп и бейджи — скруглённые «пилюли», аватар — круг с инициалами.
- Поля форм должны иметь видимую подпись, ясный фокус и состояние ошибки. Не полагайтесь только на placeholder.
- Всплывающие модальные и боковые поверхности должны иметь семантику диалога и доступное имя.

## Токены в коде

Единственный источник истины — YAML frontmatter этого файла (`colors`, `typography`, `rounded`, `spacing`). Из него генерируется `app/assets/css/tokens.css`:

- `build/design-tokens.ts` — Vite-плагин (подключён в `nuxt.config.ts`); пересобирает токены в dev (`HMR` при правке `DESIGN.md`) и при сборке, а `postinstall` создаёт файл заранее;
- сгенерированный `tokens.css` в git не хранится и руками не правится;
- при добавлении цвета, кегля, радиуса или шага отступа меняйте frontmatter, а не CSS.

`tokens.css` содержит два блока:

1. `:root` — legacy CSS-переменные, на которые опираются правила в `app/assets/css/components.css`:
   - `colors.*` → `--bg`, `--bg-soft`, `--card`, `--sidebar-bg`, `--auth-bg`, `--ink`, `--muted`, `--line`, `--accent`, `--accent-bright`, `--accent-ink`, `--accent-soft`, `--warn`, `--warn-ink`, `--danger`, `--ok`;
   - `spacing.*` → `--space-px`, `--space-0-5` … `--space-24` (имя шага = суффикс токена);
   - `typography.*` → `--text-2xs` … `--text-4xl` (+ `--leading-*`);
   - `rounded.*` → `--radius-control`, `--radius-field`, `--radius-card`, `--radius-pill`.
2. `@theme inline` — те же токены в namespace Tailwind v4, чтобы работали утилиты:
   - `--color-*` → `bg-card`, `text-muted`, `border-line`, `bg-accent-soft`;
   - `--spacing-*` → `p-4`, `mt-3-5`, `gap-2-5`;
   - `--text-*` → `text-sm`, `text-2xl`;
   - `--radius-*` → `rounded-control`, `rounded-card`, `rounded-pill`.

В шаблонах предпочитайте утилиты Tailwind с этими токенами, в `components.css` — переменные. Литеральные px/hex для цветов, отступов, кеглей и радиусов не вводите; исключение — структурная геометрия (ширины модалок, высота топбара), которая не выражается шкалой.

## Do's and Don'ts

- Делайте основное действие на странице визуально ясным.
- Поддерживайте достаточный контраст текста и интерактивных состояний.
- Используйте общие компоненты UI-кита для типовых элементов.
- Сохраняйте рабочую область спокойной и плотной по информации, особенно в таблицах и списках.
- Не вводите новые акцентные цвета, радиусы или стили кнопок без необходимости.
- Не используйте цвет как единственный сигнал ошибки, успеха или выбора.
- Не добавляйте анимацию, которая мешает чтению или повторным действиям.
