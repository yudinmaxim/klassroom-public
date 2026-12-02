/**
 * Демо-режим: минимальная копия уровней прав сервера
 * (server/lib/permissions.ts + server/utils/can.ts).
 * Держать в синхронизации с ними — код тот же, только без IO.
 */
import type { RoleDef, UserPublic } from '#shared/types'
import { PERMISSION_CODES } from '#shared/permissions-catalog'

/** Пермишены, которым нужен ресурсный контекст (курс). */
const RESOURCE_SCOPED = new Set([
  'courses.view', 'courses.manage', 'courses.roster.view', 'courses.roster.manage', 'courses.archive',
  'courses.attendance.view', 'courses.attendance.manage',
  'materials.create', 'materials.edit', 'materials.view',
  'assignments.create', 'assignments.view',
  'submissions.create', 'submissions.view.all', 'submissions.view.own', 'submissions.grade', 'submissions.resubmit',
  'schedule.manage', 'schedule.view', 'calendar.view',
])

const BUILTIN: Record<string, { permissions: string[], scope: RoleDef['scope'] }> = {
  admin: { permissions: [...PERMISSION_CODES], scope: 'none' },
  teacher: {
    scope: 'owner',
    permissions: [
      'users.create.student', 'users.qr.generate',
      'courses.create', 'courses.view', 'courses.manage',
      'courses.roster.view', 'courses.roster.manage',
      'courses.attendance.view', 'courses.attendance.manage',
      'materials.create', 'materials.edit', 'materials.view',
      'assignments.create', 'assignments.view',
      'submissions.view.all', 'submissions.view.own', 'submissions.grade',
      'schedule.manage', 'schedule.view', 'calendar.view',
    ],
  },
  student: {
    scope: 'member',
    permissions: [
      'courses.view', 'courses.roster.view',
      'materials.view', 'assignments.view',
      'submissions.create', 'submissions.view.own', 'submissions.resubmit',
      'schedule.view', 'calendar.view',
    ],
  },
}

export function roleDefOf(role: string): RoleDef {
  const base = BUILTIN[role]
  return {
    name: role,
    title: role,
    scope: base?.scope ?? 'none',
    permissions: base ? [...base.permissions] : [],
    builtin: true,
  }
}

/** Платформенный пермишен (без контекста курса). */
export function canPlatform(actor: UserPublic, code: string): boolean {
  if (actor.role === 'admin') return true
  return roleDefOf(actor.role).permissions.includes(code)
}

/** Курсовый пермишен с областью роли (owner/member). */
export function canOnCourse(
  actor: UserPublic,
  code: string,
  course: { teacher: string, students: string[] },
): boolean {
  if (actor.role === 'admin') return true
  const def = roleDefOf(actor.role)
  if (!def.permissions.includes(code)) return false
  if (!RESOURCE_SCOPED.has(code)) return true
  if (def.scope === 'owner') return course.teacher === actor.username
  if (def.scope === 'member') return course.students.includes(actor.username)
  return false
}

/** «Видит ли пользователь курс вообще» (список курсов). */
export function canSeeCourse(actor: UserPublic, course: { teacher: string, students: string[] }): boolean {
  return canOnCourse(actor, 'courses.view', course)
}

/** Роли для страницы /admin/roles. */
export function listRoleDefs(): RoleDef[] {
  return Object.keys(BUILTIN).map(name => ({
    ...roleDefOf(name),
    title: { admin: 'Администратор платформы', teacher: 'Учитель', student: 'Ученик' }[name] ?? name,
  }))
}
