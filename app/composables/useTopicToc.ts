import type { TocItem } from '#shared/types'

/**
 * Оглавление (заголовки h2/h3) открытой темы. Шарится между страницей
 * темы и боковой панелью TopicsToc — сохраняет id темы, чтобы панель
 * показывала подзаголовки только под актуальным пунктом.
 */
export function useTopicToc() {
  return useState<{ id: string, toc: TocItem[] }>('topic-toc', () => ({ id: '', toc: [] }))
}
