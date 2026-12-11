/** @vitest-environment happy-dom */
import { messages as catalogs } from '@progres/i18n'
import { afterEach, describe, expect, it } from 'vitest'
import { MESSAGES_ELEMENT_ID, catalogJson, catalogJsonWithout, readPageCatalogs } from './copy'

const embed = (locale: string, json: string): void => {
  const element = document.createElement('script')
  element.type = 'application/json'
  element.id = MESSAGES_ELEMENT_ID
  element.dataset.locale = locale
  element.textContent = json
  document.head.append(element)
}

afterEach(() => {
  document.getElementById(MESSAGES_ELEMENT_ID)?.remove()
})

describe('the page catalog', () => {
  it('serialises one locale so no message can close the script that carries it', () => {
    const json = catalogJson('fr')
    expect(json).not.toContain('<')
    expect(JSON.parse(json)).toEqual(catalogs.fr)
  })

  it('reads back exactly the locale the page embedded, and no other', () => {
    embed('ar', catalogJson('ar'))
    const read = readPageCatalogs(document)
    expect(Object.keys(read)).toEqual(['ar'])
    expect(read.ar).toEqual(catalogs.ar)
  })

  it('reads nothing from a page that embedded no catalog or an unknown locale', () => {
    expect(readPageCatalogs(document)).toEqual({})
    embed('de', catalogJson('fr'))
    expect(readPageCatalogs(document)).toEqual({})
  })
})

describe('a page catalog without the sections it cannot read', () => {
  it('leaves the sign-in copy off every page but its own, and keeps the rest', () => {
    const json = catalogJsonWithout('fr', ['signIn'])
    const parsed = JSON.parse(json) as Record<string, unknown>
    expect(parsed.signIn).toBeUndefined()
    expect(parsed.notes).toEqual(catalogs.fr.notes)
    expect(Object.keys(parsed).length).toBe(Object.keys(catalogs.fr).length - 1)
  })
})
