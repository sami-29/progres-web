/**
 * Ministry crest files shipped by `@progres/web` and their largest drawn CSS-pixel widths.
 * Every shipped PNG is downscaled to at most 2× its drawn width for dense displays.
 */
export const CREST_ASSETS = {
  /** Browser tab icon (`Shell.astro` `<link rel="icon">`, 16×16 CSS px slot). */
  favicon: {
    path: 'favicon.png',
    href: '/favicon.png',
    drawnWidth: 16,
    drawnHeight: 16,
  },
  /**
   * Card & masthead crest (`PrintCard.tsx`, the logo slot at 16% of the 40 rem `Cartes` container ≈ 102 CSS px;
   * the masthead `Wordmark.tsx` draws the same file at 45 px).
   */
  card: {
    path: 'crest.png',
    href: '/crest.png',
    drawnWidth: 102,
  },
} as const
