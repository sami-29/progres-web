import type { SetramCard, TransportRequest } from '@progres/client'
import { LOCALES, messages } from '@progres/i18n'
import { hasSetramCard } from '@progres/hooks'
import { describe, expect, it } from 'vitest'
import {
  TRANSPORT_STATES,
  transportGate,
  transportIsEmpty,
  transportText,
  transportView,
  type TransportData,
} from './transport'

const request = (overrides: Partial<TransportRequest> = {}): TransportRequest => ({
  id: 1,
  requestedAt: '2026-09-30',
  cardExpiresAt: '2027-06-30',
  qrCode: '/checkTransport/enrollment-12',
  paid: true,
  ...overrides,
})

const card = (overrides: Partial<SetramCard> = {}): SetramCard => ({
  qrCode: '/checkTransport/enrollment-12',
  expiresAt: '2027-06-30',
  ...overrides,
})

const data = (overrides: Partial<TransportData> = {}): TransportData => ({
  request: request(),
  card: card(),
  wilaya: '16',
  ...overrides,
})

describe('mobile Transport', () => {
  it('declares the same states as the web screen, both of its gates included', () => {
    expect(TRANSPORT_STATES).toEqual([
      'loading',
      'empty',
      'error',
      'cached',
      'ready',
      'saved-copy',
      'gated',
    ])
  })

  it('gates the whole feature when transportPayed is false, with no action', () => {
    const gated = transportGate(data({ request: request({ paid: false }) }))

    expect(gated).toEqual({ reason: 'transport-not-activated' })
    expect(transportGate(data())).toBeNull()
    expect(transportGate(data({ request: request({ paid: null }) }))).toBeNull()
    expect(transportGate(data({ request: null }))).toBeNull()
  })

  it('shows the SETRAM card, the request status and the wilaya, all read-only', () => {
    const view = transportView('fr', data())

    // Dates and the wilaya are written out, as the web writes them, never as MESRS sends them.
    expect(view.card).toEqual({ qr: '/checkTransport/enrollment-12', expiresAt: 'Mercredi 30 juin 2027' })
    expect(view.request).toEqual({
      status: messages.fr.transport.activated,
      requestedAt: 'Mercredi 30 septembre 2026',
    })
    expect(view.wilaya).toBe('Alger')
    expect(transportView('ar', data()).wilaya).toBe('الجزائر')
    expect(transportView('fr', data({ wilaya: '99' })).wilaya).toBe('Code de wilaya inconnu (99)')
    expect(Object.keys(view)).not.toContain('renew')
  })

  it('says which part is missing instead of inventing it', () => {
    const view = transportView('fr', { request: null, card: null, wilaya: null })

    expect(view.card).toBeNull()
    expect(view.request).toBeNull()
    expect(view.wilaya).toBeNull()
    expect(view.noSetram).toBe(messages.fr.transport.noSetram)
    expect(view.noRequest).toBe(messages.fr.transport.noRequest)
    expect(view.noWilaya).toBe(messages.fr.transport.noWilaya)
    expect(view.notProvided).toBe(messages.fr.transport.notProvided)
  })

  it('reads a card with neither figure as no card at all', () => {
    expect(hasSetramCard(null)).toBe(false)
    expect(hasSetramCard(card({ qrCode: null, expiresAt: null }))).toBe(false)
    expect(hasSetramCard(card({ qrCode: null }))).toBe(true)
  })

  it('words the request status in three languages, and marks an unanswered one', () => {
    expect(transportView('en', data()).request?.status).toBe('Transport activated')
    expect(transportView('ar', data()).request?.status).toBe('النقل مفعّل')
    expect(transportView('fr', data({ request: request({ paid: false }) })).request?.status).toBe(
      messages.fr.transport.notActivated,
    )
    expect(transportView('fr', data({ request: request({ paid: null }) })).request?.status).toBe(
      messages.fr.transport.notProvided,
    )
  })

  it('reads three absent answers as one Empty, and any one of them as content', () => {
    expect(transportIsEmpty({ request: null, card: null, wilaya: null })).toBe(true)
    expect(transportIsEmpty({ request: null, card: null, wilaya: 'Alger' })).toBe(false)
    expect(transportIsEmpty({ request: null, card: card(), wilaya: null })).toBe(false)
  })

  it('titles the screen and words the Empty state from the catalogue in three languages', () => {
    expect(transportText('fr')).toEqual({
      title: 'Transport',
      empty: 'Aucune donnée de transport n’est disponible pour cette inscription.',
    })
    expect(transportText('en')).toEqual({
      title: 'Transport',
      empty: 'No transport data is available for this enrolment.',
    })
    expect(transportText('ar').title).toBe('النقل')

    for (const locale of LOCALES) {
      expect(transportText(locale).title).toBe(messages[locale].transport.title)
      expect(transportText(locale).empty).toBe(messages[locale].transport.empty)
    }
  })
})
