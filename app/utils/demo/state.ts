/**
 * Демо-состояние: живёт в localStorage, сидится из seed.ts.
 * Мутации обработчиков пишутся сюда и переживают F5.
 */
import type { DemoState } from './types'
import { seedState } from './seed'

// версия в ключе: при изменении seed старое состояние в localStorage
// отбрасывается и пересоздаётся (bump при каждом breaking-change сида)
const STORAGE_KEY = 'klassroom-demo-v2'

let state: DemoState | null = null

export function demoState(): DemoState {
  if (state) return state
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      state = JSON.parse(raw) as DemoState
      return state
    }
  } catch { /* повреждённый seed — пересоздаём */ }
  state = seedState()
  persist()
  return state
}

export function persist(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch { /* quota — демо не критично */ }
}

/** Сброс демо к исходным данным (для отладки). */
export function resetDemo(): void {
  state = seedState()
  persist()
}

const DAY_MS = 86_400_000

/** Пассивная активность: имитация middleware activity.ts. */
export function recordActivity(username: string): void {
  const s = demoState()
  const now = new Date()
  const today = now.toISOString().slice(0, 10)
  const rec = (s.activity[username] ??= { lastSeenAt: '', days: [] })
  rec.lastSeenAt = now.toISOString()
  if (!rec.days.includes(today)) {
    rec.days.push(today)
    if (rec.days.length > 60) rec.days.splice(0, rec.days.length - 60)
  }
  // не пишем в localStorage на каждый запрос — только в память
  void DAY_MS
}
