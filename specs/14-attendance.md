# 14 — Посещаемость

Два независимых механизма.

## 1. Пассивная активность платформы

Middleware `server/middleware/activity.ts` на любой авторизованный запрос к
`/api/*` обновляет `activity/users/<username>.yml`:

```yaml
lastSeenAt: 2026-11-29T12:34:56.789Z
days:
  2026-11-28: true
  2026-11-29: true
```

- Троттлинг в памяти: не чаще раза в минуту на пользователя.
- Запись также при логине (`auth/login`, `auth/qr`, `setup`) — факт входа.
- Хранится до 400 дат на пользователя.
- Чтение: `GET /api/users/activity` — пермишен `users.activity.view`
  (платформенный, по умолчанию только admin). UI — колонка «Активность»
  на странице «Пользователи».

## 2. Журнал посещаемости курса

Ручной журнал учителя: `content/courses/<slug>/attendance/<id>.yml`
(id — иммутабельный, сгенерированный). Попадает в git-журнал курса.

```yaml
id: AbC123xYz
date: '2026-11-29'        # обязательна, ГГГГ-ММ-ДД
title: 'пара 2'           # опционально
comment: 'тема: дроби'    # опционально
marks:
  ivanov:
    status: present       # present | late | absent | excused
    note: 'опоздал на 15 мин'  # опционально
author: teacher1
createdAt: ...
updatedAt: ...
```

- Статусы: `present` (был), `late` (опоздал), `absent` (не был),
  `excused` (уважительная причина). Отсутствие ключа в `marks` = не отмечен.
- `marks` — полная замена карты при PATCH; ключи ⊆ roster курса.
- Гибкость: обязательны только `id`+`date`; любые дополнительные поля
  можно добавлять в `AttendanceEntry` без миграций (yml толерантен).

Пермишены: `courses.attendance.view` (resource-scoped: owner→учитель курса,
member→ученик курса при наличии права) и `courses.attendance.manage`
(только владелец/admin). У teacher — оба по умолчанию, у student — нет.

API:

- `GET    /api/courses/<slug>/attendance` → `{ entries, roster }`
- `POST   /api/courses/<slug>/attendance` → создать `{ date, title?, comment? }`
- `PATCH  /api/courses/<slug>/attendance/<id>` → `{ date?, title?, comment?, marks? }`
- `DELETE /api/courses/<slug>/attendance/<id>`

UI: вкладка «Посещаемость» в курсе (видна при `courses.attendance.view`),
матрица «ученик × запись», отметки — select + заметка.
