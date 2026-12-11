/**
 * Fills `{{name}}` placeholders from a catalogue string. The preact islands read the catalogue
 * directly rather than through i18next, so this is the one substitution they share with it.
 * A value that is itself a placeholder is never read again, and an unnamed placeholder is left
 * as it stands rather than printed as `undefined`.
 */
export function interpolate(template: string, values: Readonly<Record<string, string>>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (placeholder, name: string) => {
    const value = values[name]
    return value === undefined ? placeholder : value
  })
}
