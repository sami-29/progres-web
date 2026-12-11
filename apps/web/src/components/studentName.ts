import type { LocalizedText } from '@progres/client'
import { pickLocalized, type Locale } from '@progres/i18n'

/** The two name parts of a student; a copy cached before `firstName` existed has none. */
export interface StudentNameParts {
  readonly name: LocalizedText
  readonly firstName?: LocalizedText | null
}

/** Family name then first name, in the language of the screen; a missing part is left out. */
export const nameOf = (student: StudentNameParts, locale: Locale): string =>
  [
    pickLocalized(student.name, locale),
    student.firstName == null ? null : pickLocalized(student.firstName, locale),
  ]
    .filter((part): part is string => part !== null && part !== '')
    .join(' ')
