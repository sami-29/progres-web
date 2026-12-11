/** @vitest-environment happy-dom */
import { messages } from '@progres/i18n'
import { cleanup, render } from '@testing-library/preact'
import { afterEach, describe, expect, it } from 'vitest'
import { Grade } from './Grade'

afterEach(cleanup)

describe('a grade', () => {
  it('never rounds a failing mark up onto the pass line', () => {
    const { container } = render(<Grade locale="fr" score={9.999} />)
    expect(container.textContent).toBe(`9,99 ${messages.fr.grades.fail}`)
    expect(container.querySelector('[data-result]')?.getAttribute('data-result')).toBe('fail')
  })

  it('writes a mark with up to two decimals in the locale format', () => {
    expect(render(<Grade locale="fr" score={13.5} />).container.textContent).toBe(
      `13,5 ${messages.fr.grades.pass}`,
    )
    cleanup()
    expect(render(<Grade locale="en" score={9.994} />).container.textContent).toBe(
      `9.99 ${messages.en.grades.fail}`,
    )
  })
})
