import type { LocalizedText } from '@progres/client'
import { pickLocalized, type Locale } from '@progres/i18n'

/** At most two initials, so a long name still reads as a monogram. */
export function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 0)
    .slice(0, 2)
    .map((word) => word.charAt(0))
    .join('')
    .toUpperCase()
}

/** A full name from the two upstream fields, in the screen's language. */
export function fullName(
  student: { readonly name: LocalizedText; readonly firstName: LocalizedText },
  locale: Locale,
): string | null {
  const parts = [pickLocalized(student.name, locale), pickLocalized(student.firstName, locale)].filter(
    (part): part is string => part !== null && part !== '',
  )
  return parts.length === 0 ? null : parts.join(' ')
}
