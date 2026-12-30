/**
 * Android 15 breaks lines by the ink of the letters, but React Native sizes a label by their
 * advance widths. An Arabic letter's ink runs past its advance, so a label sized to its own words
 * came up a pixel short and its last word fell onto a second line: the student card read
 * "تاريخ و مكان" without "الميلاد" (#57). Breaking by advances again makes the two agree.
 * Expo prebuild regenerates `res/values/styles.xml`, so the setting lives here.
 */
const { AndroidConfig, withAndroidStyles } = require('expo/config-plugins')

const TEXT_STYLE = { name: 'AppTextView', parent: 'Widget.AppCompat.TextView' }

function breakLinesByAdvance(styles) {
  const withTextStyle = AndroidConfig.Styles.assignStylesValue(styles, {
    add: true,
    parent: TEXT_STYLE,
    name: 'android:useBoundsForWidth',
    value: 'false',
  })
  return AndroidConfig.Styles.assignStylesValue(withTextStyle, {
    add: true,
    parent: AndroidConfig.Styles.getAppThemeGroup(),
    name: 'android:textViewStyle',
    value: `@style/${TEXT_STYLE.name}`,
  })
}

module.exports = function withArabicTextWidth(config) {
  return withAndroidStyles(config, (config) => {
    config.modResults = breakLinesByAdvance(config.modResults)
    return config
  })
}
module.exports.breakLinesByAdvance = breakLinesByAdvance
