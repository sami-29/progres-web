import { DEFAULT_LOCALE, messages, type Locale } from '@progres/i18n'
import { describe, expect, it } from 'vitest'
import {
  ACADEMIC_PARENT,
  ACADEMIC_ROUTES,
  BUILT_ROUTES,
  ROOT_ROUTE,
  SCREEN_ROUTES,
  SIGN_IN_ROUTE,
  TAB_ROUTES,
  academicParams,
  academicParent,
  academicTitle,
  isBuiltRoute,
  screenTitle,
  tabTitle,
  type AcademicRoute,
  type ScreenRoute,
} from './navigation'

describe('mobile shell', () => {
  it('puts the three destinations in the specified order', () => {
    expect(TAB_ROUTES).toEqual(['home', 'cards', 'profile'])
  })

  it('takes every tab title from the catalogue in all three languages', () => {
    const expected: Record<Locale, string[]> = {
      fr: ['Accueil', 'Cartes', 'Profil'],
      ar: ['الرئيسية', 'البطاقات', 'الملف الشخصي'],
      en: ['Home', 'Cards', 'Profile'],
    }
    for (const locale of Object.keys(expected) as Locale[]) {
      expect(TAB_ROUTES.map((name) => tabTitle(name, locale)), locale).toEqual(expected[locale])
    }
    expect(TAB_ROUTES.map((name) => tabTitle(name))).toEqual(
      TAB_ROUTES.map((name) => messages[DEFAULT_LOCALE].destinations[name]),
    )
  })

  it('keeps the tabs in one stack route, above which every pushed screen opens', () => {
    const destinations = new Set<string>(TAB_ROUTES)
    expect(destinations.has(ROOT_ROUTE)).toBe(false)
    expect(destinations.has(SIGN_IN_ROUTE)).toBe(false)
    expect(ROOT_ROUTE).not.toBe(SIGN_IN_ROUTE)
  })
})

describe('pushed screens', () => {
  it('opens the five administrative and service screens above the tabs, not as tabs', () => {
    expect(SCREEN_ROUTES).toEqual(['releve', 'situation', 'quitus', 'transport', 'hebergement'])

    for (const route of SCREEN_ROUTES) {
      expect(TAB_ROUTES as readonly string[]).not.toContain(route)
      expect(route).not.toBe(ROOT_ROUTE)
      expect(route).not.toBe(SIGN_IN_ROUTE)
    }
  })

  it('titles each pushed screen from the catalogue in the three languages', () => {
    const expected: Record<ScreenRoute, Record<Locale, string>> = {
      releve: { fr: 'Relevé de notes', ar: 'كشف النقاط', en: 'Transcript' },
      situation: {
        fr: 'Situation administrative',
        ar: 'الوضعية الإدارية',
        en: 'Administrative situation',
      },
      quitus: { fr: 'Quitus', ar: 'براءة الذمة', en: 'Clearance' },
      transport: { fr: 'Transport', ar: 'النقل', en: 'Transport' },
      hebergement: { fr: 'Hébergement', ar: 'الإيواء', en: 'Accommodation' },
    }

    for (const route of SCREEN_ROUTES) {
      for (const locale of Object.keys(expected[route]) as Locale[]) {
        expect(screenTitle(route, locale), `${route}/${locale}`).toBe(expected[route][locale])
      }
      expect(screenTitle(route)).toBe(expected[route][DEFAULT_LOCALE])
    }
  })
})

describe('the academic screens pushed above the tabs', () => {
  it('lists the five screens #49 ports, each once, and every one of them is openable', () => {
    expect([...ACADEMIC_ROUTES]).toEqual([
      'timetable',
      'examSchedule',
      'notes',
      'gradeDetail',
      'appeal',
    ])
    expect(new Set(ACADEMIC_ROUTES).size).toBe(ACADEMIC_ROUTES.length)
    for (const route of ACADEMIC_ROUTES) {
      expect(isBuiltRoute(route), route).toBe(true)
      expect(BUILT_ROUTES as readonly string[]).toContain(route)
    }
  })

  it('never pushes a tab, the tabs route or the sign-in route over the shell', () => {
    const reserved = new Set<string>([...TAB_ROUTES, ROOT_ROUTE, SIGN_IN_ROUTE])
    for (const route of ACADEMIC_ROUTES) {
      expect(reserved.has(route), route).toBe(false)
      const parent = academicParent(route)
      expect(reserved.has(parent), `${route} -> ${parent}`).toBe(parent === ROOT_ROUTE)
    }
    // The administrative screens own their own pushes; the two sets never overlap.
    for (const route of SCREEN_ROUTES) {
      expect(ACADEMIC_ROUTES as readonly string[]).not.toContain(route)
    }
  })

  it('returns to the tab it was opened from, because every chain bottoms out at the tabs', () => {
    // The tab navigator is the root stack's first route and is never unmounted, so popping a
    // pushed screen lands on the tab that was showing when it was pushed.
    for (const route of ACADEMIC_ROUTES) {
      let current: AcademicRoute | typeof ROOT_ROUTE = academicParent(route)
      let hops = 0
      while (current !== ROOT_ROUTE) {
        expect(TAB_ROUTES.includes(current as never), `${route} -> ${current}`).toBe(false)
        current = academicParent(current)
        hops += 1
        expect(hops, route).toBeLessThan(ACADEMIC_ROUTES.length)
      }
    }
    expect(academicParent('gradeDetail')).toBe('notes')
    expect(academicParent('appeal')).toBe('gradeDetail')
    expect(ACADEMIC_PARENT.timetable).toBe(ROOT_ROUTE)
    expect(ACADEMIC_PARENT.examSchedule).toBe(ROOT_ROUTE)
    expect(ACADEMIC_PARENT.notes).toBe(ROOT_ROUTE)
  })

  it('takes every pushed title from the catalogue in all three languages', () => {
    for (const locale of ['fr', 'ar', 'en'] as Locale[]) {
      expect(ACADEMIC_ROUTES.map((route) => academicTitle(route, locale)), locale).toEqual([
        messages[locale].timetable.title,
        messages[locale].examSchedule.title,
        messages[locale].notes.title,
        messages[locale].gradeDetail.title,
        messages[locale].gradeDetail.appealTitle,
      ])
    }
    expect(academicTitle('notes')).toBe(messages[DEFAULT_LOCALE].notes.title)
  })

  it('carries the module a grade detail or an appeal is about, and nothing else', () => {
    expect(academicParams('gradeDetail', '101')).toEqual({ moduleId: '101' })
    expect(academicParams('appeal', '101')).toEqual({ moduleId: '101' })
    expect(academicParams('notes')).toBeUndefined()
    expect(academicParams('timetable')).toBeUndefined()
    expect(academicParams('examSchedule')).toBeUndefined()
  })
})
