// React hook that loads the admin texts when `enabled` and tells when they are in the bundle.
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { loadAdminTexts } from './adminTexts'

/** True once the admin texts are available. Loading starts when `enabled` is true (default). */
export function useAdminTexts(enabled = true): boolean {
  const { i18n } = useTranslation()
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (!enabled) return
    let live = true
    loadAdminTexts(i18n)
      .then(() => live && setReady(true))
      // texts missing: show the keys rather than nothing; the next mount retries
      .catch(() => live && setReady(true))
    return () => {
      live = false
    }
  }, [enabled, i18n])
  return enabled && ready
}
