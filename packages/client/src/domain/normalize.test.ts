import { describe, expect, it } from 'vitest'
import {
  single,
  toAcademicYear,
  toAnnualReport,
  toCcGrade,
  toCcGrades,
  toDischarge,
  toEnrollment,
  toEnrollments,
  toExamGrade,
  toAnnouncements,
  toExamGrades,
  toExamSchedule,
  toGroups,
  toPeriods,
  toStudent,
  toTimetable,
} from '@progres/client'

const UUID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'

describe('one empty value below the seam', () => {
  it('maps undefined, null and an empty string to null in a text pair', () => {
    const student = toStudent({ nomLatin: '', nomArabe: null as unknown as string }, UUID)
    expect(student.name).toEqual({ fr: null, ar: null })
  })

  it('maps a missing payload to null instead of an empty shell', () => {
    expect(toAnnualReport(undefined)).toBeNull()
    expect(toAnnualReport(null)).toBeNull()
    expect(toDischarge(undefined)).toBeNull()
    expect(toDischarge(null)).toBeNull()
  })

  it('maps an empty array to null, never to a zeroed row', () => {
    expect(single([])).toBeNull()
    expect(toAnnualReport([])).toBeNull()
    expect(toDischarge([])).toBeNull()
  })

  it('defaults absent scalar strings to null', () => {
    const student = toStudent({}, UUID)
    expect(student.birth.date).toBeNull()
    expect(student.nationalId).toBeNull()

    const enrollment = toEnrollment({})
    expect(enrollment.yearCode).toBeNull()

    const year = toAcademicYear({})
    expect(year.code).toBeNull()
  })
})

describe('missing numbers are null, not zero', () => {
  it('a null annual average stays null, not zero', () => {
    expect(toAnnualReport([{ moyenne: null as never }])?.average).toBeNull()
  })

  it('a null annual credit count stays null, not zero', () => {
    expect(toAnnualReport([{ creditAcquis: null as never }])?.creditsEarned).toBeNull()
  })

  it('a missing annual row has null figures, not a zeroed shell', () => {
    const report = toAnnualReport([{}])
    expect(report?.average).toBeNull()
    expect(report?.creditsEarned).toBeNull()
    expect(report?.decision).toEqual({ fr: null, ar: null })
  })

  it('a missing student id is null, not zero', () => {
    expect(toStudent({}, UUID).id).toBeNull()
  })

  it('a missing module coefficient is null, not zero', () => {
    expect(toExamGrade({}, []).coefficient).toBeNull()
  })

  it('a missing academic year id is null, not zero', () => {
    expect(toAcademicYear({}).id).toBeNull()
  })

  it('missing offer ids are null, not zero', () => {
    const enrollment = toEnrollment({})
    expect(enrollment.offer.id).toBeNull()
    expect(enrollment.offer.levelId).toBeNull()
  })
})

describe('hostile payload shapes stay null', () => {
  it('single() of a non-array is null, never its first character', () => {
    expect(single('abc' as never)).toBeNull()
  })

  it('the annual report of a non-array is null', () => {
    expect(toAnnualReport('abc' as never)).toBeNull()
  })

  it('a null or undefined row is an empty payload', () => {
    expect(toAnnualReport([undefined as never])).toBeNull()
    expect(toAnnualReport([null as never])).toBeNull()
    expect(toDischarge([undefined as never])).toBeNull()
    expect(toDischarge([null as never])).toBeNull()
  })

  it('a null period row cannot throw; the period stays null', () => {
    expect(() => toExamGrade({ idPeriode: 1 }, [null as never])).not.toThrow()
    expect(toExamGrade({ idPeriode: 1 }, [null as never]).period).toBeNull()
  })

  it('a numeric zero in a text slot becomes null', () => {
    const student = toStudent({ nomLatin: 0 as never, nomArabe: 0 as never }, UUID)
    expect(student.name).toEqual({ fr: null, ar: null })
  })
})

describe('student', () => {
  const student = toStudent(
    { id: 7, nomLatin: 'BENTALEB', nomArabe: 'بن طالب', prenomLatin: 'SAMI', prenomArabe: 'سامي' },
    UUID,
  )

  it('maps the Latin name to name.fr', () => {
    expect(student.name.fr).toBe('BENTALEB')
  })

  it('maps the Arabic name to name.ar', () => {
    expect(student.name.ar).toBe('بن طالب')
  })

  it('keeps the first name apart from the family name, in both scripts', () => {
    expect(student.firstName).toEqual({ fr: 'SAMI', ar: 'سامي' })
  })

  it('reads a missing accepter_cgu as terms not accepted', () => {
    expect(student.termsAccepted).toBe(false)
  })
})

describe('enrollment', () => {
  it('keeps the numeric id and the uuid distinct', () => {
    const enrollment = toEnrollment({ id: 42, uuid: 'enr-uuid', niveauId: 3 })
    expect(enrollment.id).toBe(42)
    expect(enrollment.uuid).toBe('enr-uuid')
  })

  it('never falls back to the numeric id when the uuid is missing', () => {
    const enrollment = toEnrollment({ id: 42 })
    expect(enrollment.uuid).toBeNull()
  })

  it('collapses an empty speciality pair to null', () => {
    const enrollment = toEnrollment({ ofLlSpecialite: null, ofLlSpecialiteArabe: null })
    expect(enrollment.program.speciality).toBeNull()
  })
})

describe('enrollments and groups', () => {
  it('maps a payload that is not an array to no enrollments and no groups', () => {
    expect(toEnrollments(undefined)).toEqual([])
    expect(toEnrollments(null)).toEqual([])
    expect(toGroups(undefined)).toEqual([])
    expect(toGroups(null)).toEqual([])
  })

  it('keeps one row per enrollment, newest key included, and invents none', () => {
    const rows = toEnrollments([{ id: 2, anneeAcademiqueCode: '2025-2026' }, { id: 3 }])

    expect(rows.map((row) => row.id)).toEqual([2, 3])
    expect(rows[0]?.yearCode).toBe('2025-2026')
    expect(rows[1]?.yearCode).toBeNull()
  })

  it('reads the group and the section by their own upstream keys', () => {
    const groups = toGroups([
      {
        id: 7,
        nomGroupePedagogique: 'Groupe 1',
        nomSection: 'Section B',
        periodeLibelleLongLt: 'Semestre 1',
      },
    ])

    expect(groups).toEqual([
      { id: 7, name: 'Groupe 1', section: 'Section B', period: 'Semestre 1' },
    ])
  })

  it('maps an absent group or section label to null, never to an empty string', () => {
    const groups = toGroups([{ id: 7, nomGroupePedagogique: '', nomSection: null as never }])

    expect(groups).toEqual([{ id: 7, name: null, section: null, period: null }])
  })
})

describe('annual report', () => {
  it('reads the first element of the one-row array', () => {
    const report = toAnnualReport([
      { moyenne: 11.5, creditAcquis: 30, typeDecisionLibelleFr: 'Admis' },
      { moyenne: 2, creditAcquis: 0, typeDecisionLibelleFr: 'Ajourné' },
    ])
    expect(report?.average).toBe(11.5)
    expect(report?.creditsEarned).toBe(30)
  })

  it('preserves the decision label', () => {
    const report = toAnnualReport([{ typeDecisionLibelleFr: 'Admis', typeDecisionLibelleAr: 'ناجح' }])
    expect(report?.decision).toEqual({ fr: 'Admis', ar: 'ناجح' })
  })

  it('keeps a real zero average as zero', () => {
    expect(toAnnualReport([{ moyenne: 0, creditAcquis: 0 }])?.average).toBe(0)
  })
})

describe('exam grades', () => {
  it('keeps an absent exam score null rather than zero', () => {
    const grade = toExamGrade({ rattachementMcId: 9, noteExamen: null }, [])
    expect(grade.score).toBeNull()
  })

  it('keeps a real zero score as zero', () => {
    const grade = toExamGrade({ noteExamen: 0 }, [])
    expect(grade.score).toBe(0)
  })

  it('defaults a missing autorisationDemandeRecours to not allowed', () => {
    const grade = toExamGrade({}, [])
    expect(grade.appeal.allowed).toBe(false)
  })

  it('resolves the period label from idPeriode through the periodes list', () => {
    const periods = [
      { id: 1, rank: 1, label: { fr: 'Semestre 1', ar: 'السداسي 1' } },
      { id: 2, rank: 2, label: { fr: 'Semestre 2', ar: 'السداسي 2' } },
    ]
    const grade = toExamGrade({ idPeriode: 2 }, periods)
    expect(grade.period).toEqual({ fr: 'Semestre 2', ar: 'السداسي 2' })
  })

  it('leaves the period null when idPeriode matches no period', () => {
    expect(toExamGrade({ idPeriode: 99 }, []).period).toBeNull()
    expect(toExamGrade({}, undefined).period).toBeNull()
  })

  it('reads the appeal flags recoursDemande and recoursAccorde', () => {
    const grade = toExamGrade({ recoursDemande: true, recoursAccorde: false }, [])
    expect(grade.appeal.requested).toBe(true)
    expect(grade.appeal.granted).toBe(false)
  })

  it('defaults both appeal flags to false when they are null', () => {
    const grade = toExamGrade({ recoursDemande: null, recoursAccorde: null }, [])
    expect(grade.appeal.requested).toBe(false)
    expect(grade.appeal.granted).toBe(false)
  })
})

describe('continuous-assessment grades', () => {
  it('reads the period label from llPeriode, not idPeriode', () => {
    const grade = toCcGrade({ llPeriode: 'Semestre 1', llPeriodeAr: 'السداسي 1' })
    expect(grade.period).toEqual({ fr: 'Semestre 1', ar: 'السداسي 1' })
  })

  it('keeps a null score null and an empty observation null', () => {
    const grade = toCcGrade({ note: null, observation: '' })
    expect(grade.score).toBeNull()
    expect(grade.observation).toBeNull()
  })

  it('keeps a real zero score as zero', () => {
    expect(toCcGrade({ note: 0 }).score).toBe(0)
  })

  it('reads the absence flag and both appeal flags', () => {
    const grade = toCcGrade({ absent: true, recoursDemande: true, recoursAccorde: true })
    expect(grade.absent).toBe(true)
    expect(grade.appeal.requested).toBe(true)
    expect(grade.appeal.granted).toBe(true)
  })
})

describe('discharge', () => {
  const row = {
    sit_dep: 'Quitus',
    sit_bf: true,
    sit_bc: false,
    sit_ru: null,
    sit_brs: 0 as never,
    sit_dep_motif_rejet: null,
    sit_bf_motif_rejet: null,
    sit_bc_motif_rejet: 'Dette impayée',
    sit_ru_motif_rejet: null,
    sit_brs_motif_rejet: null,
  }

  it('reads the first row of the array', () => {
    const discharge = toDischarge([row, { sit_dep: true }])
    expect(discharge?.department.status).toBe('cleared')
  })

  it('maps every sit_* key to its level', () => {
    const discharge = toDischarge([row])
    expect(Object.keys(discharge ?? {}).sort()).toEqual([
      'department',
      'faculty',
      'library',
      'residence',
      'scholarship',
    ])
    expect(discharge?.department.status).toBe('cleared')
    expect(discharge?.faculty.status).toBe('cleared')
    expect(discharge?.library.status).toBe('blocked')
    expect(discharge?.residence.status).toBe('unknown')
    expect(discharge?.scholarship.status).toBe('unknown')
  })

  it('reads a status string as cleared', () => {
    expect(toDischarge([{ sit_dep: 'Quitus' }])?.department.status).toBe('cleared')
  })

  it('reads true as cleared', () => {
    expect(toDischarge([{ sit_dep: true }])?.department.status).toBe('cleared')
  })

  it('reads false plus a reason as blocked with the reason', () => {
    const level = toDischarge([{ sit_dep: false, sit_dep_motif_rejet: 'Dette impayée' }])?.department
    expect(level?.status).toBe('blocked')
    expect(level?.rejectionReason).toBe('Dette impayée')
  })

  it('reads null as unknown', () => {
    expect(toDischarge([{ sit_dep: null }])?.department.status).toBe('unknown')
  })

  it('reads an empty-string status as unknown, not cleared', () => {
    expect(toDischarge([{ sit_dep: '' }])?.department.status).toBe('unknown')
  })

  it('normalises an empty-string rejection reason to null', () => {
    const level = toDischarge([{ sit_dep: false, sit_dep_motif_rejet: '' }])?.department
    expect(level?.status).toBe('blocked')
    expect(level?.rejectionReason).toBeNull()
  })

  it('degrades an unexpected type to unknown without throwing', () => {
    expect(() => toDischarge([{ sit_dep: 0 as never }])).not.toThrow()
    expect(toDischarge([{ sit_dep: 0 as never }])?.department.status).toBe('unknown')
  })
})

describe('timetable sessions', () => {
  it('reads one session per row with its day, times, room and both labels', () => {
    const rows = toTimetable([
      {
        id: 3,
        day: 1,
        hourlyRangeStart: '08:00:00',
        hourlyRangeEnd: '09:30:00',
        locationDesignation: 'Amphi A',
        apCode: 'CM',
        mcLibelleFr: 'Algorithmique',
        mcLibelleAr: 'الخوارزميات',
        periodeLibelleFr: 'Semestre 1',
        periodeLibelleAr: 'السداسي الأول',
      },
    ])

    expect(rows).toEqual([
      {
        id: 3,
        day: 1,
        startsAt: '08:00',
        endsAt: '09:30',
        room: 'Amphi A',
        apCode: 'CM',
        module: { fr: 'Algorithmique', ar: 'الخوارزميات' },
        period: { fr: 'Semestre 1', ar: 'السداسي الأول' },
      },
    ])
  })

  it('keeps a time it cannot read exactly as MESRS sent it', () => {
    const row = toTimetable([{ hourlyRangeStart: '8h', hourlyRangeEnd: '10h30' }])[0]

    expect(row?.startsAt).toBe('8h')
    expect(row?.endsAt).toBe('10h30')
  })

  it('keeps a missing day, room and period null, never zero or invented', () => {
    const row = toTimetable([{ id: 0 }])[0]

    expect(row).toEqual({
      id: 0,
      day: null,
      startsAt: null,
      endsAt: null,
      room: null,
      apCode: null,
      module: { fr: null, ar: null },
      period: null,
    })
  })

  it('reads a day outside the week as not stated', () => {
    expect(toTimetable([{ day: 7 }])[0]?.day).toBeNull()
    expect(toTimetable([{ day: -1 }])[0]?.day).toBeNull()
    expect(toTimetable([{ day: 0 }])[0]?.day).toBe(0)
    expect(toTimetable([{ day: 6 }])[0]?.day).toBe(6)
  })

  it('maps a payload that is not an array to no sessions, not one empty session', () => {
    expect(toTimetable(null)).toEqual([])
    expect(toTimetable(undefined)).toEqual([])
    expect(toTimetable({} as never)).toEqual([])
  })
})

describe('exam schedule', () => {
  it('reads the date, start, duration, room, module and period labels of one sitting', () => {
    const rows = toExamSchedule([
      {
        dateExamen: '2027-01-12T00:00:00',
        heureDebut: '09:00:00',
        duree: 90,
        libelleSalle: 'Salle 12',
        libellePeriode: 'Semestre 1',
        libellePeriodeAr: 'السداسي الأول',
        mcLibelleFr: 'Analyse',
        mcLibelleAr: 'التحليل',
        typeSession: 'Normale',
      },
    ])

    expect(rows).toEqual([
      {
        date: '2027-01-12T00:00:00',
        startsAt: '09:00',
        durationMinutes: 90,
        room: 'Salle 12',
        module: { fr: 'Analyse', ar: 'التحليل' },
        period: { fr: 'Semestre 1', ar: 'السداسي الأول' },
      },
    ])
  })

  it('keeps a missing duration null, never zero', () => {
    expect(toExamSchedule([{ mcLibelleFr: 'Analyse' }])[0]).toEqual({
      date: null,
      startsAt: null,
      durationMinutes: null,
      room: null,
      module: { fr: 'Analyse', ar: null },
      period: null,
    })
  })

  it('maps a payload that is not an array to no exams', () => {
    expect(toExamSchedule(null)).toEqual([])
    expect(toExamSchedule('[]' as never)).toEqual([])
  })
})

describe('periods and the grade lists', () => {
  const period = (id: number, fr: string, ar: string) => ({
    id,
    rank: id,
    label: { fr, ar },
  })

  it('maps a period with its id, rank and bilingual label', () => {
    expect(
      toPeriods([{ id: 2, rang: 2, libelleLongLt: 'Semestre 2', libelleLongAr: 'السداسي 2' }]),
    ).toEqual([period(2, 'Semestre 2', 'السداسي 2')])
  })

  it('reads an absent or non-array period list as none', () => {
    expect(toPeriods(null)).toEqual([])
    expect(toPeriods(undefined)).toEqual([])
    expect(toPeriods({} as never)).toEqual([])
  })

  it('keeps a missing period id and rank null, never zero', () => {
    expect(toPeriods([{ libelleLongLt: 'Semestre 1' }])).toEqual([
      { id: null, rank: null, label: { fr: 'Semestre 1', ar: null } },
    ])
  })

  it('resolves every exam row through the period list, and keeps an unmatched period null', () => {
    const periods = [period(1, 'Semestre 1', 'السداسي 1'), period(2, 'Semestre 2', 'السداسي 2')]
    const grades = toExamGrades(
      [
        { rattachementMcId: 9, idPeriode: 2, noteExamen: 12 },
        { rattachementMcId: 10, idPeriode: 99, noteExamen: 8 },
      ],
      periods,
    )

    expect(grades.map((grade) => grade.moduleId)).toEqual([9, 10])
    expect(grades[0]?.period).toEqual({ fr: 'Semestre 2', ar: 'السداسي 2' })
    expect(grades[1]?.period).toBeNull()
  })

  it('reads a missing or non-array grade payload as no rows, never an invented one', () => {
    expect(toExamGrades(null, [])).toEqual([])
    expect(toExamGrades({} as never, [])).toEqual([])
    expect(toCcGrades(null)).toEqual([])
    expect(toCcGrades({} as never)).toEqual([])
  })

  it('maps the continuous-assessment rows with their own period label', () => {
    expect(
      toCcGrades([
        {
          llPeriode: 'Semestre 1',
          llPeriodeAr: 'السداسي 1',
          rattachementMcMcLibelleFr: 'Algorithmique',
          note: null,
          absent: true,
        },
      ]),
    ).toEqual([
      {
        module: { fr: 'Algorithmique', ar: null },
        period: { fr: 'Semestre 1', ar: 'السداسي 1' },
        score: null,
        absent: true,
        observation: null,
        appeal: { allowed: false, requested: false, granted: false },
      },
    ])
  })
})

describe('announcements', () => {
  it('maps the three captured title scripts to one text pair, Latin first', () => {
    const [row] = toAnnouncements([
      {
        id: 3,
        titleFr: 'Annonce',
        titleAr: 'إعلان',
        titleEn: 'News',
        descriptionFr: 'Texte',
        descriptionAr: 'نص',
        url: null,
        image: null,
      },
    ])
    expect(row).toEqual({
      id: 3,
      title: { fr: 'Annonce', ar: 'إعلان' },
      description: { fr: 'Texte', ar: 'نص' },
      url: null,
      image: null,
    })
  })

  it('treats an absent or non-array answer as no announcement at all', () => {
    expect(toAnnouncements(null)).toEqual([])
    expect(toAnnouncements(undefined)).toEqual([])
    expect(toAnnouncements({} as never)).toEqual([])
  })

  it('drops a banner with no words in French or Arabic, since no screen draws its image alone', () => {
    expect(
      toAnnouncements([
        { id: 6, titleFr: '', titleAr: '', image: 'banner.png' },
        { id: 8, titleEn: 'News' },
        { id: 7, titleAr: 'إعلان' },
      ]).map((row) => row.id),
    ).toEqual([7])
  })

  it('keeps a missing description as null, never an empty shell', () => {
    const [row] = toAnnouncements([{ id: 4, titleFr: 'Annonce' }])
    expect(row?.description).toBeNull()
    expect(row?.url).toBeNull()
    expect(row?.image).toBeNull()
  })
})
