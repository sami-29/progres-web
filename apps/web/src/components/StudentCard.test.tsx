/** @vitest-environment happy-dom */
import { type Enrollment } from '@progres/client'
import { interpolate, messages } from '@progres/i18n'
import { cleanup, render, screen } from '@testing-library/preact'
import { afterEach, describe, expect, it } from 'vitest'
import { StudentCard, type StudentCardProps } from './StudentCard'

const PHOTO = 'data:image/png;base64,aGVsbG8='

const student = {
  name: { fr: 'BEN ALI', ar: 'بن علي' },
  firstName: { fr: 'AMINA', ar: 'أمينة' },
  birth: { date: '12/03/2004', place: { fr: 'Alger', ar: 'الجزائر' } },
}

const program: Enrollment['program'] = {
  domain: { fr: 'Mathématiques et informatique', ar: 'الرياضيات والإعلام الآلي' },
  field: { fr: 'Informatique', ar: 'الإعلام الآلي' },
  speciality: null,
}

const QR = 'data:image/svg+xml;charset=utf-8,%3Csvg%20viewBox%3D%220%200%2021%2021%22%3E%3C%2Fsvg%3E'

const copy = messages.fr.accueil.card

const enrollment = {
  program,
  yearCode: '2026/2027',
  registrationNumber: '2026240001734',
}

const renderCard = (props: Partial<StudentCardProps> = {}) =>
  render(
    <StudentCard
      locale="fr"
      student={student}
      enrollment={enrollment}
      photo={PHOTO}
      logo={null}
      qr={QR}
      {...props}
    />,
  )

afterEach(cleanup)

describe('the student card', () => {
  it('prints the official header, title and Arabic labels whatever the site language', () => {
    for (const locale of ['fr', 'en', 'ar'] as const) {
      const { container } = renderCard({ locale })
      const text = container.textContent ?? ''
      for (const printed of [
        'الجمهورية الجزائرية الديمقراطية الشعبية',
        'وزارة التعليم العالي والبحث العلمي',
        'بطاقة الطالب',
        'اللقب',
        'الإسم',
        'تاريخ و مكان الميلاد',
        'الميدان',
        'الفرع',
        'السنة الجامعية',
      ]) {
        expect(text, `${locale} ${printed}`).toContain(printed)
      }
      if (locale !== 'ar') expect(text).not.toContain({ fr: 'Nom', en: 'Surname' }[locale])
      cleanup()
    }
  })

  it('shows the photo, the two names in both scripts, the programme and the academic year', () => {
    const { container } = renderCard()

    expect(container.querySelector('figure')?.getAttribute('aria-label')).toBe(copy.label)
    const photo = container.querySelector('img[data-photo]')
    expect(photo?.getAttribute('src')).toBe(PHOTO)
    expect(photo?.getAttribute('alt')).toBe(
      interpolate(copy.photoAlt, { name: 'BEN ALI AMINA' }),
    )

    expect(screen.getByText('بن علي')).toBeTruthy()
    expect(screen.getByText('BEN ALI')).toBeTruthy()
    expect(screen.getByText('أمينة')).toBeTruthy()
    expect(screen.getByText('AMINA')).toBeTruthy()
    expect(screen.getByText('الرياضيات والإعلام الآلي')).toBeTruthy()
    expect(screen.getByText('الإعلام الآلي')).toBeTruthy()
    const year = container.querySelector('[data-year-print]')
    expect(year?.getAttribute('dir')).toBe('ltr')
    expect(year?.textContent).toBe('2026/2027')
  })

  it('prints the Registration number raw and isolated, and never the matricule', () => {
    const { container } = renderCard()

    const number = container.querySelector('[data-registration]')
    expect(number?.getAttribute('dir')).toBe('ltr')
    expect(number?.textContent).toBe('2026240001734')
    expect(container.querySelector('[data-matricule]')).toBeNull()
  })

  it('prints no number when MESRS sent none', () => {
    for (const registrationNumber of [null, undefined, '']) {
      const { container } = renderCard({ enrollment: { ...enrollment, registrationNumber } })
      expect(container.querySelector('[data-registration]')).toBeNull()
      cleanup()
    }
  })

  it('draws the logo top-right, and the ministry crest when there is none', () => {
    const logo = 'data:image/png;base64,aGVsbG8='
    const withLogo = renderCard({ logo })
    expect(withLogo.container.querySelector('[data-logo="establishment"]')?.getAttribute('src')).toBe(logo)
    cleanup()

    const crest = renderCard({ logo: null })
    expect(crest.container.querySelector('[data-logo="crest"]')?.getAttribute('src')).toBe('/crest.png')
  })

  it('draws the enrollment QR inside the card', () => {
    const { container } = renderCard()

    expect(container.querySelector('img[data-qr]')?.getAttribute('src')).toBe(QR)
  })

  it('falls back when MESRS has no photo or the enrollment has no QR', () => {
    const { container } = renderCard({ photo: null, qr: null })

    expect(container.querySelector('img[data-photo]')).toBeNull()
    expect(container.querySelector('[data-no-photo]')).toBeTruthy()
    expect(container.querySelector('[data-qr]')).toBeNull()
    expect(screen.getByText(copy.noQr)).toBeTruthy()
  })

  it('leaves the QR slot empty, not worded as missing, while the code is drawn', () => {
    const { container } = renderCard({ qr: undefined })

    expect(container.querySelector('.print-card-qr-pending')).toBeTruthy()
    expect(container.querySelector('[data-no-qr]')).toBeNull()
  })
})
