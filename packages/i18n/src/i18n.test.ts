import { describe, expect, it } from 'vitest'
import { createI18n } from '@progres/i18n/i18next'

describe('translate', () => {
  it('gives Arabic six distinct CLDR plural forms for 0, 1, 2, 3, 11 and 100', async () => {
    const i18n = await createI18n('ar')

    const forms = [0, 1, 2, 3, 11, 100].map((count) => i18n.t('grades.count', { count }))

    expect(new Set(forms).size).toBe(6)
    expect(forms).toEqual([
      'لا توجد نقاط',
      'نقطة واحدة',
      'نقطتان',
      '3 نقاط',
      '11 نقطة',
      '100 نقطة',
    ])
  })

  it('uses one form for a single count and another for many in French and English', async () => {
    const fr = await createI18n('fr')
    const en = await createI18n('en')

    expect(fr.t('grades.count', { count: 1 })).toBe('1 note')
    expect(fr.t('grades.count', { count: 4 })).toBe('4 notes')
    expect(en.t('grades.count', { count: 1 })).toBe('1 grade')
    expect(en.t('grades.count', { count: 4 })).toBe('4 grades')
  })

  it('starts on the requested language with French as its fallback', async () => {
    const i18n = await createI18n('ar')

    expect(i18n.language).toBe('ar')
    expect(i18n.t('state.retry')).toBe('إعادة المحاولة')
    expect(i18n.options.fallbackLng).toContain('fr')
  })
})
