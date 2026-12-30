/**
 * Release-build size settings for the Android APK (BENCHMARKS.md, "Mobile install size").
 * Expo prebuild regenerates `android/gradle.properties`, so the settings live here rather than
 * in the generated file. They do not change app behaviour: R8 and resource shrinking remove
 * unused Java/resources, the bundle compression trades a little startup CPU for APK bytes, and
 * the app renders neither GIF nor WebP, so Fresco's codecs for them are not packaged.
 * `expo.useLegacyPackaging` compresses the native `.so` libraries inside the APK so the download
 * shrinks; the cost is that Android unpacks those libraries on install, so the app takes more
 * room on the phone.
 */
const { withGradleProperties } = require('expo/config-plugins')

const PROPERTIES = {
  'android.enableMinifyInReleaseBuilds': 'true',
  'android.enableShrinkResourcesInReleaseBuilds': 'true',
  'android.enableR8.fullMode': 'true',
  'android.enableBundleCompression': 'true',
  'expo.gif.enabled': 'false',
  'expo.webp.enabled': 'false',
  'expo.useLegacyPackaging': 'true',
}

module.exports = function withAndroidSize(config) {
  return withGradleProperties(config, (config) => {
    for (const [key, value] of Object.entries(PROPERTIES)) {
      const existing = config.modResults.find(
        (item) => item.type === 'property' && item.key === key,
      )
      if (existing === undefined) config.modResults.push({ type: 'property', key, value })
      else existing.value = value
    }
    return config
  })
}
