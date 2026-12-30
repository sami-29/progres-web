/** @vitest-environment happy-dom */
import {
  UpstreamError,
  asAcademicYearId,
  asEnrollmentId,
  asEnrollmentUuid,
  asLevelId,
  asModuleId,
  asStudentUuid,
  type AcademicYear,
  type CcGrade,
  type Enrollment,
  type ExamGrade,
  type Period,
  type SessionIdentity,
} from '@progres/client'
import { formatDate, interpolate, messages } from '@progres/i18n'
import {
  createYearSelectionStore,
  YEAR_SELECTION_STORAGE_KEY,
  type KeyValueStore,
} from '@progres/hooks'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  GRADE_DETAIL_STATES,
  GradeDetail,
  moduleIdFromSearch,
  type GradeDetailClient,
  type GradeDetailProps,
} from './GradeDetail'

const UUID = asStudentUuid('3f0c8f0e-9b2a-4c1d-8f7e-2b6a5d4c3b1a')
const CURRENT = '2026-2027'
const PREVIOUS = '2025-2026'
/** Noon local time, so the dated banner reads the same in every timezone. */
const NOW = new Date(2026, 9, 27, 12, 0, 0).getTime()

const identity: SessionIdentity = {
  uuid: UUID,
  individualId: 1,
  establishmentId: 2,
  userId: 3,
  userName: 'Student',
  expiresAt: null,
}

const enrollment = (id: number, yearCode: string, level = 7): Enrollment => ({
  id: asEnrollmentId(id),
  uuid: asEnrollmentUuid(`enrollment-${id}`),
  yearCode,
  level: { fr: 'Licence 2', ar: 'ليسانس 2' },
  offer: { id: null, levelId: asLevelId(level) },
  program: {
    domain: { fr: 'Sciences', ar: 'العلوم' },
    field: { fr: 'Informatique', ar: 'الإعلام الآلي' },
    speciality: null,
  },
  institution: { fr: 'Université', ar: 'الجامعة' },
})

const current = enrollment(12, CURRENT)
const previous = enrollment(11, PREVIOUS)

const semester = (id: number, fr: string, ar: string): Period => ({
  id,
  rank: id,
  label: { fr, ar },
})

const first = semester(1, 'Semestre 1', 'السداسي 1')
const second = semester(2, 'Semestre 2', 'السداسي 2')

interface ExamFlags {
  coefficient?: number | null
  allowed?: boolean
  requested?: boolean
  opens?: string | null
  closes?: string | null
}

const examGrade = (
  moduleId: number,
  fr: string,
  period: Period | null,
  score: number | null = 14,
  flags: ExamFlags = {},
): ExamGrade => ({
  moduleId: asModuleId(moduleId),
  module: { fr, ar: null },
  period: period?.label ?? null,
  score,
  coefficient: flags.coefficient ?? 3,
  appeal: {
    allowed: flags.allowed ?? true,
    requested: flags.requested ?? false,
    granted: false,
    opens: flags.opens ?? null,
    closes: flags.closes ?? null,
  },
})

const ccGrade = (
  fr: string,
  period: Period | null,
  score: number | null = 12,
  flags: { absent?: boolean; allowed?: boolean; requested?: boolean } = {},
): CcGrade => ({
  module: { fr, ar: null },
  period: period?.label ?? null,
  score,
  absent: flags.absent ?? false,
  observation: null,
  appeal: {
    allowed: flags.allowed ?? true,
    requested: flags.requested ?? false,
    granted: false,
  },
})

const examGrades = [examGrade(9, 'Algorithmique', first, 14), examGrade(10, 'Bases de données', second, 8)]

const ccGrades = [ccGrade('Algorithmique', first, 12), ccGrade('Bases de données', second, 15)]

const gradesByEnrollment: Record<number, readonly ExamGrade[]> = {
  12: examGrades,
  11: [examGrade(20, 'Module 2025', first, 5)],
}

const ccByEnrollment: Record<number, readonly CcGrade[]> = {
  12: ccGrades,
  11: [],
}

const fakeClient = (overrides: Partial<GradeDetailClient> = {}): GradeDetailClient => ({
  restore: vi.fn(async () => identity),
  getEnrollments: vi.fn(async () => [current, previous]),
  getCurrentYear: vi.fn(
    async (): Promise<AcademicYear | null> => ({ id: asAcademicYearId(4), code: CURRENT }),
  ),
  getPeriods: vi.fn(async () => [first, second]),
  getExamGrades: vi.fn(async (diaId: number) => [...(gradesByEnrollment[diaId] ?? [])]),
  getCcGrades: vi.fn(async (diaId: number) => [...(ccByEnrollment[diaId] ?? [])]),
  appealExamGrade: vi.fn(async () => undefined),
  appealAssessmentGrade: vi.fn(async () => undefined),
  ...overrides,
})

const memoryStorage = (
  entries = new Map<string, string>(),
): KeyValueStore & { readonly entries: Map<string, string> } => ({
  entries,
  getItem: (key) => entries.get(key) ?? null,
  setItem: (key, value) => {
    entries.set(key, value)
  },
  removeItem: (key) => {
    entries.delete(key)
  },
})

const storedSelection = (diaId: number, yearCode: string): KeyValueStore =>
  memoryStorage(
    new Map([
      [YEAR_SELECTION_STORAGE_KEY, JSON.stringify({ uuid: UUID, diaId, yearCode })],
    ]),
  )

const copy = messages.fr

const renderDetail = (
  props: Partial<GradeDetailProps> = {},
  storage: KeyValueStore = memoryStorage(),
) => {
  const onLeave = vi.fn()
  const client = props.client ?? fakeClient()
  const result = render(
    <GradeDetail
      locale="fr"
      moduleId="9"
      client={client}
      store={createYearSelectionStore({ store: storage })}
      isOnline={() => true}
      now={() => NOW}
      signIn="/fr/connexion"
      {...props}
      onLeave={onLeave}
    />,
  )
  return { ...result, onLeave, client, storage }
}

const state = () => screen.getByRole('main').getAttribute('data-state')
const reached = (kind: string) => waitFor(() => expect(state()).toBe(kind))
const main = () => screen.getByRole('main')

const text = (selector: string): string | null =>
  main().querySelector(selector)?.textContent ?? null

afterEach(() => {
  cleanup()
  localStorage.clear()
  window.history.pushState({}, '', '/')
})

describe('the grade detail', () => {
  it('shows the exam note, the CC note, the coefficient and the period together', async () => {
    renderDetail()
    await reached('ready')

    expect(screen.getByRole('heading', { name: copy.gradeDetail.title })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Algorithmique' })).toBeTruthy()
    expect(text('[data-module-code]')).toBe('9')
    expect(text('[data-period]')).toBe('Semestre 1')
    expect(text('[data-exam-score]')).toContain('14')
    expect(text('[data-cc-score]')).toContain('12')
    expect(text('[data-coefficient]')).toBe('3')
    expect(main().querySelector('[data-exam-score]')?.getAttribute('dir')).toBe('ltr')
    expect(main().querySelector('[data-cc-score]')?.getAttribute('dir')).toBe('ltr')
  })

  it('sets the module and its marks on the field, with pass or fail in words for everyone', async () => {
    renderDetail({ moduleId: '10' })
    await reached('ready')

    const fiche = main().querySelector<HTMLElement>('.grade-fiche.guide-field-content')
    if (fiche === null) throw new Error('no fiche on the field')
    expect(within(fiche).getByRole('heading', { name: 'Bases de données' })).toBeTruthy()
    expect(text('[data-exam-score] .grade-word')?.trim()).toBe(copy.grades.fail)
    expect(text('[data-cc-score] .grade-word')?.trim()).toBe(copy.grades.pass)
  })

  it('writes each grade and the coefficient in the number format of the screen, with pass or fail', async () => {
    const decimals = fakeClient({
      getExamGrades: vi.fn(async () => [
        examGrade(9, 'Algorithmique', first, 8.5, { coefficient: 1.5 }),
      ]),
      getCcGrades: vi.fn(async () => [ccGrade('Algorithmique', first, 12.25)]),
    })
    const french = renderDetail({ client: decimals })
    await reached('ready')
    expect(text('[data-exam-score]')).toContain('8,5')
    expect(text('[data-exam-score]')).toContain(copy.grades.fail)
    expect(text('[data-cc-score]')).toContain('12,25')
    expect(text('[data-cc-score]')).toContain(copy.grades.pass)
    expect(text('[data-coefficient]')).toBe('1,5')
    french.unmount()

    renderDetail({ client: decimals, locale: 'ar' })
    await reached('ready')
    expect(text('[data-exam-score]')).toContain('8,5')
    expect(text('[data-exam-score]')).toContain(messages.ar.grades.fail)
    expect(text('[data-cc-score]')).toContain('12,25')
    expect(text('[data-cc-score]')).toContain(messages.ar.grades.pass)
    for (const selector of ['[data-exam-score]', '[data-cc-score]', '[data-coefficient]']) {
      expect(text(selector), selector).not.toMatch(/\d\.\d/)
    }
  })

  it('shows the continuous-assessment mark Notes joined to the module, however it is labelled', async () => {
    renderDetail({
      client: fakeClient({
        getExamGrades: vi.fn(async () => [examGrade(9, 'Théorie des langages -', first, 14)]),
        getCcGrades: vi.fn(async () => [ccGrade('THEORIE DES LANGAGES', first, 12)]),
      }),
    })
    await reached('ready')

    expect(text('[data-exam-score]')).toContain('14')
    expect(text('[data-cc-score]')).toContain('12')
  })

  it('keeps the marks of two same-named modules of different periods apart', async () => {
    renderDetail({
      client: fakeClient({
        getExamGrades: vi.fn(async () => [
          examGrade(9, 'Anglais', first, 14),
          examGrade(10, 'Anglais', second, 16),
        ]),
        getCcGrades: vi.fn(async () => [
          ccGrade('Anglais', first, 11),
          ccGrade('Anglais', second, 17),
        ]),
      }),
    })
    await reached('ready')

    expect(text('[data-exam-score]')).toContain('14')
    expect(text('[data-cc-score]')).toContain('11')
  })

  it("opens each period's own marks and appeal flags for one module sat in two periods", async () => {
    const client = fakeClient({
      getExamGrades: vi.fn(async () => [
        examGrade(9, 'Anglais', first, 14),
        examGrade(9, 'Anglais', second, 16, { requested: true }),
      ]),
      getCcGrades: vi.fn(async () => [ccGrade('Anglais', first, 11), ccGrade('Anglais', second, 17)]),
    })
    renderDetail({ client, moduleId: '9.semestre-2' })
    await reached('ready')

    expect(text('[data-exam-score]')).toContain('16')
    expect(text('[data-cc-score]')).toContain('17')
    expect(text('[data-period]')).toBe('Semestre 2')
    expect(main().querySelector('[data-appeal]')?.getAttribute('data-appeal')).toBe('filed')
    cleanup()

    renderDetail({ client, moduleId: '9.semestre-1' })
    await reached('ready')

    expect(text('[data-exam-score]')).toContain('14')
    expect(text('[data-cc-score]')).toContain('11')
    expect(text('[data-period]')).toBe('Semestre 1')
    expect(main().querySelector('[data-appeal]')?.getAttribute('data-appeal')).toBe('allowed')
  })

  it('shows every exam mark of the row it was opened from', async () => {
    renderDetail({
      client: fakeClient({
        getExamGrades: vi.fn(async () => [
          examGrade(9, 'Algorithmique', first, 8),
          examGrade(9, 'Algorithmique', first, 12),
        ]),
      }),
    })
    await reached('ready')

    expect(text('[data-exam-score]')).toContain('8')
    expect(text('[data-exam-score]')).toContain('12')
  })

  it('opens the module holding a continuous-assessment mark from its old cc-N link', async () => {
    renderDetail({
      moduleId: 'cc-2',
      client: fakeClient({
        getExamGrades: vi.fn(async () => []),
        getCcGrades: vi.fn(async () => [ccGrade('Génie logiciel', first, 9), ccGrade('Génie logiciel', first, 13)]),
      }),
    })
    await reached('ready')

    expect(screen.getByRole('heading', { name: 'Génie logiciel' })).toBeTruthy()
    expect(text('[data-cc-score]')).toContain('13')
  })

  it('says Absent, as Notes does, for an absent mark that has no score', async () => {
    renderDetail({
      client: fakeClient({
        getCcGrades: vi.fn(async () => [ccGrade('Algorithmique', first, null, { absent: true })]),
      }),
    })
    await reached('ready')

    expect(text('[data-cc-score]')).toBe(copy.gradeDetail.absent)
  })

  it('resolves a cold deep link by refetching the notes reads itself', async () => {
    const client = fakeClient()
    renderDetail({ client, moduleId: '10' })
    await reached('ready')

    expect(client.restore).toHaveBeenCalledTimes(1)
    expect(client.getEnrollments).toHaveBeenCalledTimes(1)
    expect(client.getCurrentYear).toHaveBeenCalledTimes(1)
    expect(client.getPeriods).toHaveBeenCalledWith(7)
    expect(client.getExamGrades).toHaveBeenCalledWith(12, [first, second])
    expect(client.getCcGrades).toHaveBeenCalledWith(12)
    expect(screen.getByRole('heading', { name: 'Bases de données' })).toBeTruthy()
    expect(text('[data-module-code]')).toBe('10')
  })

  it('reads the module from the query of the address the shell was served for', async () => {
    window.history.pushState({}, '', '/fr/notes-detail?module=10')
    renderDetail({ moduleId: undefined })
    await reached('ready')

    expect(text('[data-module-code]')).toBe('10')
    expect(screen.getByRole('heading', { name: 'Bases de données' })).toBeTruthy()
    expect(screen.getByRole('link', { name: copy.gradeDetail.back }).getAttribute('href')).toBe(
      '/fr/notes',
    )
  })

  it('shows the missing-module state when the address has no module', async () => {
    window.history.pushState({}, '', '/fr/notes-detail')
    renderDetail({ moduleId: undefined })
    await reached('empty')

    expect(screen.getByText(copy.gradeDetail.empty)).toBeTruthy()
    expect(screen.getByRole('link', { name: copy.gradeDetail.back }).getAttribute('href')).toBe(
      '/fr/notes',
    )
  })

  it('reads the module query value, decoded, and nothing else', () => {
    expect(moduleIdFromSearch('?module=12')).toBe('12')
    expect(moduleIdFromSearch('?x=1&module=abc%20def')).toBe('abc def')
    expect(moduleIdFromSearch('?module=cc-1')).toBe('cc-1')
    expect(moduleIdFromSearch('?module=')).toBe('')
    expect(moduleIdFromSearch('?other=12')).toBe('')
    expect(moduleIdFromSearch('')).toBe('')
  })

  it('links back to the notes list', async () => {
    renderDetail()
    await reached('ready')

    expect(screen.getByRole('link', { name: copy.gradeDetail.back }).getAttribute('href')).toBe(
      '/fr/notes',
    )
  })

  it('says the module is missing, with no retry, when the read has no such row', async () => {
    renderDetail({ moduleId: '404' })
    await reached('empty')

    expect(screen.getByText(copy.gradeDetail.empty)).toBeTruthy()
    expect(screen.queryByRole('button', { name: copy.state.retry })).toBeNull()
    expect(main().querySelector('[data-appeal]')).toBeNull()
  })

  it('shows a skeleton matching the fiche while the grades are in flight', async () => {
    const pending = vi.fn<GradeDetailClient['getExamGrades']>(
      () => new Promise<ExamGrade[]>(() => undefined),
    )
    const { container } = renderDetail({ client: fakeClient({ getExamGrades: pending }) })

    // The boot frame paints first; the screen's own skeleton follows once its read is in flight.
    await waitFor(() => expect(pending).toHaveBeenCalled())
    expect(state()).toBe('loading')
    expect(container.querySelectorAll('[data-placeholder]').length).toBeGreaterThan(0)
    // The year and the way back, the field, then the appeal sheet: the finished page's shape.
    expect(container.querySelectorAll('.grade-toolbar .screen-skeleton-bar')).toHaveLength(2)
    expect(container.querySelector('.guide-skeleton-field + .screen-loading')).not.toBeNull()
    expect(screen.queryByText(copy.state.loading)).toBeNull()
  })

  it('names a plain cause and reads again when the student asks', async () => {
    const getExamGrades = vi
      .fn<GradeDetailClient['getExamGrades']>()
      .mockRejectedValueOnce(new Error('503 from upstream'))
      .mockResolvedValueOnce(examGrades)
    renderDetail({ client: fakeClient({ getExamGrades }) })

    await reached('error')
    expect(screen.getByRole('alert').textContent).toBe(copy.gradeDetail.errorDetail)
    expect(main().textContent).not.toContain('503')

    fireEvent.click(screen.getByRole('button', { name: copy.state.retry }))

    await reached('ready')
    expect(getExamGrades).toHaveBeenCalledTimes(2)
  })

  it('renders the cached state with the date its data was fetched', async () => {
    renderDetail({ isOnline: () => false })
    await reached('cached')

    expect(screen.getByRole('status').classList.contains('guide-cached')).toBe(true)
    expect(screen.getByRole('status').textContent).toContain(
      interpolate(copy.banner.offline, {
        date: formatDate('fr', NOW),
      }),
    )
    expect(text('[data-exam-score]')).toContain('14')
  })

  it('keeps the fiche and stays cached when a refetch fails over data', async () => {
    const getExamGrades = vi
      .fn<GradeDetailClient['getExamGrades']>()
      .mockResolvedValueOnce(examGrades)
      .mockRejectedValueOnce(new Error('offline'))
    renderDetail({ client: fakeClient({ getExamGrades }) })
    await reached('ready')

    fireEvent(window, new Event('focus'))

    await reached('cached')
    expect(text('[data-exam-score]')).toContain('14')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows a past year’s module under the picker, files no appeal and says nothing about read-only', async () => {
    const { client } = renderDetail({ moduleId: '20' }, storedSelection(11, PREVIOUS))

    await reached('gated')
    expect(screen.getByRole('button', { name: copy.yearSelector.label }).textContent).toContain(PREVIOUS)
    expect(main().textContent).not.toContain('Lecture seule')
    expect(screen.queryByRole('button', { name: 'Revenir à l’année en cours' })).toBeNull()
    expect(screen.getByRole('heading', { name: 'Module 2025' })).toBeTruthy()
    expect(text('[data-exam-score]')).toContain('5')
    expect(client.getExamGrades).toHaveBeenCalledWith(11, [first, second])
  })

  it('declares every state it can render, and the state the contract names', async () => {
    renderDetail()
    await reached('ready')

    expect(GRADE_DETAIL_STATES).toEqual(['loading', 'empty', 'error', 'cached', 'ready', 'gated'])
    expect(main().getAttribute('data-states')).toBe(GRADE_DETAIL_STATES.join(' '))
  })

  it('words the screen from the catalogue of its locale', async () => {
    renderDetail({ locale: 'ar' })
    await reached('ready')

    expect(
      screen.getByRole('heading', { name: messages.ar.gradeDetail.title }),
    ).toBeTruthy()
    expect(screen.getAllByText(messages.ar.gradeDetail.exam).length).toBeGreaterThan(0)
    expect(screen.getAllByText(messages.ar.gradeDetail.controleContinu).length).toBeGreaterThan(0)
  })
})

describe('the appeal block', () => {
  const write = () => messages.fr.appealWrite
  const reasonChoices = () =>
    within(screen.getByRole('group', { name: copy.gradeDetail.reasonLabel })).getAllByRole('radio')
  const targetChoices = () =>
    within(screen.getByRole('group', { name: write().targetLabel })).getAllByRole('radio')
  const action = () => screen.getByRole('button', { name: copy.gradeDetail.appealAction })
  const confirm = () => screen.getByRole('button', { name: copy.gradeDetail.confirmAction })
  const pick = (label: string) => fireEvent.click(screen.getByLabelText(label))
  const card = () => main().querySelector('[data-appeal]')?.getAttribute('data-appeal')

  const openConfirm = (reason = copy.gradeDetail.reasons.markingError) => {
    pick(reason)
    fireEvent.click(action())
  }

  it('offers two localised reasons whose wire value stays the French label', async () => {
    renderDetail()
    await reached('ready')

    expect(reasonChoices().map((radio) => (radio as HTMLInputElement).value)).toEqual([
      "Absence de la note de l'examen",
      'erreur de notation',
    ])
    expect(screen.getByLabelText(copy.gradeDetail.reasons.missingExam)).toBeTruthy()
    expect(screen.getByLabelText(copy.gradeDetail.reasons.markingError)).toBeTruthy()
  })

  it('keeps the send control disabled with its reason until a motive is chosen', async () => {
    renderDetail()
    await reached('ready')

    expect((action() as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(copy.gradeDetail.chooseReason)).toBeTruthy()

    pick(copy.gradeDetail.reasons.markingError)
    expect((action() as HTMLButtonElement).disabled).toBe(false)
  })

  it('asks for confirmation in the module and grade it applies to, and sends nothing before it', async () => {
    const { client } = renderDetail()
    await reached('ready')

    openConfirm()

    expect(
      screen.getByText(
        interpolate(write().confirmBody, {
          module: 'Algorithmique',
          grade: copy.gradeDetail.exam,
          reason: copy.gradeDetail.reasons.markingError,
        }),
      ),
    ).toBeTruthy()
    expect(client.appealExamGrade).not.toHaveBeenCalled()

    fireEvent.click(confirm())

    await waitFor(() => expect(client.appealExamGrade).toHaveBeenCalledTimes(1))
    expect(client.appealExamGrade).toHaveBeenCalledWith(12, asModuleId(9), 'erreur de notation')
  })

  it('files the appeal for the continuous-assessment grade when that grade is chosen', async () => {
    const { client } = renderDetail()
    await reached('ready')

    expect(targetChoices().map((radio) => (radio as HTMLInputElement).value)).toEqual([
      'exam',
      'cc',
    ])
    pick(copy.gradeDetail.controleContinu)
    openConfirm(copy.gradeDetail.reasons.missingExam)

    expect(
      screen.getByText(
        interpolate(write().confirmBody, {
          module: 'Algorithmique',
          grade: copy.gradeDetail.controleContinu,
          reason: copy.gradeDetail.reasons.missingExam,
        }),
      ),
    ).toBeTruthy()

    fireEvent.click(confirm())

    await waitFor(() => expect(client.appealAssessmentGrade).toHaveBeenCalledTimes(1))
    expect(client.appealAssessmentGrade).toHaveBeenCalledWith(
      12,
      asModuleId(9),
      "Absence de la note de l'examen",
    )
    expect(client.appealExamGrade).not.toHaveBeenCalled()
  })

  it('sends once however many times the student presses confirm', async () => {
    const { client } = renderDetail({
      client: fakeClient({ appealExamGrade: vi.fn(() => new Promise<void>(() => undefined)) }),
    })
    await reached('ready')

    openConfirm()
    const button = confirm()
    fireEvent.click(button)
    fireEvent.click(button)

    expect(client.appealExamGrade).toHaveBeenCalledTimes(1)
  })

  it('shows the app\'s own confirmation after a 2xx and disables the action', async () => {
    const { client } = renderDetail()
    await reached('ready')

    openConfirm()
    fireEvent.click(confirm())

    await waitFor(() => expect(card()).toBe('sent'))
    expect(client.appealExamGrade).toHaveBeenCalledTimes(1)
    expect(screen.getByText(write().sent)).toBeTruthy()
    expect(screen.queryByRole('button', { name: copy.gradeDetail.appealAction })).toBeNull()
    expect(screen.queryByRole('button', { name: copy.gradeDetail.confirmAction })).toBeNull()
  })

  it('reports a network failure as Unconfirmed, warns about a second appeal, and sends nothing else', async () => {
    const { client } = renderDetail({
      client: fakeClient({
        appealExamGrade: vi.fn(async () => {
          throw new UpstreamError(null)
        }),
      }),
    })
    await reached('ready')

    openConfirm()
    fireEvent.click(confirm())

    await waitFor(() => expect(card()).toBe('unconfirmed'))
    expect(screen.getByText(write().unconfirmed)).toBeTruthy()
    expect(screen.getByText(write().unconfirmedWarning)).toBeTruthy()
    expect(client.appealExamGrade).toHaveBeenCalledTimes(1)

    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(client.appealExamGrade).toHaveBeenCalledTimes(1)
  })

  it('reports a 5xx as Unconfirmed without a second request', async () => {
    const { client } = renderDetail({
      client: fakeClient({
        appealAssessmentGrade: vi.fn(async () => {
          throw new UpstreamError(500)
        }),
      }),
    })
    await reached('ready')

    pick(copy.gradeDetail.controleContinu)
    openConfirm()
    fireEvent.click(confirm())

    await waitFor(() => expect(card()).toBe('unconfirmed'))
    expect(screen.getByText(write().unconfirmedWarning)).toBeTruthy()
    expect(client.appealAssessmentGrade).toHaveBeenCalledTimes(1)
    expect(client.appealExamGrade).not.toHaveBeenCalled()
  })

  it('disables the action with its reason when offline, and queues nothing', async () => {
    const { client } = renderDetail({ isOnline: () => false })
    await reached('cached')

    expect(card()).toBe('allowed')
    const button = action()
    expect((button as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(write().offline)).toBeTruthy()

    fireEvent.click(button)
    expect(client.appealExamGrade).not.toHaveBeenCalled()

    fireEvent(window, new Event('online'))
    await waitFor(() => expect(client.getExamGrades).toHaveBeenCalledTimes(2))
    expect(client.appealExamGrade).not.toHaveBeenCalled()
  })

  it('disables the action with its reason over a screen that stayed Cached after a failed refetch', async () => {
    const getExamGrades = vi
      .fn<GradeDetailClient['getExamGrades']>()
      .mockResolvedValueOnce(examGrades)
      .mockRejectedValueOnce(new Error('offline'))
    const { client } = renderDetail({ client: fakeClient({ getExamGrades }) })
    await reached('ready')

    fireEvent(window, new Event('focus'))
    await reached('cached')

    const button = action()
    expect((button as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(write().notLive)).toBeTruthy()
    fireEvent.click(button)
    expect(client.appealExamGrade).not.toHaveBeenCalled()
  })

  it('keeps the local appeal-sent marker until a refetch supplies recoursDemande', async () => {
    const filed = examGrades.map((row) => ({
      ...row,
      appeal: { ...row.appeal, requested: true },
    }))
    const getExamGrades = vi
      .fn<GradeDetailClient['getExamGrades']>()
      .mockResolvedValueOnce(examGrades)
      .mockResolvedValueOnce(examGrades)
      .mockResolvedValueOnce(filed)
    renderDetail({ client: fakeClient({ getExamGrades }) })
    await reached('ready')

    openConfirm()
    fireEvent.click(confirm())
    await waitFor(() => expect(card()).toBe('sent'))

    fireEvent(window, new Event('focus'))
    await waitFor(() => expect(getExamGrades).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(card()).toBe('sent'))

    fireEvent(window, new Event('focus'))
    await waitFor(() => expect(getExamGrades).toHaveBeenCalledTimes(3))
    await waitFor(() => expect(card()).toBe('filed'))
    expect(screen.getByText(copy.gradeDetail.filed)).toBeTruthy()
  })

  it('disables the write with its reason when the module has no id to address', async () => {
    const { client } = renderDetail({
      moduleId: 'cc-1',
      client: fakeClient({
        getExamGrades: vi.fn(async () => []),
        getCcGrades: vi.fn(async () => [ccGrade('Microéconomie', first, 10)]),
      }),
    })
    await reached('ready')

    expect(card()).toBe('allowed')
    expect((action() as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(write().noModule)).toBeTruthy()
    fireEvent.click(action())
    expect(client.appealAssessmentGrade).not.toHaveBeenCalled()
  })

  it('gates a module MESRS does not open to appeals, with no action', async () => {
    renderDetail({
      client: fakeClient({
        getExamGrades: vi.fn(async () => [
          examGrade(9, 'Algorithmique', first, 14, { allowed: false }),
        ]),
        getCcGrades: vi.fn(async () => [ccGrade('Algorithmique', first, 12, { allowed: false })]),
      }),
    })
    await reached('ready')

    expect(card()).toBe('not-allowed')
    expect(screen.getByText(copy.gradeDetail.notAllowed)).toBeTruthy()
    expect(screen.queryAllByRole('radio')).toHaveLength(0)
    expect(screen.queryByRole('button', { name: copy.gradeDetail.appealAction })).toBeNull()
  })

  it('gates a closed window when the deposit dates are present and past', async () => {
    renderDetail({
      client: fakeClient({
        getExamGrades: vi.fn(async () => [
          examGrade(9, 'Algorithmique', first, 14, {
            opens: '2026-09-01',
            closes: '2026-10-20',
          }),
        ]),
      }),
    })
    await reached('ready')

    expect(card()).toBe('closed')
    expect(screen.getByText(copy.gradeDetail.windowClosed)).toBeTruthy()
    // The deadline is written as a date a student reads, never as the wire's ISO string.
    expect(screen.getByText(/1 septembre 2026/)).toBeTruthy()
    expect(screen.getByText(/20 octobre 2026/)).toBeTruthy()
    expect(screen.queryAllByRole('radio')).toHaveLength(0)
  })

  it('never lets the deposit dates decide the gate', async () => {
    renderDetail({
      client: fakeClient({
        getExamGrades: vi.fn(async () => [
          examGrade(9, 'Algorithmique', first, 14, {
            allowed: false,
            opens: '2026-09-01',
            closes: '2026-10-20',
          }),
        ]),
        getCcGrades: vi.fn(async () => [ccGrade('Algorithmique', first, 12, { allowed: false })]),
      }),
    })
    await reached('ready')

    expect(card()).toBe('not-allowed')
    expect(screen.queryByText(copy.gradeDetail.windowClosed)).toBeNull()
  })

  it('shows an open window while the appeal is allowed', async () => {
    renderDetail({
      client: fakeClient({
        getExamGrades: vi.fn(async () => [
          examGrade(9, 'Algorithmique', first, 14, {
            opens: '2026-10-01',
            closes: '2026-12-31',
          }),
        ]),
      }),
    })
    await reached('ready')

    expect(card()).toBe('allowed')
    expect(screen.getByText(/31 décembre 2026/)).toBeTruthy()
    expect(reasonChoices()).toHaveLength(2)
  })

  it('shows an appeal already on file, with no action', async () => {
    renderDetail({
      client: fakeClient({
        getExamGrades: vi.fn(async () => [
          examGrade(9, 'Algorithmique', first, 14, { requested: true }),
        ]),
      }),
    })
    await reached('ready')

    expect(card()).toBe('filed')
    expect(screen.getByText(copy.gradeDetail.filed)).toBeTruthy()
    expect(screen.queryAllByRole('radio')).toHaveLength(0)
    expect(screen.queryByRole('button', { name: copy.gradeDetail.appealAction })).toBeNull()
  })

  it('shows the shared appeal card once for the module, never per row', async () => {
    renderDetail()
    await reached('ready')

    expect(main().querySelectorAll('[data-appeal]')).toHaveLength(1)
    expect(
      within(main()).getAllByRole('heading', { name: copy.gradeDetail.appealTitle }),
    ).toHaveLength(1)
  })
})
