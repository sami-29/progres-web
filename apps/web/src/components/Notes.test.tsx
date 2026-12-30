/** @vitest-environment happy-dom */
import {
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
  type PeriodReport,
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
import { moduleColour } from './moduleColour'
import { NOTES_STATES, Notes, type NotesClient, type NotesProps } from './Notes'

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

const examGrade = (
  moduleId: number,
  fr: string,
  period: Period | null,
  score: number | null = 12,
): ExamGrade => ({
  moduleId: asModuleId(moduleId),
  module: { fr, ar: null },
  period: period?.label ?? null,
  score,
  coefficient: null,
  appeal: { allowed: true, requested: false, granted: false, opens: null, closes: null },
})

const ccGrade = (
  fr: string,
  period: Period | null,
  score: number | null = 10,
  absent = false,
): CcGrade => ({
  module: { fr, ar: null },
  period: period?.label ?? null,
  score,
  absent,
  observation: null,
  appeal: { allowed: true, requested: false, granted: false },
})

const examGrades = [
  examGrade(9, 'Algorithmique', first, 14),
  examGrade(10, 'Bases de données', second, 8),
]

const ccGrades = [ccGrade('Algorithmique', first, 12), ccGrade('Bases de données', second, 15)]

const gradesByEnrollment: Record<number, readonly ExamGrade[]> = {
  12: examGrades,
  11: [examGrade(20, 'Module 2025', first, 5)],
}

const ccByEnrollment: Record<number, readonly CcGrade[]> = {
  12: ccGrades,
  11: [],
}

const fakeClient = (overrides: Partial<NotesClient> = {}): NotesClient => ({
  restore: vi.fn(async () => identity),
  getEnrollments: vi.fn(async () => [current, previous]),
  getCurrentYear: vi.fn(
    async (): Promise<AcademicYear | null> => ({ id: asAcademicYearId(4), code: CURRENT }),
  ),
  getPeriods: vi.fn(async () => [first, second]),
  getExamGrades: vi.fn(async (diaId: number) => [...(gradesByEnrollment[diaId] ?? [])]),
  getCcGrades: vi.fn(async (diaId: number) => [...(ccByEnrollment[diaId] ?? [])]),
  listPeriodReports: vi.fn(async () => []),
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

const renderNotes = (
  props: Partial<NotesProps> = {},
  storage: KeyValueStore = memoryStorage(),
) => {
  const onLeave = vi.fn()
  const client = props.client ?? fakeClient()
  const result = render(
    <Notes
      locale="fr"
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

const rows = () => [...screen.getByRole('main').querySelectorAll('li[data-module]')]

const rowModule = (row: Element | undefined) => row?.getAttribute('data-module')

/** What a row says under one of its mark labels, as a screen reader reads it. */
const markOf = (row: Element | undefined, label: string): string | null => {
  const term = [...(row?.querySelectorAll('[data-mark] > :first-child') ?? [])].find(
    (candidate) => candidate.textContent === label,
  )
  return term?.parentElement?.textContent?.slice(label.length).replace(/\s+/g, ' ').trim() ?? null
}

const periodPicker = () => screen.queryByRole('combobox', { name: copy.notes.period })

afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe('the notes list', () => {
  const report = (period: Period, average: number | null): PeriodReport => ({
    period: period.label,
    level: { fr: 'Licence 2', ar: 'ليسانس 2' },
    average,
    creditsEarned: null,
    units: [],
  })

  it('sets the semester average on the field in the ink block, its verdict in words', async () => {
    const listPeriodReports = vi.fn(async () => [report(first, 8.25)])
    const { container } = renderNotes({ client: fakeClient({ listPeriodReports }) })
    await reached('ready')

    const block = container.querySelector('.guide-average') as HTMLElement
    expect(block.classList.contains('guide-field-content')).toBe(true)
    expect(block.getAttribute('data-result')).toBe('fail')
    expect(block.querySelector('.average-figure bdi')?.textContent).toContain('8,25')
    const verdict = block.querySelector('.average-verdict')
    expect(verdict?.textContent).toBe(copy.grades.fail)
    expect(verdict?.getAttribute('data-tone')).toBe('fail')
    // The field leads the page: the block sits above the rows, and adds no heading or landmark.
    const list = container.querySelector('li[data-module]')?.parentElement as Node
    expect(block.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getAllByRole('heading')).toHaveLength(1)
    expect(screen.queryByRole('region')).toBeNull()
  })

  it('writes every verdict in words beside its tinted mark, on ruled rows', async () => {
    const units = [
      {
        unit: { fr: 'UE 1', ar: null },
        nature: { fr: 'Fondamentale', ar: null },
        average: null,
        credits: null,
        creditsEarned: null,
        modules: [{ module: { fr: 'Algorithmique', ar: null }, average: 9, coefficient: 1, credits: null }],
      },
    ]
    renderNotes({
      client: fakeClient({
        getPeriods: vi.fn(async () => [first]),
        listPeriodReports: vi.fn(async () => [{ ...report(first, 12), units }]),
      }),
    })
    await reached('ready')

    const list = rows()[0]?.parentElement
    expect(list?.classList.contains('guide-sheet')).toBe(true)
    expect(list?.classList.contains('guide-ruled')).toBe(true)
    const [algorithms] = rows()
    const results = [...(algorithms?.querySelectorAll('[data-result]') ?? [])]
    expect(results.map((entry) => entry.getAttribute('data-result'))).toEqual(['fail', 'pass', 'pass'])
    for (const entry of results) {
      expect(entry.querySelector('.sr-only')).toBeNull()
      expect(entry.querySelector('.grade-word')?.textContent?.trim()).toBe(
        entry.getAttribute('data-result') === 'pass' ? copy.grades.pass : copy.grades.fail,
      )
    }
  })

  it('reserves the field and the rows during the first grades read', async () => {
    const pending = vi.fn<NotesClient['getExamGrades']>(
      () => new Promise<ExamGrade[]>(() => undefined),
    )
    const { container } = renderNotes({ client: fakeClient({ getExamGrades: pending }) })
    await waitFor(() => expect(pending).toHaveBeenCalled())

    expect(container.querySelector('.guide-skeleton-field')?.getAttribute('aria-hidden')).toBe('true')
    expect(container.querySelectorAll('li[data-placeholder]').length).toBeGreaterThan(0)
  })

  it('names the two mark columns once, above the rows, and no longer on every row', async () => {
    renderNotes()
    await reached('ready')

    const header = screen.getByRole('main').querySelector('li.notes-columns')
    expect(header?.getAttribute('aria-hidden')).toBe('true')
    expect(header?.textContent).toBe(`${copy.gradeDetail.exam}${copy.notes.controleContinu}`)
    // Each row's own label stays for assistive technology only.
    for (const row of rows()) {
      for (const label of row.querySelectorAll('[data-mark] > :first-child')) {
        expect(label.classList.contains('sr-only')).toBe(true)
      }
    }
  })

  it('shows the official average of the period on screen, and follows the period picker', async () => {
    const listPeriodReports = vi.fn(async () => [report(first, 13.25), report(second, 11.5)])
    renderNotes({ client: fakeClient({ listPeriodReports }) })
    await reached('ready')

    const average = () => screen.getByRole('main').querySelector('.notes-average')?.textContent
    expect(average()).toContain(copy.notes.average)
    expect(average()).toContain('13,25')

    fireEvent.change(screen.getByRole('combobox', { name: copy.notes.period }), {
      target: { value: String(second.id) },
    })
    await waitFor(() => expect(average()).toContain('11,5'))
    expect(listPeriodReports).toHaveBeenCalledTimes(1)
  })

  it('shows no average line when MESRS gave none or the read fails', async () => {
    renderNotes({ client: fakeClient({ listPeriodReports: vi.fn(async () => [report(first, null)]) }) })
    await reached('ready')
    expect(screen.getByRole('main').querySelector('.notes-average')).toBeNull()
    cleanup()

    renderNotes({
      client: fakeClient({ listPeriodReports: vi.fn(async () => Promise.reject(new Error('503'))) }),
    })
    await reached('ready')
    expect(screen.getByRole('main').querySelector('.notes-average')).toBeNull()
    expect(rows().length).toBeGreaterThan(0)
  })

  it('keeps the average on screen when a later refetch of it fails', async () => {
    const listPeriodReports = vi
      .fn<NotesClient['listPeriodReports']>()
      .mockResolvedValueOnce([report(first, 13.25)])
      .mockRejectedValue(new Error('503'))
    const getExamGrades = vi.fn(async (diaId: number) => [...(gradesByEnrollment[diaId] ?? [])])
    renderNotes({ client: fakeClient({ listPeriodReports, getExamGrades }) })
    await reached('ready')
    const average = () => screen.getByRole('main').querySelector('.notes-average')?.textContent
    expect(average()).toContain('13,25')

    fireEvent.focus(window)
    await waitFor(() => expect(listPeriodReports).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(getExamGrades).toHaveBeenCalledTimes(2))
    await reached('ready')
    expect(average()).toContain('13,25')
  })

  /** A read the test answers by hand, so two reads can resolve in either order. */
  const held = <T,>() => {
    let answer: (value: T) => void = () => undefined
    const promise = new Promise<T>((resolve) => {
      answer = resolve
    })
    return { promise, answer }
  }

  it('keeps the newest average when an older refetch of the same year answers last', async () => {
    const slow = held<PeriodReport[]>()
    const listPeriodReports = vi
      .fn<NotesClient['listPeriodReports']>()
      .mockResolvedValueOnce([report(first, 8.25)])
      .mockReturnValueOnce(slow.promise)
      .mockResolvedValueOnce([report(first, 12.5)])
      .mockRejectedValue(new Error('503'))
    const getExamGrades = vi.fn(async (diaId: number) => [...(gradesByEnrollment[diaId] ?? [])])
    renderNotes({ client: fakeClient({ listPeriodReports, getExamGrades }) })
    await reached('ready')
    const average = () => screen.getByRole('main').querySelector('.notes-average')?.textContent
    expect(average()).toContain('8,25')

    fireEvent.focus(window)
    await waitFor(() => expect(listPeriodReports).toHaveBeenCalledTimes(2))
    fireEvent.focus(window)
    await waitFor(() => expect(average()).toContain('12,5'))

    // The older read answers after the newer one: it must change nothing.
    slow.answer([report(first, 10.75)])
    await slow.promise
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(average()).toContain('12,5')

    // A failed refetch falls back on what the newest read held.
    fireEvent.focus(window)
    await waitFor(() => expect(listPeriodReports).toHaveBeenCalledTimes(4))
    await waitFor(() => expect(getExamGrades).toHaveBeenCalledTimes(4))
    await reached('ready')
    expect(average()).toContain('12,5')
  })

  it('keeps the year switched to when a read of the year left behind answers after it', async () => {
    const slow = held<PeriodReport[]>()
    const listPeriodReports = vi
      .fn<NotesClient['listPeriodReports']>()
      .mockResolvedValueOnce([report(first, 13.25)])
      .mockReturnValueOnce(slow.promise)
      .mockResolvedValueOnce([report(first, 15.5)])
      .mockRejectedValue(new Error('503'))
    renderNotes({ client: fakeClient({ listPeriodReports }) })
    await reached('ready')
    const average = () => screen.getByRole('main').querySelector('.notes-average')?.textContent
    expect(average()).toContain('13,25')

    // A refetch of the current year is still in flight when the student moves to the last one.
    fireEvent.focus(window)
    await waitFor(() => expect(listPeriodReports).toHaveBeenCalledTimes(2))
    fireEvent.click(screen.getByRole('button', { name: copy.yearSelector.label }))
    fireEvent.click(screen.getAllByRole('option')[1] as HTMLElement)
    await waitFor(() => expect(rows().map(rowModule)).toEqual(['20']))
    expect(average()).toContain('15,5')

    slow.answer([report(first, 13.25)])
    await slow.promise
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(rows().map(rowModule)).toEqual(['20'])
    expect(average()).toContain('15,5')

    // The last year's own refetch fails: it keeps the average it showed, not none.
    fireEvent.focus(window)
    await waitFor(() => expect(listPeriodReports).toHaveBeenCalledTimes(4))
    await waitFor(() => expect(state()).not.toBe('loading'))
    expect(rows().map(rowModule)).toEqual(['20'])
    expect(average()).toContain('15,5')
  })

  it('sends the student back to sign in when the session ends on this screen', async () => {
    let ended: ((value: SessionIdentity) => void) | null = null
    const sessionClient = {
      ...fakeClient(),
      endSession: vi.fn(async () => undefined),
      onSessionEnded: (listener: (value: SessionIdentity) => void) => {
        ended = listener
        return () => undefined
      },
    }
    const { onLeave } = renderNotes({ client: sessionClient as NotesClient })
    await reached('ready')

    const end = ended as ((value: SessionIdentity) => void) | null
    end?.(identity)
    await waitFor(() => expect(onLeave).toHaveBeenCalledWith('/fr/connexion?ended=1'))
  })

  it('renders one row per module, with the exam and continuous-assessment marks in it', async () => {
    renderNotes({ client: fakeClient({ getPeriods: vi.fn(async () => [first]) }) })
    await reached('ready')

    expect(screen.getByRole('heading', { name: copy.notes.title })).toBeTruthy()
    expect(rows().map(rowModule)).toEqual(['9', '10'])
    expect(screen.getAllByText('Algorithmique')).toHaveLength(1)
    expect(screen.getAllByText('Bases de données')).toHaveLength(1)
    const [algorithms, databases] = rows()
    expect(markOf(algorithms, copy.gradeDetail.exam)).toBe('14 / 20 Validé')
    expect(markOf(algorithms, copy.notes.controleContinu)).toBe('12 / 20 Validé')
    expect(markOf(databases, copy.gradeDetail.exam)).toBe('8 / 20 Non validé')
    expect(markOf(databases, copy.notes.controleContinu)).toBe('15 / 20 Validé')
  })

  it('makes each row one link to its grade detail, named by the module and both marks', async () => {
    renderNotes({ client: fakeClient({ getPeriods: vi.fn(async () => [first]) }) })
    await reached('ready')

    for (const row of rows()) expect(within(row as HTMLElement).getAllByRole('link')).toHaveLength(1)
    const algorithms = screen.getByRole('link', {
      name: 'Algorithmique Examen 14 / 20 Validé Contrôle continu 12 / 20 Validé',
    })
    const databases = screen.getByRole('link', {
      name: 'Bases de données Examen 8 / 20 Non validé Contrôle continu 15 / 20 Validé',
    })
    expect(algorithms.getAttribute('href')).toBe('/fr/notes-detail?module=9')
    expect(databases.getAttribute('href')).toBe('/fr/notes-detail?module=10')
    // The whole row is the link: nothing of the module sits outside it.
    expect(rows().map((row) => row.textContent)).toEqual([
      algorithms.textContent,
      databases.textContent,
    ])
  })

  it("links each period of a module sat in two periods to that period's own marks", async () => {
    renderNotes({
      client: fakeClient({
        getExamGrades: vi.fn(async () => [
          examGrade(9, 'Anglais', first, 14),
          examGrade(9, 'Anglais', second, 16),
        ]),
        getCcGrades: vi.fn(async () => [ccGrade('Anglais', first, 11), ccGrade('Anglais', second, 17)]),
      }),
    })
    await reached('ready')

    const link = () => screen.getByRole('link', { name: /^Anglais/ })
    expect(link().getAttribute('href')).toBe('/fr/notes-detail?module=9.semestre-1')
    expect(link().textContent).toContain('14')
    fireEvent.change(periodPicker() as HTMLElement, { target: { value: '2' } })
    expect(link().getAttribute('href')).toBe('/fr/notes-detail?module=9.semestre-2')
    expect(link().textContent).toContain('16')
  })

  it('says Non noté quietly for the mark a module lacks, in whichever list it is missing', async () => {
    renderNotes({
      client: fakeClient({
        getPeriods: vi.fn(async () => [first]),
        getExamGrades: vi.fn(async () => [
          examGrade(9, 'Algorithmique', first, 14),
          examGrade(10, 'Bases de données', first, null),
          examGrade(11, 'Réseaux', first, 11),
        ]),
        getCcGrades: vi.fn(async () => [
          ccGrade('Bases de données', first, 13),
          ccGrade('Génie logiciel', first, 9),
          ccGrade('Réseaux', first, null, true),
        ]),
      }),
    })
    await reached('ready')

    // Modules in one list only still get their row; the CC-only one is keyed by its position.
    expect(rows().map(rowModule)).toEqual(['9', '10', '11', 'cc-2'])
    const [examOnly, unmarked, absent, ccOnly] = rows()
    expect(markOf(examOnly, copy.notes.controleContinu)).toBe(copy.notes.notGraded)
    expect(markOf(unmarked, copy.gradeDetail.exam)).toBe(copy.notes.notGraded)
    expect(markOf(unmarked, copy.notes.controleContinu)).toBe('13 / 20 Validé')
    expect(markOf(absent, copy.notes.controleContinu)).toBe(copy.notes.absent)
    expect(markOf(ccOnly, copy.gradeDetail.exam)).toBe(copy.notes.notGraded)
    expect(markOf(ccOnly, copy.notes.controleContinu)).toBe('9 / 20 Non validé')
    expect(
      screen
        .getByRole('link', { name: 'Génie logiciel Examen Non noté Contrôle continu 9 / 20 Non validé' })
        .getAttribute('href'),
    ).toBe('/fr/notes-detail?module=cc-2')
    // No tint on a word: only the five numbers say pass or fail.
    expect(screen.getByRole('main').querySelectorAll('li[data-module] [data-result]')).toHaveLength(4)
  })

  it('joins the two lists on the module key, whatever the case, accents or dash of a label', async () => {
    renderNotes({
      client: fakeClient({
        getPeriods: vi.fn(async () => [first]),
        getExamGrades: vi.fn(async () => [examGrade(9, 'Théorie des langages -', first, 14)]),
        getCcGrades: vi.fn(async () => [ccGrade('THEORIE  DES LANGAGES', first, 12)]),
      }),
    })
    await reached('ready')

    expect(rows().map(rowModule)).toEqual(['9'])
    expect(markOf(rows()[0], copy.notes.controleContinu)).toBe('12 / 20 Validé')
    expect(rows()[0]?.textContent).toContain('Théorie des langages')
    expect(rows()[0]?.textContent).not.toContain('-')
  })

  it('joins on the Arabic label when the continuous-assessment row has no French one', async () => {
    renderNotes({
      client: fakeClient({
        getPeriods: vi.fn(async () => [first]),
        getExamGrades: vi.fn(async () => [
          { ...examGrade(9, 'Réseaux', first, 14), module: { fr: 'Réseaux', ar: 'الشبكات' } },
        ]),
        getCcGrades: vi.fn(async () => [
          { ...ccGrade('', first, 12), module: { fr: null, ar: 'الشبكات' } },
        ]),
      }),
    })
    await reached('ready')

    expect(rows().map(rowModule)).toEqual(['9'])
    expect(markOf(rows()[0], copy.notes.controleContinu)).toBe('12 / 20 Validé')
  })

  it('keeps every mark of a module in its one row, and a same-named module of another period apart', async () => {
    renderNotes({
      client: fakeClient({
        getExamGrades: vi.fn(async () => [
          examGrade(9, 'Anglais', first, 7),
          examGrade(9, 'Anglais', first, 11),
          examGrade(10, 'Anglais', second, 16),
        ]),
        getCcGrades: vi.fn(async () => [
          ccGrade('Anglais', second, 17),
          ccGrade('Anglais', first, 12),
          ccGrade('Anglais', first, 13),
        ]),
      }),
    })
    await reached('ready')

    expect(rows().map(rowModule)).toEqual(['9'])
    expect(markOf(rows()[0], copy.gradeDetail.exam)).toBe('7 / 20 Non validé 11 / 20 Validé')
    expect(markOf(rows()[0], copy.notes.controleContinu)).toBe('12 / 20 Validé 13 / 20 Validé')

    fireEvent.change(periodPicker() as HTMLElement, { target: { value: '2' } })

    expect(rows().map(rowModule)).toEqual(['10'])
    expect(markOf(rows()[0], copy.notes.controleContinu)).toBe('17 / 20 Validé')
  })

  it('marks each module with its colour, hidden from assistive technology', async () => {
    renderNotes({ client: fakeClient({ getPeriods: vi.fn(async () => [first]) }) })
    await reached('ready')

    for (const [index, name] of ['Algorithmique', 'Bases de données'].entries()) {
      const mark = rows()[index]?.querySelector('[style]')
      expect(mark?.getAttribute('style')).toContain(moduleColour({ fr: name, ar: null }))
      expect(mark?.getAttribute('aria-hidden')).toBe('true')
    }
  })

  it('writes each grade in the number format of the screen and says whether it passes', async () => {
    const decimals = (locale: 'fr' | 'ar') =>
      renderNotes({
        locale,
        client: fakeClient({
          getPeriods: vi.fn(async () => [first]),
          getExamGrades: vi.fn(async () => [examGrade(9, 'Algorithmique', first, 13.5)]),
          getCcGrades: vi.fn(async () => [ccGrade('Algorithmique', first, 9.75)]),
        }),
      })

    const french = decimals('fr')
    await reached('ready')
    expect(markOf(rows()[0], copy.gradeDetail.exam)).toBe(`13,5 / 20 ${copy.grades.pass}`)
    expect(markOf(rows()[0], copy.notes.controleContinu)).toBe(`9,75 / 20 ${copy.grades.fail}`)
    french.unmount()

    decimals('ar')
    await reached('ready')
    const arabic = messages.ar
    expect(markOf(rows()[0], arabic.gradeDetail.exam)).toBe(`13,5 / 20 ${arabic.grades.pass}`)
    expect(markOf(rows()[0], arabic.notes.controleContinu)).toBe(`9,75 / 20 ${arabic.grades.fail}`)
    for (const mark of rows()[0]?.querySelectorAll('bdi') ?? []) {
      expect(mark.textContent).not.toMatch(/\d\.\d/)
    }
  })

  it('shows the period selector only when the year has more than one period', async () => {
    const firstRender = renderNotes()
    await reached('ready')

    const picker = periodPicker()
    expect(picker).toBeTruthy()
    expect(within(picker as HTMLElement).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Semestre 1',
      'Semestre 2',
    ])
    firstRender.unmount()

    const { container } = renderNotes({
      client: fakeClient({ getPeriods: vi.fn(async () => [first]) }),
    })
    await reached('ready')

    expect(periodPicker()).toBeNull()
    expect(container.querySelector('[data-fixed-period="true"]')?.textContent).toContain(
      'Semestre 1',
    )
    expect(rows()).toHaveLength(2)
  })

  it('draws the period picker as a native select with a chevron beside it', async () => {
    renderNotes()
    await reached('ready')

    const picker = periodPicker()
    expect(picker?.tagName).toBe('SELECT')
    expect(picker?.parentElement?.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
  })

  it('reads one period at a time from the selector', async () => {
    const { client } = renderNotes()
    await reached('ready')

    expect(screen.queryByText('Bases de données')).toBeNull()
    expect(rows().map(rowModule)).toEqual(['9'])

    fireEvent.change(periodPicker() as HTMLElement, { target: { value: '2' } })

    expect(screen.queryByText('Algorithmique')).toBeNull()
    expect(rows().map(rowModule)).toEqual(['10'])
    expect(client.getExamGrades).toHaveBeenCalledTimes(1)
  })

  it('shows the period once, in the picker or its fixed label, never on a row', async () => {
    const several = renderNotes()
    await reached('ready')
    for (const row of rows()) expect(row.textContent).not.toContain('Semestre')
    several.unmount()

    renderNotes({ client: fakeClient({ getPeriods: vi.fn(async () => [first]) }) })
    await reached('ready')
    expect(screen.getByRole('main').textContent?.match(/Semestre 1/g)).toHaveLength(1)
  })

  it('reads an exam row’s period from its continuous-assessment row, and keeps a row with none', async () => {
    renderNotes({
      client: fakeClient({
        getExamGrades: vi.fn(async () => [
          examGrade(9, 'Algorithmique', null, 14),
          examGrade(12, 'Sans période', null, 7),
        ]),
        getCcGrades: vi.fn(async () => [ccGrade('Algorithmique', second, 12)]),
      }),
    })
    await reached('ready')

    expect(rows().map(rowModule)).toEqual(['12'])
    fireEvent.change(periodPicker() as HTMLElement, { target: { value: '2' } })
    expect(rows().map(rowModule)).toEqual(['9', '12'])
  })

  it('says no notes are published yet, with no retry', async () => {
    renderNotes({
      client: fakeClient({
        getExamGrades: vi.fn(async () => []),
        getCcGrades: vi.fn(async () => []),
      }),
    })

    await reached('empty')
    expect(screen.getByText(copy.notes.empty)).toBeTruthy()
    expect(screen.queryByRole('button', { name: copy.state.retry })).toBeNull()
  })

  it('shows a skeleton matching the list while the grades are in flight', async () => {
    const pending = vi.fn<NotesClient['getExamGrades']>(
      () => new Promise<ExamGrade[]>(() => undefined),
    )
    const { container } = renderNotes({ client: fakeClient({ getExamGrades: pending }) })

    // The boot frame paints first; the screen's own skeleton follows once its read is in flight.
    await waitFor(() => expect(pending).toHaveBeenCalled())
    expect(state()).toBe('loading')
    expect(container.querySelectorAll('li[data-placeholder]').length).toBeGreaterThan(0)
    expect(screen.queryByText(copy.state.loading)).toBeNull()
  })

  it('names a plain cause and reads again when the student asks', async () => {
    const getExamGrades = vi
      .fn<NotesClient['getExamGrades']>()
      .mockRejectedValueOnce(new Error('503 from upstream'))
      .mockResolvedValueOnce(examGrades)
    renderNotes({ client: fakeClient({ getExamGrades }) })

    await reached('error')
    expect(screen.getByRole('alert').textContent).toBe(copy.notes.errorDetail)
    expect(screen.getByRole('main').textContent).not.toContain('503')

    fireEvent.click(screen.getByRole('button', { name: copy.state.retry }))

    await reached('ready')
    expect(getExamGrades).toHaveBeenCalledTimes(2)
  })

  it('renders the cached state with the date its data was fetched', async () => {
    renderNotes({ isOnline: () => false })
    await reached('cached')
    expect(screen.getByRole('status').textContent).toContain(
      interpolate(copy.banner.offline, {
        date: formatDate('fr', NOW),
      }),
    )
  })

  it('gates a student with no enrollment, with one way to choose one', async () => {
    renderNotes({ client: fakeClient({ getEnrollments: vi.fn(async () => []) }) })

    await reached('gated')
    expect(screen.getByRole('main').textContent).toContain(
      interpolate(copy.gates.noEnrollment, { year: CURRENT }),
    )
    expect(screen.getAllByRole('link', { name: copy.gates.noEnrollmentAction })[0]?.getAttribute('href')).toBe(
      '/fr/inscriptions',
    )
    expect(screen.queryByRole('button', { name: copy.state.retry })).toBeNull()
    expect(rows()).toHaveLength(0)
  })

  it('shows a past year’s rows under the picker that names it, with no read-only wording', async () => {
    const { client } = renderNotes({}, storedSelection(11, PREVIOUS))

    await reached('gated')
    expect(screen.getByRole('button', { name: copy.yearSelector.label }).textContent).toContain(
      PREVIOUS,
    )
    expect(screen.getByRole('main').textContent).not.toContain('Lecture seule')
    expect(screen.queryByRole('button', { name: 'Revenir à l’année en cours' })).toBeNull()
    expect(rows().map(rowModule)).toEqual(['20'])
    expect(client.getExamGrades).toHaveBeenCalledWith(11, [first, second])
  })

  it('reads the enrollment the student switches to, never the previous year’s grades', async () => {
    renderNotes()
    await reached('ready')
    expect(rows().map(rowModule)).toEqual(['9'])

    fireEvent.click(screen.getByRole('button', { name: copy.yearSelector.label }))
    fireEvent.click(screen.getAllByRole('option')[1] as HTMLElement)

    await waitFor(() => expect(rows().map(rowModule)).toEqual(['20']))
    expect(screen.queryAllByText('Algorithmique')).toHaveLength(0)
    expect(screen.getByText('Module 2025')).toBeTruthy()
  })

  it('keeps the picker on screen and dims the rows while the other year loads', async () => {
    const release: Array<() => void> = []
    const slow = fakeClient({
      getExamGrades: vi.fn(async (diaId: number) => {
        if (diaId === 11) await new Promise<void>((resolve) => release.push(resolve))
        return [...(gradesByEnrollment[diaId] ?? [])]
      }),
    })
    const { container } = renderNotes({ client: slow })
    await reached('ready')

    fireEvent.click(screen.getByRole('button', { name: copy.yearSelector.label }))
    fireEvent.click(screen.getAllByRole('option')[1] as HTMLElement)

    await waitFor(() => expect(state()).toBe('loading'))
    const region = container.querySelector('.data-region') as HTMLElement
    expect(region.getAttribute('aria-busy')).toBe('true')
    expect(region.querySelector('.data-region-body')?.hasAttribute('inert')).toBe(true)
    expect(screen.getByRole('button', { name: copy.yearSelector.label }).textContent).toContain(PREVIOUS)

    release[0]?.()
    await waitFor(() => expect(rows().map(rowModule)).toEqual(['20']))
    expect(region.getAttribute('aria-busy')).toBe('false')
  })

  it('declares every state it can render, and the state the contract names', async () => {
    renderNotes()
    await reached('ready')

    expect(NOTES_STATES).toEqual(['loading', 'empty', 'error', 'cached', 'ready', 'gated'])
    expect(screen.getByRole('main').getAttribute('data-states')).toBe(NOTES_STATES.join(' '))
  })

  it('words the screen from the catalogue of its locale', async () => {
    renderNotes({ locale: 'ar' })
    await reached('ready')
    expect(screen.getByRole('heading', { name: messages.ar.notes.title })).toBeTruthy()
    expect(markOf(rows()[0], messages.ar.gradeDetail.exam)).toContain('14 / 20')
    expect(markOf(rows()[0], messages.ar.notes.controleContinu)).toContain('12 / 20')
  })
})
