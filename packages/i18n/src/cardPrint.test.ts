import { describe, expect, it } from 'vitest'
import { CARD_PRINT, cardArabic } from './index'

describe('the printed card', () => {
  it('prints its labels in Arabic, whatever the language of the app', () => {
    expect(CARD_PRINT.studentTitle).toBe('بطاقة الطالب')
    expect(CARD_PRINT.transportTitle).toBe('بطاقة النقل')
    expect(CARD_PRINT.year).toBe('السنة الجامعية')
  })

  it('prints the Arabic form of a value, or the French one when MESRS gave no Arabic', () => {
    expect(cardArabic({ fr: 'Alger', ar: 'الجزائر' })).toBe('الجزائر')
    expect(cardArabic({ fr: 'Alger', ar: null })).toBe('Alger')
    expect(cardArabic(null)).toBeNull()
  })
})
