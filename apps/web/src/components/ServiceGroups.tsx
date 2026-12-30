import type { Locale } from '@progres/i18n'
import { messages } from '../copy'
import { Arrow, Icon, type IconName } from '../icons'
import { href, type ScreenName } from '../routes'

/** A screen a grouped row can open; each row is named by that screen's own title. */
export type ServiceScreen =
  | 'examSchedule'
  | 'transcript'
  | 'situation'
  | 'discharge'
  | 'enrollments'
  | 'transport'
  | 'accommodation'
  | 'profile'

export interface ServiceRow {
  readonly screen: ServiceScreen & ScreenName
  readonly icon: IconName
}

export interface ServiceGroup {
  readonly key: 'studies' | 'administration' | 'services' | 'account'
  readonly rows: readonly ServiceRow[]
}

/**
 * The screens Accueil lists after its own sections: every one that has no tab of its own, in
 * three groups in the order the comps settle, then the account row on its own. Emploi du temps,
 * Notes and Cartes are destinations, so they are not rows.
 */
export const SERVICE_GROUPS: readonly ServiceGroup[] = [
  {
    key: 'studies',
    rows: [
      { screen: 'examSchedule', icon: 'clipboard-list' },
      { screen: 'transcript', icon: 'file-text' },
    ],
  },
  {
    key: 'administration',
    rows: [
      { screen: 'situation', icon: 'shield-check' },
      { screen: 'discharge', icon: 'receipt' },
      { screen: 'enrollments', icon: 'book-open' },
    ],
  },
  {
    key: 'services',
    rows: [
      { screen: 'transport', icon: 'bus' },
      { screen: 'accommodation', icon: 'bed-double' },
    ],
  },
  { key: 'account', rows: [{ screen: 'profile', icon: 'user-round' }] },
]

/**
 * The grouped rows Accueil lists: a heading over each group of several, then one link per
 * screen, named by the screen's own title. A group of one row (the account) has no heading to
 * carry. It reads nothing, so Accueil's page prerenders it outside the island and no script ships
 * for it. Every path comes from `routes.ts`, so deep links survive.
 */
export function ServiceGroups({
  locale,
  groups,
  heading: Heading,
}: {
  readonly locale: Locale
  readonly groups: readonly ServiceGroup[]
  readonly heading: 'h2' | 'h3'
}) {
  const copy = messages[locale]
  const titles: Record<ServiceScreen, string> = {
    examSchedule: copy.examSchedule.title,
    transcript: copy.releve.title,
    situation: copy.situation.title,
    discharge: copy.discharge.title,
    enrollments: copy.enrollments.title,
    transport: copy.transport.title,
    accommodation: copy.hebergement.title,
    profile: copy.profil.title,
  }

  return (
    <div class="service-grid">
      {groups.map((group) => {
        const single = group.rows.length === 1
        return (
          <section
            key={group.key}
            class="service-group"
            data-single={single ? '' : undefined}
            {...(single
              ? { 'aria-label': titles[group.rows[0]?.screen ?? 'profile'] }
              : { 'aria-labelledby': `group-${group.key}` })}
          >
            {single || group.key === 'account' ? null : (
              <Heading id={`group-${group.key}`} class="guide-capsule" data-tone="neutral">
                {copy.accueil.groups[group.key]}
              </Heading>
            )}
            <ul>
              {group.rows.map((row) => (
                <li key={row.screen}>
                  <a href={href(locale, row.screen)}>
                    <Icon name={row.icon} />
                    <span>{titles[row.screen]}</span>
                    <Arrow />
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
