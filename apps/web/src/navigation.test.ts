import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { LOCALES } from '@progres/i18n'
import { describe, expect, it } from 'vitest'
import { DESTINATIONS, destinationLinks, destinationOf } from './navigation'
import { SCREEN_SLUGS, type ScreenName } from './routes'

const WEB_SRC = fileURLToPath(new URL('.', import.meta.url))
const LOCALE_PAGES = join(WEB_SRC, 'pages', '[locale]')

describe('the four destinations', () => {
  it('shows Accueil, Emploi du temps, Notes and Cartes, in that order (ADR 0006)', () => {
    expect(DESTINATIONS).toEqual(['home', 'timetable', 'notes', 'cards'])
  })

  it('puts every screen under one destination, or outside the shell', () => {
    const expected: Record<ScreenName, string | null> = {
      home: 'home',
      timetable: 'timetable',
      notes: 'notes',
      gradeDetail: 'notes',
      cards: 'cards',
      examSchedule: 'home',
      transcript: 'home',
      situation: 'home',
      discharge: 'home',
      enrollments: 'home',
      transport: 'home',
      accommodation: 'home',
      profile: 'home',
      twoFactor: 'home',
      // The two auth screens sit outside the shell: no destination, no navigation.
      signIn: null,
      terms: null,
    }
    const actual = Object.fromEntries(
      (Object.keys(SCREEN_SLUGS) as ScreenName[]).map((screen) => [screen, destinationOf(screen)]),
    )
    expect(actual).toEqual(expected)
  })

  it('links all four in every locale', () => {
    const expected = {
      fr: [
        ['Accueil', '/fr/'],
        ['Emploi du temps', '/fr/emploi-du-temps'],
        ['Notes', '/fr/notes'],
        ['Cartes', '/fr/cartes'],
      ],
      en: [
        ['Home', '/en/'],
        ['Timetable', '/en/emploi-du-temps'],
        ['Grades', '/en/notes'],
        ['Cards', '/en/cartes'],
      ],
      ar: [
        ['الرئيسية', '/ar/'],
        ['جدول التوقيت', '/ar/emploi-du-temps'],
        ['النقاط', '/ar/notes'],
        ['البطاقات', '/ar/cartes'],
      ],
    }
    for (const locale of LOCALES) {
      const links = destinationLinks(locale, destinationOf('home'))
      expect(links.map((link) => [link.label, link.href]), locale).toEqual(expected[locale])
    }
  })

  it('lets the tab bar abbreviate the timetable, and nothing else', () => {
    const short = (locale: (typeof LOCALES)[number]) =>
      destinationLinks(locale, destinationOf('home')).map((link) => [link.label, link.short])

    expect(short('fr')).toEqual([
      ['Accueil', 'Accueil'],
      ['Emploi du temps', 'Planning'],
      ['Notes', 'Notes'],
      ['Cartes', 'Cartes'],
    ])
    for (const locale of ['en', 'ar'] as const) {
      expect(
        short(locale).every(([label, shortLabel]) => label === shortLabel),
        locale,
      ).toBe(true)
    }
  })

  it('marks exactly the current destination, whichever screen the page is', () => {
    const current = (screen: ScreenName) =>
      destinationLinks('fr', destinationOf(screen))
        .filter((link) => link.current)
        .map((link) => link.href)
    expect(current('home')).toEqual(['/fr/'])
    expect(current('timetable')).toEqual(['/fr/emploi-du-temps'])
    expect(current('notes')).toEqual(['/fr/notes'])
    expect(current('gradeDetail')).toEqual(['/fr/notes'])
    expect(current('cards')).toEqual(['/fr/cartes'])
    expect(current('profile')).toEqual(['/fr/'])
    expect(current('transcript')).toEqual(['/fr/'])
    expect(current('twoFactor')).toEqual(['/fr/'])
    expect(current('signIn')).toEqual([])
  })
})

describe('the pages and their destination', () => {
  it('declares the screen on every page, so the shell can mark the destination', () => {
    // One page per built screen, plus the grade-detail sentinel shell. Two-factor is still owed.
    const expected: [string, ScreenName][] = [
      ['index.astro', 'home'],
      ['cartes.astro', 'cards'],
      ['profil.astro', 'profile'],
      ['cgu.astro', 'terms'],
      ['connexion.astro', 'signIn'],
      ['emploi-du-temps.astro', 'timetable'],
      ['planning-examens.astro', 'examSchedule'],
      ['notes.astro', 'notes'],
      ['notes-detail.astro', 'gradeDetail'],
      ['releve.astro', 'transcript'],
      ['situation-administrative.astro', 'situation'],
      ['quitus.astro', 'discharge'],
      ['inscriptions.astro', 'enrollments'],
      ['transport.astro', 'transport'],
      ['hebergement.astro', 'accommodation'],
    ]
    for (const [file, screen] of expected) {
      const source = readFileSync(join(LOCALE_PAGES, file), 'utf8')
      expect(source, file).toContain(`<Shell screen="${screen}"`)
    }
  })
})
