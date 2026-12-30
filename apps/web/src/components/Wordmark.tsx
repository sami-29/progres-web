import type { Locale } from '@progres/i18n'
import { messages } from '../copy'
import { CREST_ASSETS } from '../crest'

/**
 * The masthead's mark and name: Progres's own sticker, never the ministry crest, since the app is
 * unofficial. The product name is a French proper noun on every page, so it
 * keeps its own language and direction inside the Arabic masthead. Only the CGU page names the
 * ministry beneath it, since the terms are accepted under the ministry's name; everywhere else the
 * product stands alone, so the masthead never reads as the ministry's own site.
 */
export function Wordmark({
  locale,
  ministry = false,
}: {
  readonly locale: Locale
  readonly ministry?: boolean
}) {
  const copy = messages[locale]
  return (
    <div class="wordmark">
      <img src={CREST_ASSETS.mark.href} width={45} height={45} alt="" />
      <div>
        <span class="product" lang="fr" dir="ltr">
          {copy.appName}
        </span>
        {ministry ? <span class="ministry">{copy.ministry}</span> : null}
      </div>
    </div>
  )
}
