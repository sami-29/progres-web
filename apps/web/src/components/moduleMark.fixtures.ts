/**
 * The module colour marks a scope shows, read the way a student meets them: a decorative element,
 * hidden from assistive technology, filled with one of the shared key's colours.
 */
export const moduleMarks = (scope: Element): string[] =>
  [...scope.querySelectorAll('[aria-hidden="true"][style]')].flatMap(
    (node) => node.getAttribute('style')?.match(/var\(--module-\d+\)/g) ?? [],
  )

/** The one list row of a screen that names a module. */
export const rowNaming = (scope: Element, name: string): HTMLElement => {
  const rows = [...scope.querySelectorAll('li')].filter((row) => row.textContent?.includes(name))
  if (rows.length !== 1) throw new Error(`expected one row naming ${name}, found ${rows.length}`)
  return rows[0] as HTMLElement
}
