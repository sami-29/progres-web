import type { Messages } from './messages'

// Makes every `t` call in the workspace typed against the French catalogue, so
// a string that is not an app-owned key — an upstream field or message — is a
// compile error rather than a lookup that echoes the text back.
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation'
    resources: {
      translation: Messages
    }
  }
}
