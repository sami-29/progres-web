/** @vitest-environment happy-dom */
import { LOCALES, messages } from '@progres/i18n'
import { cleanup, render } from '@testing-library/preact'
import { afterEach, describe, expect, it } from 'vitest'
import { Wordmark } from './Wordmark'

afterEach(cleanup)

describe('the wordmark', () => {
  it.each(LOCALES)('names the ministry beneath the product unless the header drops it, in %s', (locale) => {
    const { appName, ministry } = messages[locale]
    expect(render(<Wordmark locale={locale} />).container.textContent).toBe(`${appName}${ministry}`)
    cleanup()
    expect(render(<Wordmark locale={locale} ministry={false} />).container.textContent).toBe(appName)
  })
})
