import { describe, expect, it, vi } from 'vitest'
import { ensurePluralRules } from '@progres/i18n'

describe('plural rules', () => {
  it('loads the CLDR data only when the runtime lacks Intl.PluralRules', async () => {
    const withRules = { hasPluralRules: () => true, load: vi.fn(async () => {}) }
    expect(await ensurePluralRules(withRules)).toBe(false)
    expect(withRules.load).not.toHaveBeenCalled()

    const withoutRules = { hasPluralRules: () => false, load: vi.fn(async () => {}) }
    expect(await ensurePluralRules(withoutRules)).toBe(true)
    expect(withoutRules.load).toHaveBeenCalledTimes(1)
  })

  it('passes a failed load back to the caller instead of hiding it', async () => {
    const failing = {
      hasPluralRules: () => false,
      load: async () => {
        throw new Error('chunk unavailable')
      },
    }

    await expect(ensurePluralRules(failing)).rejects.toThrow('chunk unavailable')
  })
})
