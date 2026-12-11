import { describe, expect, it } from 'vitest'
import app from '../../app.json'
import manifest from '../../package.json'

const SECURE_STORE_PLUGIN = 'expo-secure-store'

const pluginName = (plugin: unknown): string | undefined =>
  typeof plugin === 'string'
    ? plugin
    : Array.isArray(plugin) && typeof plugin[0] === 'string'
      ? plugin[0]
      : undefined

const secureStorePlugins = () =>
  app.expo.plugins.filter((plugin) => pluginName(plugin) === SECURE_STORE_PLUGIN)

const secureStoreOptions = (): Record<string, unknown> => {
  const plugin = secureStorePlugins()[0]
  const options = Array.isArray(plugin) ? plugin[1] : undefined
  return (options ?? {}) as Record<string, unknown>
}

describe('secure storage configuration', () => {
  it('excludes the secure store from Android device backup', () => {
    // A later config must not add its own Android backup rules: expo-secure-store only
    // warns when another rule exists, so the exclusion could silently stop applying.
    const plugins = secureStorePlugins()
    expect(plugins).toHaveLength(1)
    expect(plugins[0]).toEqual([
      SECURE_STORE_PLUGIN,
      { configureAndroidBackup: true, faceIDPermission: false },
    ])
  })

  it('lets no Android config or plugin replace the backup exclusion', () => {
    const android = (app.expo.android ?? {}) as Record<string, unknown>
    // The whole app is out of Auto Backup, so no narrower rule may be added: expo-secure-store
    // only warns when another rule exists, and a second rule silently disables its exclusion.
    const otherBackupKeys = Object.keys(android).filter(
      (key) => /backup|extraction/i.test(key) && key !== 'allowBackup',
    )
    expect(otherBackupKeys).toEqual([])

    const conflictingPlugins = app.expo.plugins
      .map(pluginName)
      .filter((name): name is string => name !== undefined)
      .filter(
        (name) => name !== SECURE_STORE_PLUGIN && /secure.?store|backup/i.test(name),
      )
    expect(conflictingPlugins).toEqual([])
  })

  it('keeps the on-disk query cache out of Android device backup', () => {
    // The Saved copy persists student data to `files/SQLite`, which Auto Backup would carry to
    // another phone in plain SQLite. Turning backup off for the app is the exclusion; the iOS
    // side cannot be excluded from `app.json` and relies on the device token instead (ADR 0004).
    expect((app.expo.android as { allowBackup?: boolean }).allowBackup).toBe(false)
  })

  it('has no biometric gate on the Credential', () => {
    expect(Object.keys(manifest.dependencies)).not.toContain('expo-local-authentication')
    expect(app.expo.ios).not.toHaveProperty('faceIDPermission')
    // expo-secure-store injects a default NSFaceIDUsageDescription unless the plugin
    // opts out, so the built Info.plist must inherit no Face ID declaration.
    const ios = app.expo.ios as { infoPlist?: Record<string, unknown> }
    expect(ios.infoPlist ?? {}).not.toHaveProperty('NSFaceIDUsageDescription')
    expect(JSON.stringify(app)).not.toContain('NSFaceIDUsageDescription')
    expect(secureStoreOptions()).toMatchObject({ faceIDPermission: false })
  })
})
