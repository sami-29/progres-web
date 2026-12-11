/** @vitest-environment happy-dom */
import { renderToString } from 'preact-render-to-string'
import type { VNode } from 'preact'
import { describe, expect, it } from 'vitest'
import { Accueil, type AccueilClient } from './Accueil'
import { Cartes, type CartesClient } from './Cartes'
import { Enrollments, type EnrollmentsClient } from './Enrollments'
import { ExamSchedule, type ExamScheduleClient } from './ExamSchedule'
import { GradeDetail, type GradeDetailClient } from './GradeDetail'
import type { CguClient } from './CguGate'
import { Hebergement, type HebergementClient } from './Hebergement'
import { Notes, type NotesClient } from './Notes'
import { Profil, type ProfilClient } from './Profil'
import { Quitus, type QuitusClient } from './Quitus'
import { Releve, type ReleveClient } from './Releve'
import { ScreenSkeleton, SCREEN_CLASS, type ScreenKey } from './ScreenFrame'
import { SituationAdministrative, type SituationClient } from './SituationAdministrative'
import { Timetable, type TimetableClient } from './Timetable'
import { Transport, type TransportClient } from './Transport'

/** No read ever runs during a server render; the screens only need a non-undefined client. */
const dataClient = {} as never

const gate: CguClient = {
  restore: async () => null,
  getStudent: async () => {
    throw new Error('the gate must not read during a server render')
  },
  acceptTerms: async () => undefined,
}

interface Case {
  readonly key: ScreenKey
  readonly element: (gateClient: CguClient | null) => VNode
}

const cases: readonly Case[] = [
  {
    key: 'accueil',
    element: (gateClient) => (
      <Accueil
        locale="fr"
        signIn="/fr/connexion"
        client={dataClient as AccueilClient}
        gateClient={gateClient}
      />
    ),
  },
  {
    key: 'cartes',
    element: (gateClient) => (
      <Cartes
        locale="fr"
        signIn="/fr/connexion"
        client={dataClient as CartesClient}
        gateClient={gateClient}
      />
    ),
  },
  {
    key: 'profil',
    element: (gateClient) => (
      <Profil
        locale="fr"
        signIn="/fr/connexion"
        twoFactor="/fr/deux-facteurs"
        client={dataClient as ProfilClient}
        gateClient={gateClient}
      />
    ),
  },
  {
    key: 'timetable',
    element: (gateClient) => (
      <Timetable
        locale="fr"
        signIn="/fr/connexion"
        client={dataClient as TimetableClient}
        gateClient={gateClient}
      />
    ),
  },
  {
    key: 'examSchedule',
    element: (gateClient) => (
      <ExamSchedule
        locale="fr"
        signIn="/fr/connexion"
        client={dataClient as ExamScheduleClient}
        gateClient={gateClient}
      />
    ),
  },
  {
    key: 'notes',
    element: (gateClient) => (
      <Notes
        locale="fr"
        signIn="/fr/connexion"
        client={dataClient as NotesClient}
        gateClient={gateClient}
      />
    ),
  },
  {
    key: 'releve',
    element: (gateClient) => (
      <Releve
        locale="fr"
        signIn="/fr/connexion"
        client={dataClient as ReleveClient}
        gateClient={gateClient}
      />
    ),
  },
  {
    key: 'quitus',
    element: (gateClient) => (
      <Quitus
        locale="fr"
        signIn="/fr/connexion"
        client={dataClient as QuitusClient}
        gateClient={gateClient}
      />
    ),
  },
  {
    key: 'transport',
    element: (gateClient) => (
      <Transport
        locale="fr"
        signIn="/fr/connexion"
        client={dataClient as TransportClient}
        gateClient={gateClient}
      />
    ),
  },
  {
    key: 'hebergement',
    element: (gateClient) => (
      <Hebergement
        locale="fr"
        signIn="/fr/connexion"
        client={dataClient as HebergementClient}
        gateClient={gateClient}
      />
    ),
  },
  {
    key: 'situation',
    element: (gateClient) => (
      <SituationAdministrative
        locale="fr"
        signIn="/fr/connexion"
        client={dataClient as SituationClient}
        gateClient={gateClient}
      />
    ),
  },
  {
    key: 'enrollments',
    element: (gateClient) => (
      <Enrollments
        locale="fr"
        signIn="/fr/connexion"
        client={dataClient as EnrollmentsClient}
        gateClient={gateClient}
      />
    ),
  },
  {
    key: 'gradeDetail',
    element: (gateClient) => (
      <GradeDetail
        locale="fr"
        signIn="/fr/connexion"
        backHref="/fr/notes"
        client={dataClient as GradeDetailClient}
        gateClient={gateClient}
      />
    ),
  },
]

/** The opening tag of the first `<main>` in the server render. */
const rootTag = (html: string): string => {
  const match = /<main[^>]*>/.exec(html)
  if (match === null) throw new Error(`no main element in: ${html.slice(0, 120)}`)
  return match[0]
}

describe("every screen's server-painted Loading frame", () => {
  it("carries the same root class as its Ready state, with a skeleton", () => {
    for (const screenCase of cases) {
      const html = renderToString(screenCase.element(null))
      const root = rootTag(html)

      expect(root, screenCase.key).toContain(`class="${SCREEN_CLASS[screenCase.key]}"`)
      // Cartes declares no Loading state: it keeps its root and busy flag while it hydrates.
      expect(root, screenCase.key).toContain(
        screenCase.key === 'cartes' ? 'aria-busy="true"' : 'data-state="loading"',
      )
      expect(html, screenCase.key).toContain('data-placeholder')
      // The first paint carries the page title, not only an unlabelled set of blocks.
      expect(html, screenCase.key).toMatch(/<h1[^>]*>[^<]+<\/h1>/)
    }
  })

  it('keeps the screen frame when the CGU gate is the first thing painted', () => {
    for (const screenCase of cases) {
      const html = renderToString(screenCase.element(gate))
      const root = rootTag(html)

      expect(root, screenCase.key).toContain(`class="${SCREEN_CLASS[screenCase.key]}"`)
      expect(root, screenCase.key).toContain('data-state="loading"')
      expect(html, screenCase.key).toContain('data-skeleton')
      expect(html, screenCase.key).toMatch(/<h1[^>]*>[^<]+<\/h1>/)
    }
  })

  it('reserves the real home composition behind the gate, heading included', () => {
    const html = renderToString(<ScreenSkeleton kind="home" title="Accueil" />)

    expect(html).toContain('<h1 class="screen-skeleton-title">Accueil</h1>')
    expect(html).toContain('class="screen-skeleton-home"')
    // An identity panel (name and two lines) and the schedule rows: no card art, no service groups.
    expect(html).toContain('class="screen-skeleton-identity"')
    expect(html).toContain('class="screen-skeleton-name-line"')
    expect(html.match(/screen-skeleton-line"/g)).toHaveLength(2)
    expect(html.match(/screen-skeleton-row"/g)).toHaveLength(3)
    expect(html).not.toContain('screen-skeleton-card')
    expect(html).not.toContain('screen-skeleton-groups')
    expect(html).toContain('data-placeholder')
  })

  it('reserves the Cartes pile: the display title, the card and two panels', () => {
    const html = renderToString(<ScreenSkeleton kind="stack" title="Cartes" />)

    expect(html).toContain('<h1 class="screen-skeleton-title">Cartes</h1>')
    expect(html).toContain('class="screen-skeleton-card"')
    expect(html.match(/screen-skeleton-panel/g)).toHaveLength(2)
    expect(html).toContain('data-placeholder')
  })

  it('reserves the year bar and the rows behind a list or detail gate', () => {
    for (const kind of ['list', 'detail'] as const) {
      const html = renderToString(<ScreenSkeleton kind={kind} title="Notes" />)
      expect(html, kind).toContain('<h1 class="screen-skeleton-title">Notes</h1>')
      expect(html, kind).toContain('class="screen-skeleton-bar"')
      expect(html, kind).toContain('class="screen-skeleton-rows"')
      expect(html, kind).toContain('data-placeholder')
    }
    expect(renderToString(<ScreenSkeleton kind="detail" title="Relevé" />)).toContain(
      'screen-skeleton-detail',
    )
  })
})
