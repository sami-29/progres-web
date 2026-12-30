/**
 * Image files shipped by `@progres/web` and their largest drawn CSS-pixel widths: Progres's own
 * mark (masthead and tab icon) and the ministry crest the printed card carries.
 * Every shipped PNG is downscaled to at most 2× its drawn width for dense displays.
 */
export const CREST_ASSETS = {
  /** Browser tab icon: the flat Progres sticker (`Shell.astro` `<link rel="icon">`, 16×16 CSS px slot). */
  favicon: {
    path: 'favicon.png',
    href: '/favicon.png',
    drawnWidth: 16,
    drawnHeight: 16,
  },
  /** Progres's mark, the tilted green sticker (`Wordmark.tsx`, 45 CSS px); an SVG, so no 2× file. */
  mark: {
    path: 'mark.svg',
    href: '/mark.svg',
  },
  /** The ministry crest on the student card (`PrintCard.tsx`, 16% of the 40 rem card pile ≈ 102 CSS px). */
  card: {
    path: 'crest.png',
    href: '/crest.png',
    drawnWidth: 102,
  },
} as const
