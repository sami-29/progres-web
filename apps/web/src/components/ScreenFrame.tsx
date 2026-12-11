/**
 * The class every screen root carries, before and after its first read. The CGU gate paints the
 * same class while it checks, so the first server-painted frame is already the screen's frame.
 */
export const SCREEN_CLASS = {
  accueil: 'home-layout',
  cartes: 'cartes',
  profil: 'profil',
  timetable: 'timetable',
  examSchedule: 'exam-schedule',
  notes: 'notes',
  releve: 'releve',
  quitus: 'quitus',
  transport: 'transport',
  hebergement: 'hebergement',
  situation: 'situation-administrative',
  enrollments: 'enrollments',
  gradeDetail: 'grade-detail',
} as const

export type ScreenKey = keyof typeof SCREEN_CLASS

/** A skeleton's shape follows the final layout: the home band, a list, a detail, or the pile. */
export type ScreenSkeletonKind = 'home' | 'list' | 'detail' | 'stack'

export interface ScreenFrame {
  readonly className: string
  readonly skeleton: ScreenSkeletonKind
  /** The screen's real `<h1>`: the gate's first paint shows it before any read resolves. */
  readonly title?: string
  /** Every state the screen declares; the first paint names them like the Ready frame does. */
  readonly states?: readonly string[]
}

/** A screen's frame: its root class, the skeleton's shape, its real heading and declared states. */
export function frameFor(
  key: ScreenKey,
  skeleton: ScreenSkeletonKind,
  title: string,
  states?: readonly string[],
): ScreenFrame {
  return {
    className: SCREEN_CLASS[key],
    skeleton,
    title,
    ...(states === undefined ? {} : { states }),
  }
}

/**
 * The placeholder the gate paints while it asks whether the terms were accepted. It reserves the
 * same composition as the screen — the header band for `home`, the year bar and the rows for
 * `list`, two panels for `detail` — and paints the real heading so the first byte has a page
 * title. Every reserved block is a flat disabled-token fill, in both themes.
 */
export function ScreenSkeleton({
  kind = 'list',
  title,
}: {
  readonly kind?: ScreenSkeletonKind
  readonly title?: string
}) {
  const heading =
    title === undefined ? null : <h1 class="screen-skeleton-title">{title}</h1>

  if (kind === 'home') {
    return (
      <div class="screen-skeleton" data-skeleton="home">
        <div class="screen-skeleton-home">
          {heading ?? <span class="screen-skeleton-name" data-placeholder="" aria-hidden="true" />}
          <span class="screen-skeleton-year" data-placeholder="" aria-hidden="true" />
        </div>
        <div class="screen-skeleton-identity" aria-hidden="true">
          <span class="screen-skeleton-name-line" data-placeholder="" />
          <span class="screen-skeleton-line" data-placeholder="" />
          <span class="screen-skeleton-line" data-placeholder="" />
        </div>
        <span class="screen-skeleton-rows" aria-hidden="true">
          {[0, 1, 2].map((row) => (
            <span key={row} class="screen-skeleton-row" data-placeholder="" />
          ))}
        </span>
      </div>
    )
  }

  if (kind === 'stack') {
    return (
      <div class="screen-skeleton" data-skeleton="stack">
        {heading ?? <span class="screen-skeleton-header" data-placeholder="" aria-hidden="true" />}
        <span class="screen-skeleton-card" data-placeholder="" aria-hidden="true" />
        <span class="screen-skeleton-panel" data-placeholder="" aria-hidden="true" />
        <span class="screen-skeleton-panel" data-placeholder="" aria-hidden="true" />
      </div>
    )
  }

  return (
    <div class="screen-skeleton" data-skeleton={kind}>
      {heading === null ? (
        <span class="screen-skeleton-header" data-placeholder="" aria-hidden="true" />
      ) : (
        <>
          {heading}
          <span class="screen-skeleton-bar" data-placeholder="" aria-hidden="true" />
        </>
      )}
      {kind === 'detail' && (
        <span class="screen-skeleton-detail" aria-hidden="true">
          <span data-placeholder="" />
          <span data-placeholder="" />
        </span>
      )}
      <span class="screen-skeleton-rows" aria-hidden="true">
        {[0, 1, 2, 3].map((row) => (
          <span key={row} class="screen-skeleton-row" data-placeholder="" />
        ))}
      </span>
    </div>
  )
}
