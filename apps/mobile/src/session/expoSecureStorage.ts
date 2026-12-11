import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'
import { createExpoSecureStorage } from './createExpoSecureStorage'

/**
 * The device keychain/Keystore. Default accessibility (`WHEN_UNLOCKED`) and no
 * user-authentication requirement, so there is no biometric gate (ADR 0003). On iOS the
 * entry is `THIS_DEVICE_ONLY`, so a restored backup signs out rather than restoring the
 * Credential. On Android the `expo-secure-store` config plugin excludes the entry from
 * Auto Backup; a later config must not add its own backup rules, because the plugin only
 * warns in that case and the exclusion can stop applying silently.
 */
export const expoSecureStorage = createExpoSecureStorage({
  store: SecureStore,
  platform: Platform.OS,
  thisDeviceOnly: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
})
