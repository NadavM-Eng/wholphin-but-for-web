// The functions behind the quick actions' `run` ids: each one calls its mutation hook (a confirmation has already been answered).
import { useMemo } from 'react'
import { useRefreshLibraries, useRestartServer, useShutdownServer } from '../api/serverActions'
import type { QuickRunId } from './quickActions'

export function useQuickActionRunners(): Record<QuickRunId, () => void> {
  const refresh = useRefreshLibraries()
  const restart = useRestartServer()
  const shutdown = useShutdownServer()
  const { mutate: doRefresh } = refresh
  const { mutate: doRestart } = restart
  const { mutate: doShutdown } = shutdown
  return useMemo(
    () => ({
      refreshLibraries: () => doRefresh(),
      restart: () => doRestart(),
      shutdown: () => doShutdown(),
    }),
    [doRefresh, doRestart, doShutdown],
  )
}
