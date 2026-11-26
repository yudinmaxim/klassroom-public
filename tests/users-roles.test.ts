import { test, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createFilesUserStore } from '../server/adapters/files-user-store'
import { createFilesRoleStore } from '../server/adapters/files-role-store'
import { canByRole, builtinDefaultsFor, filterKnownPermissions, isResourceScoped } from '../server/lib/permissions'
import { PERMISSION_CODES } from '../shared/permissions-catalog'
import type { UserStore } from '../server/ports/user-store'
import type { RoleStore } from '../server/ports/role-store'

/**
 * Тесты auth-слоя: файловое хранилище пользователей (argon2, dummy-hash,
 * сброс пароля, регистр), файловое хранилище ролей и матрица пермишенов.
 */

let dir = ''
let users: UserStore
let roles: RoleStore

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'klassroom-users-'))
  users = createFilesUserStore(join(dir, 'users'))
  roles = createFilesRoleStore(join(dir, 'roles'))
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

// ---------- UserStore ----------

test('users: create/authenticate — базовый цикл', async () => {
  const { user, generatedPassword } = await users.createUser({
    username: 'Student1', pseudonym: 'Ученик', role: 'student',
  })
  assert.equal(user.username, 'student1', 'username нормализуется в lowercase')
  assert.ok(generatedPassword, 'без пароля генерируется readable-пароль')

  const auth = await users.authenticate('student1', generatedPassword!)
  assert.equal(auth?.username, 'student1')
  // регистр не важен при логине
  const auth2 = await users.authenticate('STUDENT1', generatedPassword!)
  assert.equal(auth2?.username, 'student1')

  assert.equal(await users.authenticate('student1', 'wrong-pass'), null)
  assert.equal(await users.authenticate('ghost', 'whatever-pass'), null, 'несуществующий — null, не throw')
})

test('users: дубликат логина → 409, список и getUser', async () => {
  await users.createUser({ username: 'teacher', pseudonym: 'T', role: 'teacher', password: 'password-1' })
  await assert.rejects(users.createUser({ username: 'TEACHER', pseudonym: 'T2', role: 'teacher' }), /занят/)

  const list = await users.listUsers()
  assert.equal(list.length, 1)
  assert.equal(list[0]!.role, 'teacher')
  // UserPublic не должен содержать хэш пароля
  assert.ok(!('passwordHash' in list[0]!))

  assert.equal((await users.getUser('Teacher'))?.username, 'teacher')
  assert.equal(await users.getUser('nobody'), null)
  assert.equal(await users.countUsers(), 1)
})

test('users: resetPassword — свой и сгенерированный, старые сессии-логин мёртв', async () => {
  await users.createUser({ username: 's1', pseudonym: 'S', role: 'student', password: 'old-pass-1' })

  const r1 = await users.resetPassword('s1', 'new-pass-1')
  assert.equal(r1.generatedPassword, undefined)
  assert.equal(await users.authenticate('s1', 'old-pass-1'), null)
  assert.ok(await users.authenticate('s1', 'new-pass-1'))

  const r2 = await users.resetPassword('s1')
  assert.ok(r2.generatedPassword, 'без пароля генерируется новый')
  assert.equal(await users.authenticate('s1', 'new-pass-1'), null)
  assert.ok(await users.authenticate('s1', r2.generatedPassword!))

  await assert.rejects(users.resetPassword('ghost'))
})

test('users: changeRole/updateUser + хэш не читается как plaintext', async () => {
  await users.createUser({ username: 'u1', pseudonym: 'Old', role: 'student', password: 'password-1' })
  const upd = await users.updateUser('u1', { pseudonym: 'New Name' })
  assert.equal(upd.pseudonym, 'New Name')

  const changed = await users.changeRole('u1', 'teacher')
  assert.equal(changed.role, 'teacher')
  assert.ok(await users.authenticate('u1', 'password-1'))

  // файл на диске содержит argon2-хэш, не plaintext
  const raw = await readFile(join(dir, 'users', 'u1.yml'), 'utf8')
  assert.ok(raw.includes('$argon2'), 'хранится argon2-хэш')
  assert.ok(!raw.includes('password-1'), 'plaintext пароля нет в файле')
})

// ---------- RoleStore ----------

test('roles: builtin по умолчанию + файл-переопределение + CRUD', async () => {
  // без файлов — системные роли
  const initial = await roles.listRoles()
  const names = initial.map(r => r.name)
  assert.ok(names.includes('admin') && names.includes('teacher') && names.includes('student'))

  // кастомная роль
  await roles.saveRole({ name: 'helper', title: 'Помощник', scope: 'member', permissions: ['materials.view'] })
  const helper = await roles.getRole('helper')
  assert.equal(helper?.title, 'Помощник')
  assert.equal(helper?.scope, 'member')
  assert.equal(helper?.builtin, false)

  // переопределение builtin-роли
  await roles.saveRole({ name: 'student', title: 'Ученик+', scope: 'member', permissions: ['courses.view'] })
  const overridden = await roles.getRole('student')
  assert.equal(overridden?.title, 'Ученик+', 'файл переопределяет builtin')
  assert.equal(overridden?.permissions.length, 1)

  // удаление файла → возврат к builtin
  await roles.deleteRole('student')
  const restored = await roles.getRole('student')
  assert.equal(restored?.title, 'Ученик')
})

// ---------- Матрица пермишенов ----------

test('permissions: admin — всё, teacher/student — по каталогу, deny-by-default', () => {
  const admin = builtinDefaultsFor('admin')!
  const teacher = builtinDefaultsFor('teacher')!
  const student = builtinDefaultsFor('student')!

  // admin проходит любой пермишен каталога
  for (const code of PERMISSION_CODES) {
    assert.ok(canByRole(admin, code), `admin должен иметь ${code}`)
  }

  // teacher: может управлять своими курсами, но НЕ админкой
  assert.ok(canByRole(teacher, 'materials.edit'))
  assert.ok(canByRole(teacher, 'submissions.grade'))
  assert.ok(!canByRole(teacher, 'users.manage'))
  assert.ok(!canByRole(teacher, 'roles.manage'))
  assert.ok(!canByRole(teacher, 'users.create.admin' as never))

  // student: только просмотр и свои сдачи
  assert.ok(canByRole(student, 'materials.view'))
  assert.ok(canByRole(student, 'submissions.create'))
  assert.ok(!canByRole(student, 'materials.edit'))
  assert.ok(!canByRole(student, 'submissions.grade'))
  assert.ok(!canByRole(student, 'courses.manage'))

  // неизвестная роль — ничего
  const nobody = { name: 'nobody', title: '', scope: 'none' as const, permissions: [], builtin: false }
  assert.ok(!canByRole(nobody, 'materials.view'))
})

test('permissions: ресурсный контекст и scope=none', () => {
  // scope none + resource-контекст → запрет даже при наличии пермишена
  const odd = { name: 'odd', title: '', scope: 'none' as const, permissions: ['materials.view'], builtin: false }
  assert.ok(canByRole(odd, 'materials.view')) // без контекста — способность есть
  assert.ok(!canByRole(odd, 'materials.view', true), 'в контексте курса scope=none отсекается')

  assert.ok(isResourceScoped('materials.view'))
  assert.ok(!isResourceScoped('users.manage'))

  // фильтр известных пермишенов
  assert.deepEqual(filterKnownPermissions(['materials.view', 'hack.everything', 42, null]), ['materials.view'])
  assert.deepEqual(filterKnownPermissions('nope'), [])
})
