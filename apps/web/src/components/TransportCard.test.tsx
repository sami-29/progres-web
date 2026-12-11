/** @vitest-environment happy-dom */
import { messages } from '@progres/i18n'
import { cleanup, render } from '@testing-library/preact'
import { afterEach, describe, expect, it } from 'vitest'
import { TransportCard } from './TransportCard'

const QR = 'data:image/svg+xml;charset=utf-8,%3Csvg%20viewBox%3D%220%200%2021%2021%22%3E%3C%2Fsvg%3E'

const student = {
  name: { fr: 'BEN ALI', ar: 'بن علي' },
  firstName: { fr: 'AMINA', ar: 'أمينة' },
  birth: { date: '12/03/2004', place: { fr: 'Alger', ar: 'الجزائر' } },
}

afterEach(cleanup)

describe('the transport card', () => {
  it('prints the transport title, the four official labels and the academic year, with no photo', () => {
    const { container } = render(
      <TransportCard
        locale="fr"
        student={student}
        enrollment={{ yearCode: '2026/2027' }}
        qr={QR}
      />,
    )
    const text = container.textContent ?? ''

    for (const printed of [
      'بطاقة النقل',
      'اللقب',
      'الإسم',
      'تاريخ و مكان الميلاد',
      'السنة الجامعية',
      'بن علي',
      'BEN ALI',
      'أمينة',
      '12/03/2004',
    ]) {
      expect(text).toContain(printed)
    }
    expect(text).not.toContain('بطاقة الطالب')
    expect(text).not.toContain('الميدان')
    expect(container.querySelector('[data-photo], .print-card-photo')).toBeNull()
    expect(container.querySelector('.print-card-logo')).toBeNull()
    expect(container.querySelector('[data-registration]')).toBeNull()
    expect(container.querySelector('img[data-qr]')?.getAttribute('src')).toBe(QR)
    expect(container.querySelector('[data-year-print]')?.textContent).toBe('2026/2027')
    expect(container.querySelector('figure')?.getAttribute('aria-label')).toBe(
      messages.fr.cartes.transportCard.title,
    )
  })
})
