import alexandria500 from '../assets/fonts/Alexandria-500.ttf'
import alexandria600 from '../assets/fonts/Alexandria-600.ttf'
import alexandria700 from '../assets/fonts/Alexandria-700.ttf'
import alexandria800 from '../assets/fonts/Alexandria-800.ttf'
import bricolage500 from '../assets/fonts/BricolageGrotesque-500.ttf'
import bricolage600 from '../assets/fonts/BricolageGrotesque-600.ttf'
import bricolage700 from '../assets/fonts/BricolageGrotesque-700.ttf'
import bricolage800 from '../assets/fonts/BricolageGrotesque-800.ttf'
import { guideFontFamily } from './theme'

export const guideFontAssets = {
  [guideFontFamily('latin', 500)]: bricolage500,
  [guideFontFamily('latin', 600)]: bricolage600,
  [guideFontFamily('latin', 700)]: bricolage700,
  [guideFontFamily('latin', 800)]: bricolage800,
  [guideFontFamily('arabic', 500)]: alexandria500,
  [guideFontFamily('arabic', 600)]: alexandria600,
  [guideFontFamily('arabic', 700)]: alexandria700,
  [guideFontFamily('arabic', 800)]: alexandria800,
}
