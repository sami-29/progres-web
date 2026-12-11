/**
 * Minimal ambient types for `react-dom/client`, used only by Vitest component tests that mount
 * the React tree under happy-dom without adding `@types/react-dom` to the mobile app.
 */
declare module 'react-dom/client' {
  import type { ReactNode } from 'react'

  export interface Root {
    render(children: ReactNode): void
    unmount(): void
  }

  export function createRoot(container: unknown): Root
}
