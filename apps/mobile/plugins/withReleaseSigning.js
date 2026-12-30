/**
 * Signs the Android release with the app's own key. Android only installs an update signed with
 * the key of the version already on the phone, and the template signs releases with the public
 * debug key, so an APK built that way must not be handed out (#57).
 *
 * The key stays out of the repo: `PROGRES_SIGNING` names a properties file with `storeFile`,
 * `storePassword`, `keyAlias` and `keyPassword`. Without it the release keeps the debug key, which
 * is enough to measure or try a build. `scripts/build-release-apk.sh` refuses such an APK.
 * Expo prebuild regenerates `app/build.gradle`, so the setting lives here.
 */
const { withAppBuildGradle } = require('expo/config-plugins')

const RELEASE_CONFIG = `    signingConfigs {
        release {
            def signingPath = System.getenv('PROGRES_SIGNING')
            if (signingPath) {
                def signing = new Properties()
                new File(signingPath).withInputStream { signing.load(it) }
                storeFile new File(signing.getProperty('storeFile'))
                storePassword signing.getProperty('storePassword')
                keyAlias signing.getProperty('keyAlias')
                keyPassword signing.getProperty('keyPassword')
            }
        }
`

const RELEASE_BUILD_TYPE = /(\n {8}release \{(?:(?!\n {8}\})[\s\S])*?signingConfig )signingConfigs\.debug/u

function signRelease(gradle) {
  if (gradle.includes('PROGRES_SIGNING')) return gradle
  const buildTypes = gradle.indexOf('buildTypes {')
  const head = gradle.slice(0, buildTypes)
  const tail = gradle.slice(buildTypes)
  if (buildTypes < 0 || !head.includes('    signingConfigs {\n') || !RELEASE_BUILD_TYPE.test(tail)) {
    throw new Error('withReleaseSigning: the generated app/build.gradle no longer has the shape this plugin edits')
  }
  return (
    head.replace('    signingConfigs {\n', () => RELEASE_CONFIG) +
    tail.replace(
      RELEASE_BUILD_TYPE,
      "$1System.getenv('PROGRES_SIGNING') ? signingConfigs.release : signingConfigs.debug",
    )
  )
}

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (config) => {
    config.modResults.contents = signRelease(config.modResults.contents)
    return config
  })
}
module.exports.signRelease = signRelease
