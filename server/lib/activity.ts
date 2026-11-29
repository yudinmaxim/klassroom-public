import { readdir } from 'node:fs/promises'
import type { UserActivity } from '#shared/types'
import { readYaml, resolveDataPath, writeYaml } from './atomic'

/**
 * Хранилище пассивной активности пользователей (activity/users/<u>.yml).
 * Один файл на аккаунт: lastSeenAt + множество дат активности.
 * Runtime-данные — вне content/, в git не попадают.
 */

export interface ActivityStore {
  /** Отметить активность пользователя (создаёт файл при первом визите). */
  record(username: string): Promise<void>
  /** Активность одного пользователя или null. */
  get(username: string): Promise<UserActivity | null>
  /** Активность всех пользователей: username → данные. */
  list(): Promise<Record<string, UserActivity>>
}

interface ActivityFile {
  lastSeenAt?: string
  /** 'YYYY-MM-DD' → true */
  days?: Record<string, boolean>
}

/** Максимум хранимых дат активности на пользователя (~3 года). */
const MAX_DAYS = 400

function dayKey(d = new Date()): string {
  return d.toISOString().slice(0, 10)
}

export function createActivityStore(baseDir: string): ActivityStore {
  const usersDir = () => resolveDataPath(baseDir, 'users')
  const filePath = (username: string) => resolveDataPath(usersDir(), `${username}.yml`)

  function toPublic(f: ActivityFile): UserActivity {
    return {
      lastSeenAt: f.lastSeenAt ?? '',
      days: Object.keys(f.days ?? {}).sort(),
    }
  }

  return {
    async record(username) {
      const now = new Date()
      const key = dayKey(now)
      const prev = (await readYaml<ActivityFile>(filePath(username))) ?? {}
      const days = { ...(prev.days ?? {}), [key]: true }
      // подрезаем старые даты, чтобы файл не рос бесконечно
      const sorted = Object.keys(days).sort()
      const kept = Object.fromEntries(sorted.slice(-MAX_DAYS).map(d => [d, true]))
      await writeYaml(filePath(username), {
        lastSeenAt: now.toISOString(),
        days: kept,
      })
    },

    async get(username) {
      const f = await readYaml<ActivityFile>(filePath(username))
      return f ? toPublic(f) : null
    },

    async list() {
      let files: string[]
      try {
        files = (await readdir(usersDir())).filter(f => f.endsWith('.yml'))
      } catch {
        return {}
      }
      const out: Record<string, UserActivity> = {}
      for (const f of files) {
        const data = await readYaml<ActivityFile>(resolveDataPath(usersDir(), f))
        if (data) out[f.replace(/\.yml$/, '')] = toPublic(data)
      }
      return out
    },
  }
}
