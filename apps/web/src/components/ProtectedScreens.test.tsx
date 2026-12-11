/** @vitest-environment happy-dom */
import { asStudentUuid, type SessionIdentity, type Student } from '@progres/client'
import { messages } from '@progres/i18n'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Accueil, type AccueilClient } from './Accueil'
import { Cartes, type CartesClient } from './Cartes'
import type { CguClient } from './CguGate'
import { Enrollments, type EnrollmentsClient } from './Enrollments'
import { ExamSchedule, type ExamScheduleClient } from './ExamSchedule'
import { GradeDetail, type GradeDetailClient } from './GradeDetail'
import { Hebergement, type HebergementClient } from './Hebergement'
import { Notes, type NotesClient } from './Notes'
import { Profil, type ProfilClient } from './Profil'
import { Quitus, type QuitusClient } from './Quitus'
import { Releve, type ReleveClient } from './Releve'
import { SituationAdministrative, type SituationClient } from './SituationAdministrative'
import { Timetable, type TimetableClient } from './Timetable'
import { Transport, type TransportClient } from './Transport'

const UUID = asStudentUuid('3f0c8f0e-9b2a-4c1d-8f7e-2b6a5d4c3b1a')

const identity: SessionIdentity = {
  uuid: UUID,
  individualId: 1,
  establishmentId: 2,
  userId: 3,
  userName: 'Student',
  expiresAt: null,
}

const student = (termsAccepted: boolean): Student => ({
  id: 7,
  uuid: UUID,
  name: { fr: 'BENTALEB', ar: 'بن طالب' },
  firstName: { fr: 'SAMI', ar: 'سامي' },
  birth: { date: null, place: { fr: null, ar: null } },
  nationalId: null,
  termsAccepted,
})

const gateClient = (accepted = false): CguClient => ({
  restore: vi.fn(async () => identity),
  getStudent: vi.fn(async () => student(accepted)),
  acceptTerms: vi.fn(async () => undefined),
})

/** Every method throws: any read that escapes the gate is a failed test, not a fixture. */
const forbiddenClient = () => {
  const calls: string[] = []
  const client = new Proxy(
    {},
    {
      get: (_target, property) => {
        calls.push(String(property))
        return () => {
          throw new Error(`read before the terms were accepted: ${String(property)}`)
        }
      },
    },
  )
  return { client, calls }
}

type Case = {
  readonly name: string
  readonly render: (gate: CguClient, client: unknown) => ReturnType<typeof render>
  /**
   * Proof the body mounted. Most bodies read through their own client; Cartes reads the persisted copy
   * first, so its proof is its own settled state.
   */
  readonly released?: (calls: readonly string[], name: string) => void
}

const releasedByRead = (calls: readonly string[], name: string): void => {
  expect(calls.length, name).toBeGreaterThan(0)
}

const cases: readonly Case[] = [
  {
    name: 'Accueil',
    render: (gate, client) => render(
      <Accueil locale="fr" signIn="/fr/connexion" client={client as AccueilClient} gateClient={gate} />
    ),
  },
  {
    name: 'Cartes',
    render: (gate, client) => render(
      <Cartes locale="fr" signIn="/fr/connexion" client={client as CartesClient} gateClient={gate} />
    ),
    released: (_calls, name) => {
      expect(['ready', 'gated'], name).toContain(screen.getByRole('main').getAttribute('data-state'))
    },
  },
  {
    name: 'Profil',
    render: (gate, client) => render(
      <Profil
        locale="fr"
        signIn="/fr/connexion"
        twoFactor="/fr/deux-facteurs"
        client={client as ProfilClient}
        gateClient={gate}
      />
    ),
  },
  {
    name: 'Enrollments',
    render: (gate, client) => render(
      <Enrollments locale="fr" signIn="/fr/connexion" client={client as EnrollmentsClient} gateClient={gate} />
    ),
  },
  {
    name: 'Timetable',
    render: (gate, client) => render(
      <Timetable locale="fr" signIn="/fr/connexion" client={client as TimetableClient} gateClient={gate} />
    ),
  },
  {
    name: 'ExamSchedule',
    render: (gate, client) => render(
      <ExamSchedule locale="fr" signIn="/fr/connexion" client={client as ExamScheduleClient} gateClient={gate} />
    ),
  },
  {
    name: 'Notes',
    render: (gate, client) => render(
      <Notes locale="fr" signIn="/fr/connexion" client={client as NotesClient} gateClient={gate} />
    ),
  },
  {
    name: 'GradeDetail',
    render: (gate, client) => render(
      <GradeDetail
        locale="fr"
        signIn="/fr/connexion"
        backHref="/fr/notes"
        client={client as GradeDetailClient}
        gateClient={gate}
      />
    ),
  },
  {
    name: 'Releve',
    render: (gate, client) => render(
      <Releve locale="fr" signIn="/fr/connexion" client={client as ReleveClient} gateClient={gate} />
    ),
  },
  {
    name: 'SituationAdministrative',
    render: (gate, client) => render(
      <SituationAdministrative
        locale="fr"
        signIn="/fr/connexion"
        client={client as SituationClient}
        gateClient={gate}
      />
    ),
  },
  {
    name: 'Quitus',
    render: (gate, client) => render(
      <Quitus locale="fr" signIn="/fr/connexion" client={client as QuitusClient} gateClient={gate} />
    ),
  },
  {
    name: 'Transport',
    render: (gate, client) => render(
      <Transport locale="fr" signIn="/fr/connexion" client={client as TransportClient} gateClient={gate} />
    ),
  },
  {
    name: 'Hebergement',
    render: (gate, client) => render(
      <Hebergement locale="fr" signIn="/fr/connexion" client={client as HebergementClient} gateClient={gate} />
    ),
  },
]

const gateTitle = () => messages.fr.cgu.title

afterEach(cleanup)

describe('the CGU gate in front of every web screen', () => {
  it('renders the gate instead of the screen, and runs none of its reads', async () => {
    for (const screenCase of cases) {
      const gate = gateClient(false)
      const data = forbiddenClient()
      screenCase.render(gate, data.client)

      await waitFor(() =>
        expect(screen.getByRole('heading', { name: gateTitle() }), screenCase.name).toBeTruthy(),
      )
      expect(screen.getByRole('button', { name: messages.fr.cgu.accept }), screenCase.name).toBeTruthy()
      expect(data.calls, screenCase.name).toEqual([])
      cleanup()
    }
  })

  it('releases the screen in place once the terms are accepted, with no reload', async () => {
    for (const screenCase of cases) {
      const gate = gateClient(false)
      const data = forbiddenClient()
      screenCase.render(gate, data.client)

      await waitFor(() =>
        expect(screen.getByRole('button', { name: messages.fr.cgu.accept }), screenCase.name).toBeTruthy(),
      )
      fireEvent.click(screen.getByRole('button', { name: messages.fr.cgu.accept }))

      await waitFor(() => expect(gate.acceptTerms, screenCase.name).toHaveBeenCalledTimes(1))
      await waitFor(() =>
        expect(screen.queryByRole('heading', { name: gateTitle() }), screenCase.name).toBeNull(),
      )
      // The body mounted in the same page, so the release is real.
      await waitFor(() => (screenCase.released ?? releasedByRead)(data.calls, screenCase.name))
      cleanup()
    }
  })

  it('never shows the gate to an account that has already accepted', async () => {
    for (const screenCase of cases) {
      const gate = gateClient(true)
      const data = forbiddenClient()
      screenCase.render(gate, data.client)

      await waitFor(() => (screenCase.released ?? releasedByRead)(data.calls, screenCase.name))
      expect(screen.queryByRole('heading', { name: gateTitle() }), screenCase.name).toBeNull()
      cleanup()
    }
  })
})
