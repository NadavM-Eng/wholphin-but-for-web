// The asking device's label from its User-Agent, mapped onto the closed browser x system list: the server names a device with it, and the Quick Connect dialog shows the same words for itself.
import type { QcBrowser, QcDevice, QcSystem } from './types.ts'

/**
 * Security review 4, Q1: the label is built from the User-Agent and mapped onto a closed list, so nothing the asking
 * device writes reaches a pop-up or a phone. Order matters: TVs before Android and Linux, Edge and Opera before Chrome.
 */
export function deviceFromUserAgent(ua: string | undefined | null): QcDevice {
  const s = (ua ?? '').slice(0, 512)
  let system: QcSystem = 'other'
  if (/SmartTV|SMART-TV|Tizen|Web0S|WebOS|NetCast|BRAVIA|HbbTV|Android TV|GoogleTV|AFT[A-Z]|CrKey|AppleTV|Roku|PlayStation|Xbox|Viera|AQUOS/i.test(s)) system = 'tv'
  else if (/iPhone|iPad|iPod/.test(s)) system = 'ios'
  else if (/Android/.test(s)) system = 'android'
  else if (/CrOS/.test(s)) system = 'chromeos'
  else if (/Windows/.test(s)) system = 'windows'
  else if (/Macintosh|Mac OS X/.test(s)) system = 'macos'
  else if (/Linux|X11/.test(s)) system = 'linux'
  let browser: QcBrowser = 'other'
  if (/SamsungBrowser\//.test(s)) browser = 'samsung'
  else if (/OPR\/|OPT\/|Opera/.test(s)) browser = 'opera'
  else if (/Edg(?:e|A|iOS)?\//.test(s)) browser = 'edge'
  else if (/Firefox\/|FxiOS\//.test(s)) browser = 'firefox'
  else if (/Chrome\/|CriOS\/|Chromium\//.test(s)) browser = 'chrome'
  else if (/Safari\//.test(s) && /Version\//.test(s)) browser = 'safari'
  return { browser, system }
}
