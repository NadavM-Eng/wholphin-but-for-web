// Mutations that act on the server from the Overview: start or stop a scheduled task, restart, shut down. Callers put each behind a confirmation dialog.
import type { PlaystateCommand } from '@jellyfin/sdk/lib/generated-client/models'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import { getScheduledTaskApi } from '@jellyfin/sdk/lib/utils/api/scheduled-task-api'
import { getSessionApi } from '@jellyfin/sdk/lib/utils/api/session-api'
import { getSystemApi } from '@jellyfin/sdk/lib/utils/api/system-api'
import { isAxiosError } from 'axios'
import { useApi } from '../../../api/session'
import { adminKeys } from './keys'
import { dispatchPower } from './liveStore'
import { useAdminMutation } from './useAdminMutation'

/** `POST /ScheduledTasks/Running/{id}`. */
export function useStartTask() {
  const api = useApi()
  return useAdminMutation<string>({
    mutationFn: async (taskId) => {
      await getScheduledTaskApi(api).startTask({ taskId })
    },
    invalidate: [adminKeys.tasks()],
  })
}

/** `DELETE /ScheduledTasks/Running/{id}`. */
export function useStopTask() {
  const api = useApi()
  return useAdminMutation<string>({
    mutationFn: async (taskId) => {
      await getScheduledTaskApi(api).stopTask({ taskId })
    },
    invalidate: [adminKeys.tasks()],
  })
}

/** Restart and Shut down share one pending state: while either is in flight, both buttons wait. */
export const POWER_MUTATION_KEY = ['admin', 'power'] as const

/**
 * The server may drop the connection before it answers a restart or a shutdown: a network error with no response then
 * means the request got through, so it counts as sent (no error toast).
 */
export function connectionDropped(err: unknown): boolean {
  return isAxiosError(err) && err.response == null
}

async function sentOrDropped(send: () => Promise<unknown>): Promise<void> {
  try {
    await send()
  } catch (err) {
    if (!connectionDropped(err)) throw err
  }
}

/** `POST /System/Restart`. The server answers (or drops the connection) and goes down; the live store shows "restarting" until it is seen back. */
export function useRestartServer() {
  const api = useApi()
  return useAdminMutation({
    mutationKey: POWER_MUTATION_KEY,
    mutationFn: () => sentOrDropped(() => getSystemApi(api).restartApplication()),
    onSuccess: () => dispatchPower({ type: 'set', state: 'restarting', at: Date.now() }),
  })
}

/** `POST /System/Shutdown`. Same as restart, but the server stays down. */
export function useShutdownServer() {
  const api = useApi()
  return useAdminMutation({
    mutationKey: POWER_MUTATION_KEY,
    mutationFn: () => sentOrDropped(() => getSystemApi(api).shutdownApplication()),
    onSuccess: () => dispatchPower({ type: 'set', state: 'shuttingDown', at: Date.now() }),
  })
}

/** `POST /Library/Refresh`: scans every library. The scan shows up as a running task (the socket pushes it; the tasks are also read again). */
export function useRefreshLibraries() {
  const api = useApi()
  return useAdminMutation({
    mutationFn: async () => {
      await getLibraryApi(api).refreshLibrary()
    },
    invalidate: [adminKeys.tasks()],
  })
}

/** `POST /Sessions/{id}/Playing/{command}`: Pause, Unpause or Stop a session. */
export function usePlaystateCommand() {
  const api = useApi()
  return useAdminMutation<{ sessionId: string; command: PlaystateCommand }>({
    mutationFn: async ({ sessionId, command }) => {
      await getSessionApi(api).sendPlaystateCommand({ sessionId, command })
    },
    invalidate: [adminKeys.sessions()],
  })
}

/** `POST /Sessions/{id}/Message`: shows a message on the session's device. */
export function useSendSessionMessage() {
  const api = useApi()
  return useAdminMutation<{ sessionId: string; header?: string; text: string; timeoutMs?: number }>({
    mutationFn: async ({ sessionId, header, text, timeoutMs }) => {
      await getSessionApi(api).sendMessageCommand({
        sessionId,
        messageCommand: { Header: header, Text: text, TimeoutMs: timeoutMs },
      })
    },
  })
}
