import dayjs from 'dayjs'
import 'dayjs/locale/ru'

/**
 * Форматирование дат через dayjs.
 *
 * Локаль ставится один раз на модуль: приложение целиком русскоязычное,
 * поэтому глобальный `dayjs.locale('ru')` безопасен и на SSR, и на клиенте.
 * Важно для гидратации: форматируем только date-only значения ('YYYY-MM-DD')
 * или календарные части — они не зависят от таймзоны сервера и браузера.
 * Для времени (ISO с Z) сервер и клиент могут быть в разных TZ и разойтись.
 */
dayjs.locale('ru')

/**
 * 'YYYY-MM-DD' / ISO → «1 декабря 2026» (или свой формат dayjs);
 * пусто или мусор → «—».
 */
export function formatDate(value: string | null | undefined, fmt = 'D MMMM YYYY'): string {
  if (!value) return '—'
  const d = dayjs(value)
  return d.isValid() ? d.format(fmt) : '—'
}
