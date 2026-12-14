import { test, expect } from 'playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { demoLogin } from './helpers'

/**
 * Адаптивный аудит демо-UI: ключевые экраны × ширины viewport.
 * На каждой паре проверяем горизонтальный скролл страницы и наезд
 * фиксированного TOC на контент; fullPage-скриншоты складываются в
 * test-results/responsive/, JSON-отчёт — test-results/responsive/report/.
 *
 * Запуск: npm run demo && npx playwright test --config=playwright.demo.config.ts
 */

const WIDTHS = [1440, 1280, 1024, 768, 390]
const SHOT_DIR = 'test-results/responsive'
const REPORT_DIR = 'test-results/responsive/report'
mkdirSync(REPORT_DIR, { recursive: true })

interface PageDef {
  name: string
  path: string
  /** Доп. шаг после загрузки path (клик по первому элементу и т.п.). */
  act?: (page: import('playwright/test').Page) => Promise<void>
}

const firstRow = async (page: import('playwright/test').Page) => {
  await page.locator('.data-table tbody tr.is-clickable, .data-table tbody tr').first().click()
  await page.waitForLoadState('networkidle')
}

const PAGES: PageDef[] = [
  { name: 'courses', path: '/' },
  { name: 'course-info', path: '/courses/web-dev' },
  { name: 'topics', path: '/courses/web-dev/topics' },
  { name: 'topic', path: '/courses/web-dev/topics', act: firstRow },
  { name: 'assignments', path: '/courses/web-dev/assignments' },
  { name: 'assignment', path: '/courses/web-dev/assignments', act: firstRow },
  { name: 'schedule', path: '/courses/web-dev/schedule' },
  {
    name: 'schedule-week',
    path: '/courses/web-dev/schedule',
    act: async (page) => {
      await page.getByRole('button', { name: 'Неделя' }).click()
      await page.waitForLoadState('networkidle')
    },
  },
  {
    name: 'schedule-slot-modal',
    path: '/courses/web-dev/schedule',
    act: async (page) => {
      await page.locator('.sch-slot').first().click()
      await page.waitForSelector('.modal')
    },
  },
  {
    name: 'schedule-day-modal',
    path: '/courses/web-dev/schedule',
    act: async (page) => {
      await page.locator('.sch-more').first().click()
      await page.waitForSelector('.modal')
    },
  },
  { name: 'attendance', path: '/courses/web-dev/attendance' },
  { name: 'stream', path: '/courses/web-dev/stream' },
  { name: 'groups', path: '/courses/web-dev/groups' },
  { name: 'group', path: '/courses/web-dev/groups', act: firstRow },
  { name: 'students', path: '/courses/web-dev/students' },
  { name: 'grades', path: '/grades' },
]

async function audit(page: import('playwright/test').Page, def: PageDef, width: number): Promise<string[]> {
  const issues: string[] = []
  await page.setViewportSize({ width, height: 900 })
  await page.goto(def.path)
  await page.waitForLoadState('networkidle')
  if (def.act) await def.act(page)

  const found = await page.evaluate(() => {
    const de = document.scrollingElement ?? document.documentElement
    const hOverflow = de.scrollWidth - de.clientWidth

    // TOC-панель в десктопном режиме (>1100px): её правый край не должен
    // заходить на контентную колонку (.course-content)
    const panel = [...document.querySelectorAll<HTMLElement>('.toc-panel')].find((el) => {
      const r = el.getBoundingClientRect()
      const cs = getComputedStyle(el)
      return r.width > 0 && cs.display !== 'none' && cs.position !== 'static'
    })
    let tocHit = ''
    if (panel) {
      const pr = panel.getBoundingClientRect()
      const content = document.querySelector('.course-content')
      if (content) {
        const cr = content.getBoundingClientRect()
        const iy = Math.min(pr.bottom, cr.bottom) - Math.max(pr.top, cr.top)
        if (pr.right > cr.left + 8 && iy > 8) {
          tocHit = `panel right ${Math.round(pr.right)} > content left ${Math.round(cr.left)}`
        }
      }
    }
    // Самый правый видимый элемент вне overflow-клипперов — виновник переполнения
    const clipped = (el: Element): boolean => {
      for (let p = el.parentElement; p; p = p.parentElement) {
        const ox = getComputedStyle(p).overflowX
        // body { overflow-x: clip } не считаем: scrollWidth документа
        // всё равно учитывает клипнутый контент — виновника надо видеть
        if (p === document.body) break
        if (ox === 'auto' || ox === 'scroll' || ox === 'hidden') return true
      }
      return false
    }
    let widest = ''
    let bestRight = 0
    for (const el of document.querySelectorAll('body *')) {
      if (clipped(el)) continue
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.right > bestRight) {
        bestRight = r.right
        const cs = getComputedStyle(el)
        const vis = cs.visibility === 'hidden' ? ' [hidden]' : ''
        const txt = (el.textContent ?? '').trim().slice(0, 30)
        widest = `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)}${vis} "${txt}"`
      }
    }
    // Открытая модалка: внутренний горизонтальный скролл, вылезание за
    // viewport, а на телефоне — должна занимать весь экран
    const modal = [...document.querySelectorAll<HTMLElement>('.modal')].find((el) => {
      const r = el.getBoundingClientRect()
      return r.width > 0 && getComputedStyle(el).display !== 'none'
    })
    let modalIssue = ''
    if (modal) {
      const mr = modal.getBoundingClientRect()
      const vw = document.documentElement.clientWidth
      const vh = window.innerHeight
      const mOverflow = modal.scrollWidth - modal.clientWidth
      if (mOverflow > 2) modalIssue = `modal-h-overflow +${mOverflow}px`
      else if (mr.left < -2 || mr.right > vw + 2) modalIssue = 'modal-offscreen'
      // ≤640px — любая модалка fullscreen, кроме bottom-sheet'ов
      // (.modal-sheet) и центрированных диалогов (.modal-center);
      // 641–800px — только иммерсивные (.modal-fs)
      else {
        const compact = modal.classList.contains('modal-sheet') || modal.classList.contains('modal-center')
        const expectFs = !compact && (vw <= 640 || (vw <= 800 && modal.classList.contains('modal-fs')))
        if (expectFs && (mr.height < vh - 4 || mr.top > 2)) {
          modalIssue = `modal-not-fullscreen ${Math.round(mr.width)}x${Math.round(mr.height)}`
        }
      }
    }
    return { hOverflow, tocHit, widest: widest.slice(0, 120), modalIssue }
  })

  if (found.hOverflow > 2) {
    issues.push(`h-overflow +${found.hOverflow}px (rightmost: ${found.widest})`)
  }
  if (found.tocHit) issues.push(`toc-overlap → ${found.tocHit}`)
  if (found.modalIssue) issues.push(found.modalIssue)

  // Навигация: до 800px сайдбар скрыт, меню живёт в дропдауне
  // пользователя (.profile-btn), лого — по центру топбара
  const navIssue = await page.evaluate((w) => {
    const sidebar = document.querySelector<HTMLElement>('.sidebar')
    const menuBtn = document.querySelector<HTMLElement>('.profile-btn')
    const brand = document.querySelector<HTMLElement>('.topbar-brand')
    const visible = (el: HTMLElement | null) => {
      if (!el) return false
      const r = el.getBoundingClientRect()
      return r.width > 0 && r.height > 0 && getComputedStyle(el).display !== 'none'
    }
    if (w <= 800) {
      if (visible(sidebar)) return 'sidebar-visible-on-mobile'
      if (!visible(menuBtn)) return 'mobile-menu-missing'
      if (!visible(brand)) return 'mobile-brand-missing'
      const crumbs = document.querySelector<HTMLElement>('.crumbs')
      if (visible(crumbs)) return 'crumbs-visible-on-mobile'
    } else if (!visible(sidebar)) {
      return 'sidebar-hidden-on-desktop'
    }
    return ''
  }, width)
  if (navIssue) issues.push(navIssue)

  // На мобильном навигация живёт внутри меню пользователя
  if (width <= 800) {
    await page.click('.profile-btn')
    const navMenuIssue = await page.evaluate(() => {
      const nav = document.querySelector<HTMLElement>('.profile-menu-nav')
      if (!nav) return 'profile-nav-missing'
      return getComputedStyle(nav).display === 'none' ? 'profile-nav-hidden' : ''
    })
    if (navMenuIssue) issues.push(navMenuIssue)
    await page.click('.dropdown-backdrop')
  }

  await page.screenshot({ path: `${SHOT_DIR}/${def.name}__${width}.png`, fullPage: true })
  return issues
}

for (const def of PAGES) {
  test(`responsive: ${def.name}`, async ({ page }) => {
    await demoLogin(page)
    const report: Record<number, string[]> = {}
    for (const width of WIDTHS) {
      const issues = await audit(page, def, width)
      report[width] = issues
      console.log(`  ${def.name} @${width}: ${issues.join(' | ') || 'ok'}`)
      expect.soft(issues, `${def.name} @${width}`).toEqual([])
    }
    writeFileSync(`${REPORT_DIR}/${def.name}.json`, JSON.stringify(report, null, 2))
  })
}
