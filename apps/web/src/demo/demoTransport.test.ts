import {
  SESSION_STORAGE_KEY,
  cookieAuth,
  createProgresClient,
  type StorageLike,
} from '@progres/client'
import { latestAverage } from '@progres/hooks/grades'
import { describe, expect, it } from 'vitest'
import { DEMO_MODE_KEY, clearDemoMode, isDemoMode } from '../session/demoFlag'
import { LAST_ACTIVITY_KEY } from '../session/idle'
import {
  DEMO_DIA_CURRENT,
  DEMO_DIA_PREVIOUS,
  DEMO_SESSION_IDENTITY,
  DEMO_UUID,
  demoFetch,
  demoTransportData,
  enterDemoMode,
} from './demoTransport'
import { DEMO_LATEST_PERIOD } from './demoFacts'

const memoryStorage = (): StorageLike => {
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value)
    },
    removeItem: (key) => {
      map.delete(key)
    },
  }
}

describe('demoTransport', () => {
  it('serves normalized student data across two Enrollments through createProgresClient', async () => {
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      fetch: demoFetch,
      store: {
        load: async () => DEMO_SESSION_IDENTITY,
        save: async () => undefined,
        clear: async () => undefined,
      },
    })
    await client.restore()

    const [student, enrollments, year, l2Periods, l1Periods, l2Schedule, l2Reports, card, photo] =
      await Promise.all([
        client.getStudent(DEMO_UUID),
        client.getEnrollments(DEMO_UUID),
        client.getCurrentYear(),
        client.getPeriods(3 as never),
        client.getPeriods(2 as never),
        client.getTimetable(DEMO_DIA_CURRENT),
        client.listPeriodReports(DEMO_UUID, DEMO_DIA_CURRENT),
        client.getSetramCard(DEMO_UUID, DEMO_DIA_CURRENT),
        client.getStudentPhoto(DEMO_UUID),
      ])
    const [l2Exams, l1Exams] = await Promise.all([
      client.getExamGrades(DEMO_DIA_CURRENT, l2Periods),
      client.getExamGrades(DEMO_DIA_PREVIOUS, l1Periods),
    ])

    expect(student.termsAccepted).toBe(true)
    expect(student.firstName.fr).toBe('Inès')
    expect(student.firstName.ar).toBe('إيناس')
    expect(enrollments).toHaveLength(2)
    expect(year?.code).toBe('2026/2027')
    expect(l2Exams.length).toBeGreaterThan(5)
    expect(l1Exams.length).toBeGreaterThan(3)
    expect(l2Exams[0]?.module.fr).not.toBe(l1Exams[0]?.module.fr)
    expect(l2Schedule.length).toBeGreaterThan(5)
    expect(l2Reports).toHaveLength(2)
    // Connexion previews the average Accueil will show for her, so the two must be one figure.
    const latest = latestAverage(l2Reports)
    expect(latest?.average).toBe(DEMO_LATEST_PERIOD.average)
    expect(latest?.period.fr).toBe(DEMO_LATEST_PERIOD.fr)
    expect(latest?.period.ar).toBe(DEMO_LATEST_PERIOD.ar)
    expect(card?.qrCode).toBe('SETRAM-DEMO-2026-0045123')
    expect(photo).toMatch(/^data:image\/svg\+xml/)
  })

  it('rejects all write requests with 403', async () => {
    const accept = await demoFetch(`/api/infos/acceptecgu/${DEMO_UUID}`, { method: 'POST' })
    const appealExam = await demoFetch(
      `/api/infos/noteExamens/dia/${DEMO_DIA_CURRENT}/302/recours/erreur`,
      { method: 'POST' },
    )
    const appealCc = await demoFetch(
      `/api/infos/noteCC/dia/${DEMO_DIA_CURRENT}/302/recours/erreur`,
      { method: 'POST' },
    )

    expect(accept.status).toBe(403)
    expect(appealExam.status).toBe(403)
    expect(appealCc.status).toBe(403)
  })

  it('enterDemoMode never inherits a kept session, so the demo keeps the idle end', async () => {
    const storage = memoryStorage()
    storage.setItem(LAST_ACTIVITY_KEY, 'stay')
    await enterDemoMode(storage)
    expect(Number(storage.getItem(LAST_ACTIVITY_KEY))).toBeGreaterThan(0)
    clearDemoMode(storage)
  })

  it('enterDemoMode records demo flag, fictional identity and activity timestamp', async () => {
    const storage = memoryStorage()
    const identity = await enterDemoMode(storage)

    expect(identity).toEqual(DEMO_SESSION_IDENTITY)
    expect(isDemoMode(storage)).toBe(true)
    expect(storage.getItem(DEMO_MODE_KEY)).toBe('1')
    expect(JSON.parse(storage.getItem(SESSION_STORAGE_KEY) ?? 'null')).toEqual(
      DEMO_SESSION_IDENTITY,
    )
    expect(Number(storage.getItem(LAST_ACTIVITY_KEY))).toBeGreaterThan(0)

    clearDemoMode(storage)
    expect(isDemoMode(storage)).toBe(false)
  })

  it('seeds the Transport entry with every field the Transport screen reads', async () => {
    const client = createProgresClient({
      baseUrls: { progres: '' },
      auth: cookieAuth(),
      fetch: demoFetch,
      store: {
        load: async () => DEMO_SESSION_IDENTITY,
        save: async () => undefined,
        clear: async () => undefined,
      },
    })
    await client.restore()
    const data = await demoTransportData(client)

    expect(Object.keys(data).sort()).toEqual(['card', 'request', 'wilaya'])
    expect(data.request).not.toBeUndefined()
    expect(data.request?.paid).toBe(true)
    expect(data.card?.qrCode).toBe('SETRAM-DEMO-2026-0045123')
    expect(data.wilaya).toBe('31')
  })
})
