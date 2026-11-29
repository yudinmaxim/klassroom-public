import type { ActivityStore } from '../lib/activity'
import { createActivityStore } from '../lib/activity'
import { resolve } from 'node:path'

/** Точка доступа к хранилищу активности (автоимпорт Nitro). */
export type { ActivityStore }

let instance: ActivityStore | null = null

export function useActivity(): ActivityStore {
  if (!instance) {
    instance = createActivityStore(resolve(useRuntimeConfig().activityDir))
  }
  return instance
}
