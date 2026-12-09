// Sizes on the admin pages as design D writes them: the app's binary units with up to two decimals, none when whole ("968 GiB", "156.84 GiB").
import { BYTE_SUFFIXES } from '../../../lib/format'

export function adminBytes(bytes: number, locale?: string): string {
  let unit = 0
  let count = bytes
  // the next unit from 1000 on: "0.98 TiB", never "1,006.85 GiB" (audit F25)
  while (count >= 1000 && unit + 1 < BYTE_SUFFIXES.length) {
    count /= 1024
    unit++
  }
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(count)} ${BYTE_SUFFIXES[unit]}`
}
