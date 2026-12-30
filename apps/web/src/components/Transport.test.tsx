/** @vitest-environment happy-dom */
import type { SetramCard, TransportRequest } from '@progres/client'
import { LOCALES, interpolate, messages } from '@progres/i18n'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createWebQueryCache } from '../session/queryCache'
import { Transport, TRANSPORT_STATES, type TransportClient, type TransportProps } from './Transport'
import { CURRENT, fakeAcademic, memoryStorage } from './screens.fixtures'

const QR = 'data:image/svg+xml;charset=utf-8,%3Csvg%20viewBox%3D%220%200%2021%2021%22%3E%3C%2Fsvg%3E'

const copy = messages.fr.transport
const common = messages.fr.state
const gates = messages.fr.gates

const request = (overrides: Partial<TransportRequest> = {}): TransportRequest => ({
  id: 3,
  requestedAt: '2026-10-01',
  cardExpiresAt: '2027-10-01',
  qrCode: 'SETRAM/abc',
  paid: true,
  ...overrides,
})

const card = (overrides: Partial<SetramCard> = {}): SetramCard => ({
  qrCode: 'CARD/abc',
  expiresAt: '2027-10-01',
  ...overrides,
})

const fakeClient = (overrides: Partial<TransportClient> = {}): TransportClient => ({
  ...fakeAcademic(),
  getTransportRequest: vi.fn(async () => request()),
  getSetramCard: vi.fn(async () => card()),
  getRegistrationWilaya: vi.fn(async () => '16'),
  ...overrides,
})

const renderTransport = (props: Partial<TransportProps> = {}) => {
  const client = props.client ?? fakeClient()
  const result = render(
    <Transport
      locale="fr"
      client={client}
      isOnline={() => true}
      now={() => Date.now()}
      cache={props.cache ?? createWebQueryCache({ store: memoryStorage() })}
      renderQr={async () => QR}
      {...props}
    />,
  )
  return { ...result, client }
}

/** Every button but the year picker, which every year-dependent screen carries. */
const actions = () =>
  screen.queryAllByRole('button').filter((button) => button.getAttribute('aria-haspopup') !== 'listbox')

const state = () => screen.getByRole('main').getAttribute('data-state')
const reached = (kind: string) => waitFor(() => expect(state()).toBe(kind))

afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe('Transport', () => {
  it('declares its states and shows the SETRAM card, the request status and the wilaya', async () => {
    renderTransport()
    await reached('ready')

    expect(screen.getByRole('main').getAttribute('data-states')).toBe(TRANSPORT_STATES.join(' '))
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(copy.title)
    expect(screen.getByRole('heading', { name: copy.setram })).toBeTruthy()
    expect(screen.getByRole('heading', { name: copy.request })).toBeTruthy()
    expect(screen.getByRole('heading', { name: copy.wilaya })).toBeTruthy()
    expect(await screen.findByRole('img', { name: copy.qr })).toBeTruthy()
    // Dates read as dates, in the one full form, never as the ISO string MESRS sent.
    expect(screen.getAllByText('Vendredi 1 octobre 2027').length).toBeGreaterThan(0)
    expect(screen.queryByText('2027-10-01')).toBeNull()
    expect(screen.getByText(copy.activated)).toBeTruthy()
    expect(screen.getByText('Jeudi 1 octobre 2026')).toBeTruthy()
    expect(screen.getByText('Alger')).toBeTruthy()
  })

  it.each([
    ['fr', 'Annaba'],
    ['en', 'Annaba'],
    ['ar', 'عنابة'],
  ] as const)('shows the registered wilaya name in %s', async (locale, name) => {
    renderTransport({
      locale,
      client: fakeClient({ getRegistrationWilaya: vi.fn(async () => '23') }),
    })

    expect(await screen.findByText(name)).toBeTruthy()
    expect(screen.queryByText('23')).toBeNull()
  })

  it('renders an entry missing its fields, as an older Demo mode seed left it', async () => {
    // The old seed stored only `{ card }`, so request and wilaya read back as undefined.
    renderTransport({
      client: fakeClient({
        getTransportRequest: vi.fn(async () => undefined as unknown as TransportRequest | null),
        getRegistrationWilaya: vi.fn(async () => undefined as unknown as string | null),
      }),
    })
    await reached('ready')

    expect(screen.getByText(copy.noRequest)).toBeTruthy()
    expect(screen.getByText(copy.noWilaya)).toBeTruthy()
  })

  it('identifies an unknown wilaya code', async () => {
    renderTransport({
      client: fakeClient({ getRegistrationWilaya: vi.fn(async () => '99') }),
    })

    expect(await screen.findByText('Code de wilaya inconnu (99)')).toBeTruthy()
  })

  it('explains why it cannot show the SETRAM QR even when all transport reads are empty', async () => {
    renderTransport({
      client: fakeClient({
        getTransportRequest: vi.fn(async () => null),
        getSetramCard: vi.fn(async () => null),
        getRegistrationWilaya: vi.fn(async () => null),
      }),
    })

    expect(await screen.findByText(
      'Le MESRS n’a enregistré aucune carte SETRAM pour cette inscription. Aucun code QR SETRAM ne peut être affiché.',
    )).toBeTruthy()
  })

  it('is read-only: it offers no action anywhere', async () => {
    renderTransport()
    await reached('ready')

    expect(actions()).toHaveLength(0)
    expect(screen.queryAllByRole('link')).toHaveLength(0)
  })

  it('names the transport gate when transportPayed is false, with no action', async () => {
    renderTransport({
      client: fakeClient({
        getTransportRequest: vi.fn(async () => request({ paid: false })),
      }),
    })

    await reached('gated')
    expect(screen.getByText(gates.transportNotActivated)).toBeTruthy()
    expect(actions()).toHaveLength(0)
    expect(screen.queryAllByRole('link')).toHaveLength(0)
    // The inactive feature's own figures are not presented as live.
    expect(screen.queryByText(copy.activated)).toBeNull()
  })

  it('reads no request, no card and no wilaya as the same Empty, with no retry', async () => {
    renderTransport({
      client: fakeClient({
        getTransportRequest: vi.fn(async () => null),
        getSetramCard: vi.fn(async () => null),
        getRegistrationWilaya: vi.fn(async () => null),
      }),
    })

    await reached('empty')
    expect(screen.getByText(copy.empty)).toBeTruthy()
    expect(screen.queryByRole('button', { name: common.retry })).toBeNull()
  })

  it('says which section is missing without inventing a card or a wilaya', async () => {
    renderTransport({
      client: fakeClient({
        getSetramCard: vi.fn(async () => null),
        getRegistrationWilaya: vi.fn(async () => null),
      }),
    })

    await reached('ready')
    expect(screen.getByText(copy.noSetram)).toBeTruthy()
    expect(screen.getByText(copy.noWilaya)).toBeTruthy()
    expect(screen.queryByText('undefined')).toBeNull()
  })

  it('names a plain cause and reads again when the student asks', async () => {
    const getTransportRequest = vi
      .fn<TransportClient['getTransportRequest']>()
      .mockRejectedValueOnce(new Error('503 from upstream'))
      .mockResolvedValueOnce(request())
    renderTransport({ client: fakeClient({ getTransportRequest }) })

    await reached('error')
    expect(screen.getByRole('alert').textContent).toBe(common.error)
    expect(screen.getByRole('main').textContent).not.toContain('503')

    fireEvent.click(screen.getByRole('button', { name: common.retry }))

    await reached('ready')
    expect(getTransportRequest).toHaveBeenCalledTimes(2)
  })

  it('gates a student with no enrollment and reads nothing', async () => {
    const client = fakeClient({ getEnrollments: vi.fn(async () => []) })
    renderTransport({ client })

    await reached('gated')
    expect(screen.getByText(interpolate(messages.fr.gates.noEnrollment, { year: CURRENT }))).toBeTruthy()
    expect(client.getTransportRequest).not.toHaveBeenCalled()
    expect(client.getSetramCard).not.toHaveBeenCalled()
    expect(client.getRegistrationWilaya).not.toHaveBeenCalled()
  })

  it('renders its title in Arabic, French and English', async () => {
    for (const locale of LOCALES) {
      renderTransport({ locale })
      await waitFor(() =>
        expect(screen.getByRole('heading', { name: messages[locale].transport.title })).toBeTruthy(),
      )
      cleanup()
    }
  })
})

describe('Transport SETRAM QR code', () => {
  it('draws the payload as an image named by the caption, and drops the text once drawn', async () => {
    const renderQr = vi.fn(async (_payload: string) => QR)
    renderTransport({ renderQr })

    const image = await screen.findByRole('img', { name: copy.qr })
    expect(renderQr).toHaveBeenCalledWith('CARD/abc')
    expect(image.getAttribute('src')).toBe(QR)
    expect(screen.queryByText('CARD/abc')).toBeNull()
  })

  it('shows the payload as text while the code is being drawn', async () => {
    renderTransport({ renderQr: () => new Promise<string>(() => {}) })
    await reached('ready')

    expect(screen.getByText('CARD/abc')).toBeTruthy()
    expect(screen.queryByRole('img')).toBeNull()
  })

  it('keeps the current message and draws nothing when the card has no payload', async () => {
    const renderQr = vi.fn(async (_payload: string) => QR)
    renderTransport({
      renderQr,
      client: fakeClient({ getSetramCard: vi.fn(async () => card({ qrCode: null })) }),
    })
    await reached('ready')

    const figure = screen.getByRole('main').querySelector('figure')
    expect(figure?.textContent).toContain(copy.notProvided)
    expect(screen.queryByRole('img')).toBeNull()
    expect(renderQr).not.toHaveBeenCalled()
  })

  it('falls back to the payload text, and the screen stays ready, when drawing fails', async () => {
    const renderQr = vi.fn(async (_payload: string): Promise<string> => {
      throw new Error('no qr')
    })
    renderTransport({ renderQr })
    await reached('ready')
    await waitFor(() => expect(renderQr).toHaveBeenCalled())

    expect(screen.getByText('CARD/abc')).toBeTruthy()
    expect(screen.queryByRole('img')).toBeNull()
    expect(screen.getByRole('heading', { name: copy.request })).toBeTruthy()
    expect(state()).toBe('ready')
  })
})

describe('Transport in the Guide Map', () => {
  const main = () => screen.getByRole('main')
  const field = () => main().querySelector('.transport-standing.guide-field-content')
  const answering = (value: TransportRequest | null) =>
    fakeClient({ getTransportRequest: vi.fn(async () => value) })

  it.each([
    ['activated', request({ paid: true }), copy.activated],
    ['not on record', request({ paid: null }), copy.notProvided],
  ])('sets the request status on the field as display type: %s', async (_, value, expected) => {
    renderTransport({ client: answering(value) })
    await reached('ready')

    expect(field()?.querySelector('.guide-display')?.textContent).toBe(expected)
    expect(field()?.querySelector('h2')?.textContent).toBe(copy.request)
    expect(field()?.textContent).toContain('Jeudi 1 octobre 2026')
  })

  it('says on the field that no request was made', async () => {
    renderTransport({ client: answering(null) })
    await reached('ready')

    expect(field()?.querySelector('.guide-display[data-sentence]')?.textContent).toBe(copy.noRequest)
  })

  it('sets the gate’s reason on the field when transport is not activated', async () => {
    renderTransport({ client: answering(request({ paid: false })) })
    await reached('gated')

    const gate = main().querySelector('[data-gate="transport-not-activated"]')
    expect(gate?.matches('.transport-standing.guide-field-content.guide-display[data-sentence]')).toBe(true)
    expect(gate?.textContent).toBe(gates.transportNotActivated)
  })

  it('lays the card and the wilaya on one sheet of ruled rows', async () => {
    renderTransport()
    await reached('ready')

    expect(main().querySelectorAll('.guide-sheet.guide-ruled > section')).toHaveLength(2)
    expect(main().querySelector('.guide-sheet figure dl > div > dd')?.textContent).toBe(
      'Vendredi 1 octobre 2027',
    )
  })

  it('shows Cached through the shared Guide Map banner, the status still on the field', async () => {
    renderTransport()
    await reached('ready')
    fireEvent(window, new Event('offline'))
    await reached('cached')

    expect(screen.getByRole('status').classList.contains('guide-cached')).toBe(true)
    expect(field()?.textContent).toContain(copy.activated)
  })
})
