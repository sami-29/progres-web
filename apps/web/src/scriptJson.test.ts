import { describe, expect, it } from 'vitest'
import { scriptJson } from './scriptJson'

describe('scriptJson', () => {
  it('escapes every < so a value cannot close or open markup, and reads back unchanged', () => {
    const value = { a: '</script><!-- <b>', b: ['<'] }
    const text = scriptJson(value)
    expect(text).not.toContain('<')
    expect(JSON.parse(text)).toEqual(value)
  })

  it('leaves a value without < as plain JSON', () => {
    expect(scriptJson({ a: 'b' })).toBe('{"a":"b"}')
  })
})
