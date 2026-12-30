import { interpolate } from './interpolate'
import type { Locale } from './messages'

/**
 * Official 58 Algerian wilayas (01–58, Law No. 19-12).
 * Each entry is `[fr, ar]`; English shares French spellings except Algiers (`16`).
 */
const WILAYAS: Readonly<Record<string, readonly [string, string]>> = {
  '01': ['Adrar', 'أدرار'],
  '02': ['Chlef', 'الشلف'],
  '03': ['Laghouat', 'الأغواط'],
  '04': ['Oum El Bouaghi', 'أم البواقي'],
  '05': ['Batna', 'باتنة'],
  '06': ['Béjaïa', 'بجاية'],
  '07': ['Biskra', 'بسكرة'],
  '08': ['Béchar', 'بشار'],
  '09': ['Blida', 'البليدة'],
  '10': ['Bouira', 'البويرة'],
  '11': ['Tamanrasset', 'تمنراست'],
  '12': ['Tébessa', 'تبسة'],
  '13': ['Tlemcen', 'تلمسان'],
  '14': ['Tiaret', 'تيارت'],
  '15': ['Tizi Ouzou', 'تيزي وزو'],
  '16': ['Alger', 'الجزائر'],
  '17': ['Djelfa', 'الجلفة'],
  '18': ['Jijel', 'جيجل'],
  '19': ['Sétif', 'سطيف'],
  '20': ['Saïda', 'سعيدة'],
  '21': ['Skikda', 'سكيكدة'],
  '22': ['Sidi Bel Abbès', 'سيدي بلعباس'],
  '23': ['Annaba', 'عنابة'],
  '24': ['Guelma', 'قالمة'],
  '25': ['Constantine', 'قسنطينة'],
  '26': ['Médéa', 'المدية'],
  '27': ['Mostaganem', 'مستغانم'],
  '28': ["M'Sila", 'المسيلة'],
  '29': ['Mascara', 'معسكر'],
  '30': ['Ouargla', 'ورقلة'],
  '31': ['Oran', 'وهران'],
  '32': ['El Bayadh', 'البيض'],
  '33': ['Illizi', 'إيليزي'],
  '34': ['Bordj Bou Arreridj', 'برج بوعريريج'],
  '35': ['Boumerdès', 'بومرداس'],
  '36': ['El Tarf', 'الطارف'],
  '37': ['Tindouf', 'تندوف'],
  '38': ['Tissemsilt', 'تسمسيلت'],
  '39': ['El Oued', 'الوادي'],
  '40': ['Khenchela', 'خنشلة'],
  '41': ['Souk Ahras', 'سوق أهراس'],
  '42': ['Tipaza', 'تيبازة'],
  '43': ['Mila', 'ميلة'],
  '44': ['Aïn Defla', 'عين الدفلى'],
  '45': ['Naâma', 'النعامة'],
  '46': ['Aïn Témouchent', 'عين تموشنت'],
  '47': ['Ghardaïa', 'غرداية'],
  '48': ['Relizane', 'غليزان'],
  '49': ['Timimoun', 'تيميمون'],
  '50': ['Bordj Badji Mokhtar', 'برج باجي مختار'],
  '51': ['Ouled Djellal', 'أولاد جلال'],
  '52': ['Béni Abbès', 'بني عباس'],
  '53': ['In Salah', 'عين صالح'],
  '54': ['In Guezzam', 'عين قزام'],
  '55': ['Touggourt', 'تقرت'],
  '56': ['Djanet', 'جانت'],
  '57': ["El M'Ghair", 'المغير'],
  '58': ['El Meniaa', 'المنيعة'],
}

/** Resolves a MESRS wilaya code (`"23"`, `"5"`) to a localized wilaya name, or an explicit fallback. */
export function formatWilaya(code: string, locale: Locale, unknownTemplate: string): string {
  const trimmed = code.trim()
  const normalized = /^\d{1,2}$/u.test(trimmed) ? trimmed.padStart(2, '0') : trimmed
  const entry = WILAYAS[normalized]
  if (entry === undefined) return interpolate(unknownTemplate, { code: trimmed })
  if (locale === 'ar') return entry[1]
  if (locale === 'en' && normalized === '16') return 'Algiers'
  return entry[0]
}
