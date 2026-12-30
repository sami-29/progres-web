import { describe, expect, it } from 'vitest'
import { splitScriptRuns } from './scriptRuns'

describe('splitScriptRuns', () => {
  it('leaves a pure Arabic string as one run', () => {
    expect(splitScriptRuns('مرحبا بالعالم')).toEqual([{ script: 'arabic', text: 'مرحبا بالعالم' }])
  })

  it('leaves a pure Latin or digit string as one run', () => {
    expect(splitScriptRuns('Bricolage 2026')).toEqual([{ script: 'latin', text: 'Bricolage 2026' }])
    expect(splitScriptRuns('12:30')).toEqual([{ script: 'latin', text: '12:30' }])
  })

  it('gives digits inside Arabic their own Latin run, keeping spaces with the run before', () => {
    expect(splitScriptRuns('المعدل 14.52 اليوم')).toEqual([
      { script: 'arabic', text: 'المعدل ' },
      { script: 'latin', text: '14.52 ' },
      { script: 'arabic', text: 'اليوم' },
    ])
  })

  it('gives Latin words inside Arabic a Latin run', () => {
    expect(splitScriptRuns('تطبيق Progres للطلبة')).toEqual([
      { script: 'arabic', text: 'تطبيق ' },
      { script: 'latin', text: 'Progres ' },
      { script: 'arabic', text: 'للطلبة' },
    ])
  })

  it('keeps Arabic punctuation and Arabic-Indic digits in the Arabic run', () => {
    expect(splitScriptRuns('سنة ٢٠٢٦، ثم')).toEqual([{ script: 'arabic', text: 'سنة ٢٠٢٦، ثم' }])
  })

  it('gives leading neutral characters to the first script found', () => {
    expect(splitScriptRuns('(مرحبا')).toEqual([{ script: 'arabic', text: '(مرحبا' }])
    expect(splitScriptRuns('... 5 م')).toEqual([
      { script: 'latin', text: '... 5 ' },
      { script: 'arabic', text: 'م' },
    ])
  })

  it('returns no runs for an empty string and one run for only neutral characters', () => {
    expect(splitScriptRuns('')).toEqual([])
    expect(splitScriptRuns(' - ')).toEqual([{ script: 'latin', text: ' - ' }])
  })

  it('reassembles to the original text', () => {
    const text = 'الحصة 3 من 12 (Room B4) ؟'
    expect(
      splitScriptRuns(text)
        .map((run) => run.text)
        .join(''),
    ).toBe(text)
  })
})
