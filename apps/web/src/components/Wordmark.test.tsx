/** @vitest-environment happy-dom */
import { LOCALES, messages } from '@progres/i18n'
import { cleanup, render } from '@testing-library/preact'
import { afterEach, describe, expect, it } from 'vitest'
import { Wordmark } from './Wordmark'

afterEach(cleanup)

describe('the wordmark', () => {
  it.each(LOCALES)('names the product alone unless a page asks for the ministry beneath it, in %s', (locale) => {
    const { appName, ministry } = messages[locale]
    expect(render(<Wordmark locale={locale} />).container.textContent).toBe(appName)
    cleanup()
    expect(render(<Wordmark locale={locale} ministry />).container.textContent).toBe(`${appName}${ministry}`)
  })
})
