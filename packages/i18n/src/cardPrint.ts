import type { LocalizedText } from './format'

/**
 * The words the official MESRS card prints. They are the card's own, in Arabic whatever the app's
 * language, so they sit beside the locale catalogues and not in them; web and phone print the same ones.
 */
export const CARD_PRINT = {
  republic: 'الجمهورية الجزائرية الديمقراطية الشعبية',
  ministry: 'وزارة التعليم العالي والبحث العلمي',
  studentTitle: 'بطاقة الطالب',
  transportTitle: 'بطاقة النقل',
  lastName: 'اللقب',
  firstName: 'الإسم',
  birth: 'تاريخ و مكان الميلاد',
  domain: 'الميدان',
  field: 'الفرع',
  year: 'السنة الجامعية',
} as const

/** The card is an Arabic document: the Arabic value, or the French one when MESRS gave no Arabic. */
export const cardArabic = (text: LocalizedText | null | undefined): string | null =>
  text == null ? null : (text.ar ?? text.fr)
