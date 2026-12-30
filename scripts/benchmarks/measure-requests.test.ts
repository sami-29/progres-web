/**
 * Measures the upstream requests one refresh of each mobile screen makes, for a student with one
 * enrollment and with three, against a counting fake fetch.
 *
 * Driven through the real `createProgresClient` (the FetchLike seam the client tests already use)
 * and the real `@progres/hooks` query layer: `createQueryClient`, `createProgresQueryOptions`,
 * `createStudentKeys`, `resolveYearSelection`, and for Situation administrative the real
 * `createSituationController` and `situationSpec`. Accueil and Mes inscriptions expose pure
 * loaders, so those two are called directly. The four hook-only screens (Emploi du temps,
 * Planning examens, Notes/Détail note, Relevé, Quitus, Transport, Hébergement) have their query
 * specs restated here from the screen's hook body, because the hooks need a React renderer:
 *   - useAcademic.ts:110-176 (scope), 178-203 (timetable), 205-237 (exam schedule), 239-286 (grades)
 *   - useAcademicFrame.ts:88-101 (scope)
 *   - ReleveScreen.tsx:42-56, QuitusScreen.tsx:34-38, TransportScreen.tsx:44-61,
 *     HebergementScreen.tsx:35-42
 * The fetch closures are the screens' own; only the React wrapper is absent. Run:
 *   pnpm exec vitest run --config scripts/benchmarks/vitest.config.ts
 */
import { describe, expect, it } from 'vitest'
import {
  cookieAuth,
  createProgresClient,
  type AcademicYear,
  type Enrollment,
  type ProgresClient,
  type SessionIdentity,
  type SessionStore,
} from '../../packages/client/src/index'
import {
  createProgresQueryOptions,
  createQueryClient,
  createStudentKeys,
  orderEnrollments,
  resolveYearSelection,
  type FreshnessTier,
  type QueryKey,
  type StudentKeys,
} from '../../packages/hooks/src/index'
import { loadAccueil } from '../../apps/mobile/src/screens/accueil'
import { loadEnrollments } from '../../apps/mobile/src/screens/enrollments'
import {
  createSituationController,
  situationSpec,
} from '../../apps/mobile/src/screens/situation'

const UUID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
const CURRENT_YEAR = '2026/2027'
const LOCALE = 'fr' as const
const LEVEL = 100

type Call = { readonly method: string; readonly url: string }

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })

const enrollmentWire = (id: number, year: string) => ({
  id,
  uuid: `11111111-2222-4333-8444-${String(id).padStart(12, '0')}`,
  anneeAcademiqueCode: year,
  niveauId: LEVEL,
  ouvertureOffreFormationId: 200 + id,
  niveauLibelleLongLt: 'Licence 2',
  ofLlFiliere: 'Informatique',
  ofLlFiliereArabe: 'الإعلام الآلي',
})

/** The wire shapes the client normalises; every read the screens make has one answer. */
const route = (url: string): Response => {
  if (/\/individu$/.test(url)) {
    return json({ id: 7, nomLatin: 'Amina', prenomLatin: 'Benali', accepter_cgu: true })
  }
  if (/\/image\//.test(url)) {
    return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), {
      status: 200,
      headers: { 'content-type': 'image/jpeg' },
    })
  }
  if (/\/dias$/.test(url)) return json((globalThis as { __enrollments?: unknown }).__enrollments)
  if (/\/periode\/bilans$/.test(url)) return json([])
  if (/\/annuel\/bilan$/.test(url)) return json([])
  if (/\/dia\/\d+\/groups$/.test(url)) {
    return json([{ id: 1, nomGroupePedagogique: 'G1', nomSection: 'S1' }])
  }
  if (/\/niveau\/\d+\/periodes$/.test(url)) {
    return json([{ id: 1, rang: 1, libelleLongLt: 'Semestre 1', libelleLongAr: 'السداسي 1' }])
  }
  if (/noteExamens$/.test(url)) {
    return json([
      {
        rattachementMcId: 1,
        mcLibelleFr: 'Algorithmique',
        idPeriode: 1,
        noteExamen: 12,
        rattachementMcCoefficient: 2,
      },
    ])
  }
  if (/notesCC$/.test(url)) {
    return json([
      {
        rattachementMcMcLibelleFr: 'Algorithmique',
        llPeriode: 'Semestre 1',
        note: 14,
      },
    ])
  }
  if (/AnneeAcademiqueEncours$/.test(url)) return json({ id: 25, code: CURRENT_YEAR })
  if (/seanceEmploi\//.test(url)) return json([])
  if (/\/Examens\//.test(url)) return json([])
  if (/bannerInformations$/.test(url)) return json([])
  if (/\/quitus$/.test(url)) {
    return json([
      {
        sit_dep: true,
        sit_bf: true,
        sit_bc: true,
        sit_ru: true,
        sit_brs: true,
      },
    ])
  }
  if (/absences$|exclusions$|conges$|dettes\//.test(url)) return json(null)
  if (/demandeTransport\//.test(url)) return json(null)
  if (/getCardeTransportSetram\//.test(url)) return json(null)
  if (/wilayaInscription\//.test(url)) return json('23')
  if (/demandesHebregement$/.test(url)) return json([])
  throw new Error(`the fake MESRS has no answer for ${url}`)
}

const memoryStore = (identity: SessionIdentity): SessionStore => ({
  load: () => identity,
  save: () => undefined,
  clear: () => undefined,
})

const identity: SessionIdentity = {
  uuid: UUID as SessionIdentity['uuid'],
  individualId: 7,
  establishmentId: 1,
  userId: 42,
  userName: 'Amina',
  matricule: 'S123456',
  expiresAt: Date.now() + 24 * 60 * 60 * 1000,
}

interface Harness {
  readonly client: ProgresClient
  readonly calls: Call[]
  readonly keys: StudentKeys
  readonly queryClient: ReturnType<typeof createQueryClient>
  scope(): Promise<{ selection: ReturnType<typeof resolveYearSelection>; yearCode: string | null }>
  resetCalls(): void
}

const makeHarness = async (enrollmentCount: 1 | 3): Promise<Harness> => {
  const years = ['2024/2025', '2025/2026', CURRENT_YEAR]
  ;(globalThis as { __enrollments?: unknown }).__enrollments = years
    .slice(3 - enrollmentCount)
    .map((year, index) => enrollmentWire(index + 1, year))

  const calls: Call[] = []
  const client = createProgresClient({
    baseUrls: { progres: '' },
    auth: cookieAuth(),
    store: memoryStore(identity),
    fetch: async (url, init = {}) => {
      calls.push({ method: init.method ?? 'GET', url })
      return route(url)
    },
  })
  if ((await client.restore()) === null) throw new Error('fake session did not restore')
  const keys = createStudentKeys(UUID)
  const queryClient = createQueryClient()

  const fetchQuery = <T>(key: QueryKey, tier: FreshnessTier, fetch: () => Promise<T>) =>
    queryClient.fetchQuery(createProgresQueryOptions(client, { key, tier, fetch }))

  const scope = async () => {
    await Promise.all([
      fetchQuery(keys.enrollments(), 'slow', () => client.getEnrollments(keys.uuid)),
      fetchQuery(keys.currentYear(), 'slow', () => client.getCurrentYear()),
    ])
    const enrollments = queryClient.getQueryData<Enrollment[]>(keys.enrollments()) ?? []
    const year = queryClient.getQueryData<AcademicYear | null>(keys.currentYear()) ?? null
    const ordered = orderEnrollments(enrollments, year?.code ?? null)
    return {
      selection: resolveYearSelection({
        uuid: keys.uuid,
        enrollments: ordered,
        currentYearCode: year?.code ?? null,
        stored: null,
      }),
      yearCode: year?.code ?? null,
    }
  }

  return { client, calls, keys, queryClient, scope, resetCalls: () => calls.splice(0) }
}

const yearSelectionStore = {
  read: async () => null,
  write: async () => undefined,
  clear: async () => undefined,
}

/** One enrollment's periods, then both grade segments, exactly as useGrades orders them. */
const grades = async (h: Harness) => {
  const { selection } = await h.scope()
  if (selection === null) return
  const { client, keys, queryClient } = h
  const enrollment = (queryClient.getQueryData<Enrollment[]>(keys.enrollments()) ?? []).find(
    (entry) => entry.id === selection.diaId,
  )
  const levelId = enrollment?.offer.levelId ?? null
  const diaId = selection.diaId
  const scope = { yearCode: selection.yearCode, diaId }
  // useGrades' `loadPeriods` reads the periods query through the cache, so a cold start
  // shares the periods query's one in-flight request instead of sending it a second time.
  const loadPeriods = async (): Promise<PeriodRows> => {
    const cached = queryClient.getQueryData<PeriodRows>(keys.periods(diaId))
    if (cached !== undefined) return cached
    return queryClient.fetchQuery(
      createProgresQueryOptions(client, {
        key: keys.periods(diaId),
        tier: 'slow',
        fetch: () => (levelId === null ? Promise.resolve([]) : client.getPeriods(levelId)),
      }),
    )
  }
  const fetchQuery = <T>(key: QueryKey, tier: FreshnessTier, fetch: () => Promise<T>) =>
    queryClient.fetchQuery(createProgresQueryOptions(client, { key, tier, fetch }))
  const periods = fetchQuery(keys.periods(diaId), 'slow', () =>
    levelId === null ? Promise.resolve([]) : client.getPeriods(levelId),
  )
  const exam = fetchQuery(keys.examGrades(scope), 'live', async () =>
    diaId === null ? [] : client.getExamGrades(diaId, await loadPeriods()),
  )
  const cc = fetchQuery(keys.ccGrades(scope), 'live', () =>
    diaId === null ? [] : client.getCcGrades(diaId),
  )
  await Promise.all([periods, exam, cc])
}
type PeriodRows = Awaited<ReturnType<ProgresClient['getPeriods']>>

const timetable = async (h: Harness) => {
  const { selection } = await h.scope()
  if (selection === null) return
  await h.queryClient.fetchQuery(
    createProgresQueryOptions(h.client, {
      key: h.keys.timetable(selection.diaId),
      tier: 'slow',
      fetch: () => h.client.getTimetable(selection.diaId),
    }),
  )
}

const examSchedule = async (h: Harness) => {
  const { selection } = await h.scope()
  if (selection === null) return
  const enrollment = (h.queryClient.getQueryData<Enrollment[]>(h.keys.enrollments()) ?? []).find(
    (entry) => entry.id === selection.diaId,
  )
  const offerId = enrollment?.offer.id ?? null
  const levelId = enrollment?.offer.levelId ?? null
  await h.queryClient.fetchQuery(
    createProgresQueryOptions(h.client, {
      key: h.keys.examSchedule({ yearCode: selection.yearCode, diaId: selection.diaId }),
      tier: 'slow',
      fetch: () =>
        offerId === null || levelId === null
          ? Promise.resolve([])
          : h.client.getExamSchedule(offerId, levelId),
    }),
  )
}

const releve = async (h: Harness) => {
  const { selection } = await h.scope()
  if (selection === null) return
  const scope = { yearCode: selection.yearCode, diaId: selection.diaId }
  await Promise.all([
    h.queryClient.fetchQuery(
      createProgresQueryOptions(h.client, {
        key: h.keys.bilan(scope),
        tier: 'live',
        fetch: () => h.client.listPeriodReports(h.keys.uuid, selection.diaId),
      }),
    ),
    h.queryClient.fetchQuery(
      createProgresQueryOptions(h.client, {
        key: h.keys.annualReport(scope),
        tier: 'live',
        fetch: () => h.client.getAnnualReport(h.keys.uuid, selection.diaId),
      }),
    ),
  ])
}

const quitus = async (h: Harness) => {
  await h.scope()
  await h.queryClient.fetchQuery(
    createProgresQueryOptions(h.client, {
      key: h.keys.discharge(),
      tier: 'slow',
      fetch: ({ session }) => h.client.getDischarge(session.uuid),
    }),
  )
}

const transport = async (h: Harness) => {
  const { selection } = await h.scope()
  if (selection === null) return
  const diaId = selection.diaId
  await Promise.all([
    h.queryClient.fetchQuery(
      createProgresQueryOptions(h.client, {
        key: h.keys.transportRequest(diaId),
        tier: 'slow',
        fetch: ({ session }) => h.client.getTransportRequest(session.uuid, diaId),
      }),
    ),
    h.queryClient.fetchQuery(
      createProgresQueryOptions(h.client, {
        key: h.keys.transport(diaId),
        tier: 'slow',
        fetch: ({ session }) => h.client.getSetramCard(session.uuid, diaId),
      }),
    ),
    h.queryClient.fetchQuery(
      createProgresQueryOptions(h.client, {
        key: h.keys.transportWilaya(diaId),
        tier: 'slow',
        fetch: () => h.client.getRegistrationWilaya(diaId),
      }),
    ),
  ])
}

const hebergement = async (h: Harness) => {
  const { selection } = await h.scope()
  if (selection === null) return
  const diaId = selection.diaId
  await h.queryClient.fetchQuery(
    createProgresQueryOptions(h.client, {
      key: h.keys.accommodation(diaId),
      tier: 'slow',
      fetch: ({ session }) => h.client.listAccommodationRequests(session.uuid),
    }),
  )
}

const situation = async (h: Harness, openAll: boolean) => {
  const { selection } = await h.scope()
  if (selection === null) return
  const scope = { yearCode: selection.yearCode, diaId: selection.diaId }
  const controller = createSituationController({
    session: 'live',
    read: async (segment) =>
      h.queryClient.fetchQuery(
        createProgresQueryOptions(h.client, situationSpec(h.client, h.keys, scope, segment)),
      ),
    cache: () => undefined,
  })
  if (openAll) {
    for (const segment of ['attendance', 'exclusions', 'leave', 'debts'] as const) {
      controller.toggle(segment)
    }
  }
  await controller.settled()
}

/** Cartes reads the hydrated cache only; it never calls MESRS (ADR 0004). */
const cartes = async (_h: Harness) => undefined

const profil = async (h: Harness) => {
  await Promise.all([
    h.queryClient.fetchQuery(
      createProgresQueryOptions(h.client, {
        key: h.keys.profile(),
        tier: 'slow',
        fetch: () => h.client.getStudent(h.keys.uuid),
      }),
    ),
    h.queryClient.fetchQuery(
      createProgresQueryOptions(h.client, {
        key: h.keys.photo(),
        tier: 'slow',
        fetch: () => h.client.getStudentPhoto(h.keys.uuid),
      }),
    ),
    h.queryClient.fetchQuery(
      createProgresQueryOptions(h.client, {
        key: h.keys.enrollments(),
        tier: 'slow',
        fetch: () => h.client.getEnrollments(h.keys.uuid),
      }),
    ),
  ])
}

const accueil = async (h: Harness) => {
  await loadAccueil({
    client: h.client,
    uuid: h.keys.uuid,
    queryClient: h.queryClient as never,
    store: yearSelectionStore,
    session: 'live',
    locale: LOCALE,
  })
}

const inscriptions = async (h: Harness) => {
  await loadEnrollments({
    client: h.client,
    uuid: h.keys.uuid,
    queryClient: h.queryClient as never,
    store: yearSelectionStore,
    session: 'live',
    locale: LOCALE,
  })
}

const screens: readonly [string, (h: Harness) => Promise<void>][] = [
  ['Accueil', accueil],
  ['Mes inscriptions', inscriptions],
  ['Emploi du temps', timetable],
  ['Planning examens', examSchedule],
  ['Notes', grades],
  ['Détail note', grades],
  ['Relevé', releve],
  ['Quitus', quitus],
  ['Transport', transport],
  ['Hébergement', hebergement],
  ['Situation administrative (montée)', (h) => situation(h, false)],
  ['Situation administrative (4 segments ouverts)', (h) => situation(h, true)],
  ['Cartes', cartes],
  ['Profil', profil],
]

const duplicates = (calls: readonly Call[]) => {
  const counts = new Map<string, number>()
  for (const call of calls) counts.set(call.url, (counts.get(call.url) ?? 0) + 1)
  return [...counts].filter(([, count]) => count > 1).map(([url, count]) => `${url} ×${count}`)
}

const report = async (count: 1 | 3) => {
  const rows: { screen: string; requests: number; distinct: number; duplicates: string[] }[] = []
  for (const [name, run] of screens) {
    const h = await makeHarness(count)
    await run(h)
    rows.push({
      screen: name,
      requests: h.calls.length,
      distinct: new Set(h.calls.map((call) => call.url)).size,
      duplicates: duplicates(h.calls),
    })
  }

  const full = await makeHarness(count)
  const perScreen: { screen: string; requests: number }[] = []
  for (const [name, run] of screens) {
    const before = full.calls.length
    await run(full)
    perScreen.push({ screen: name, requests: full.calls.length - before })
  }
  const fullRequests = full.calls.length
  const fullDistinct = new Set(full.calls.map((call) => call.url)).size

  // The same refresh with Situation's four lazy segments left closed.
  const closed = await makeHarness(count)
  for (const [name, run] of screens) {
    if (name === 'Situation administrative (4 segments ouverts)') continue
    await run(closed)
  }
  const closedRequests = closed.calls.length
  const closedDistinct = new Set(closed.calls.map((call) => call.url)).size

  full.resetCalls()
  for (const [, run] of screens) await run(full)
  const warm = full.calls.length

  return {
    count,
    rows,
    perScreen,
    fullRequests,
    fullDistinct,
    closedRequests,
    closedDistinct,
    fullDuplicates: duplicates(full.calls),
    warm,
  }
}

describe('requests per refresh', () => {
  it('measures every query-backed screen for K = 1 and K = 3', async () => {
    const one = await report(1)
    const three = await report(3)
    for (const result of [one, three]) {
      console.log(
        `\nK=${result.count}: ${result.fullRequests} requests for a whole cold refresh, ${result.fullDistinct} distinct`,
      )
      for (const row of result.rows) {
        console.log(
          `  ${row.screen.padEnd(46)} ${String(row.requests).padStart(3)} requests, ${row.distinct} distinct${
            row.duplicates.length > 0 ? ` (duplicate: ${row.duplicates.join('; ')})` : ''
          }`,
        )
      }
      console.log(`  full refresh per screen: ${result.perScreen.map((r) => `${r.screen}=${r.requests}`).join(', ')}`)
      console.log(
        `  with Situation's lazy segments closed: ${result.closedRequests} requests / ${result.closedDistinct} distinct`,
      )
      console.log(`  warm start with a fresh cache: ${result.warm} requests`)
    }

    // `shouldRetryQuery`: a 4xx is sent once, a 5xx is tried a total of three times.
    for (const [status, expected] of [
      [400, 1],
      [500, 3],
    ] as const) {
      const calls: string[] = []
      const client = createProgresClient({
        baseUrls: { progres: '' },
        auth: cookieAuth(),
        store: memoryStore(identity),
        fetch: async (url) => {
          calls.push(url)
          return json({}, status)
        },
      })
      if ((await client.restore()) === null) throw new Error('fake session did not restore')
      await client.getCurrentYear().catch(() => undefined)
      console.log(`  a ${status} is sent ${calls.length} time(s) (expected ${expected})`)
      expect(calls.length).toBe(expected)
    }

    // The ticket's invariant: no duplicate upstream read within a refresh.
    expect(one.rows.find((row) => row.screen === 'Notes')?.duplicates).toEqual([])
    expect(one.fullRequests).toBe(one.fullDistinct)
    expect(three.fullRequests).toBe(three.fullDistinct)
    expect(one.closedRequests).toBe(18)
    expect(one.closedDistinct).toBe(18)
    expect(three.closedRequests).toBe(20)
    expect(three.closedDistinct).toBe(20)
    expect(one.warm).toBe(0)
    expect(three.warm).toBe(0)
  })
})
