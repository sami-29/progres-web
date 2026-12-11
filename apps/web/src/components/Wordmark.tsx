import type { Locale } from '@progres/i18n'
import { messages } from '../copy'
import { CREST_ASSETS } from '../crest'

/**
 * The masthead's crest and name. The product name is a French proper noun on every page, so it
 * keeps its own language and direction inside the Arabic masthead. The auth screens name the
 * ministry beneath it; the signed-in header is one line and leaves it out.
 */
export function Wordmark({
  locale,
  ministry = true,
}: {
  readonly locale: Locale
  readonly ministry?: boolean
}) {
  const copy = messages[locale]
  return (
    <div class="wordmark">
      <img src={CREST_ASSETS.card.href} width={45} height={45} alt="" />
      <div>
        <span class="product" lang="fr" dir="ltr">
          {copy.appName}
        </span>
        {ministry ? <span class="ministry">{copy.ministry}</span> : null}
      </div>
    </div>
  )
}
