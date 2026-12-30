import { memo } from 'react'
import { StyleSheet, View } from 'react-native'
import type { QrSymbol } from '../qr'
import { studentCard } from '../theme'

export interface QrCodeProps {
  readonly symbol: QrSymbol
  /** The square the code is drawn in; modules are rounded to a whole pixel count. */
  readonly size: number
  readonly label: string
}

/** The whole pixels one module takes when the code is drawn in a square of `size`. */
export const moduleSize = (symbol: QrSymbol, size: number): number =>
  Math.max(1, Math.floor(size / symbol.size))

/**
 * A QR code as a grid of modules. React Native has no canvas, so the matrix the shared encoder
 * produces is painted directly: no native module, no extra dependency, and it works offline and
 * in a Saved copy because the symbol comes from the cache's own payload.
 */
export const QrCode = memo(function QrCode({ symbol, size, label }: QrCodeProps) {
  const module = moduleSize(symbol, size)
  const drawn = module * symbol.size
  const rows = []
  for (let row = 0; row < symbol.size; row += 1) {
    const cells = []
    for (let column = 0; column < symbol.size; column += 1) {
      const dark = symbol.modules[row * symbol.size + column] === true
      cells.push(
        <View
          key={column}
          style={[
            styles.module,
            { width: module, height: module },
            dark ? styles.dark : styles.light,
          ]}
        />,
      )
    }
    rows.push(
      <View key={row} style={styles.row}>
        {cells}
      </View>,
    )
  }
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={[styles.frame, { width: drawn, height: drawn }]}
      testID="qr-code"
    >
      {rows}
    </View>
  )
})

const styles = StyleSheet.create({
  frame: {
    backgroundColor: studentCard.qrGround,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
  },
  module: {
    // Whole pixels keep a 33-module code from blurring at 1x.
  },
  dark: {
    backgroundColor: studentCard.ink,
  },
  light: {
    backgroundColor: studentCard.qrGround,
  },
})
