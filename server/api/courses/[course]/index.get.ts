import { courseSlugSchema, parseParam, requireUser } from '../../../lib/validation'
import { httpError } from '../../../lib/errors'
import { canOnCourse } from '../../../utils/can'

/**
 * Детали курса: только course + права. Состав (roster) — отдельным
 * запросом GET …/roster, списки тем/заданий — на своих вкладках.
 */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))

  const course = await useContentStore().getCourse(actor, slug)
  if (!course) httpError(404, 'Курс не найден')

  const canViewRoster = await canOnCourse(actor, 'courses.roster.view', course)
  const canManage = await canOnCourse(actor, 'courses.manage', course)
  const canMaterials = await canOnCourse(actor, 'materials.edit', course)
  const canAssignments = await canOnCourse(actor, 'assignments.create', course)
  const canViewAttendance = await canOnCourse(actor, 'courses.attendance.view', course)
  const canManageAttendance = await canOnCourse(actor, 'courses.attendance.manage', course)
  const canViewSchedule = await canOnCourse(actor, 'schedule.view', course)
  const canManageSchedule = await canOnCourse(actor, 'schedule.manage', course)

  return {
    course,
    canManage,
    canMaterials,
    canAssignments,
    canViewRoster,
    canViewAttendance,
    canManageAttendance,
    canViewSchedule,
    canManageSchedule,
  }
})
