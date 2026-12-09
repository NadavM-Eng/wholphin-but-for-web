// Pure reducer that turns one admin socket message into cache writes, invalidations and live-store flags (plan 3.5).
import type { PluginInfo, SessionInfoDto, TaskInfo } from '@jellyfin/sdk/lib/generated-client/models'
import type { OutboundWebSocketMessage } from '@jellyfin/sdk/lib/generated-client/models/outbound-web-socket-message'
import type { QueryClient, QueryKey } from '@tanstack/react-query'
import { adminKeys, liveTargets } from './keys'
import { ACTIVE_WITHIN_SECONDS, type ServerPowerState } from './liveStore'

export type LiveMessage = OutboundWebSocketMessage

/** Where a message lands. Tests give it a fake; the app gives it `queryClientSink`. */
export interface LiveSink {
  /** `updater` gets the cached value (or undefined) and returns the new one. */
  update: <T>(key: QueryKey, updater: (prev: T | undefined) => T | undefined) => void
  invalidate: (key: QueryKey) => void
  flags: (patch: { restartRequired?: boolean }) => void
  /** A restart or shutdown message: the machine of `liveStore.reducePower` takes it from here. */
  power: (state: Exclude<ServerPowerState, 'running'>, at: number) => void
}

export type PackageInstallState = 'installing' | 'completed' | 'failed' | 'cancelled'
export interface PackageInstallEntry {
  state: PackageInstallState
  name: string | null
  version: string | null
}
export type PackageInstalls = Record<string, PackageInstallEntry>
/** Percent (0..100) of running library refreshes, by item id. */
export type RefreshProgressMap = Record<string, number>

const PACKAGE_STATES: Record<string, PackageInstallState> = {
  PackageInstalling: 'installing',
  PackageInstallationCompleted: 'completed',
  PackageInstallationFailed: 'failed',
  PackageInstallationCancelled: 'cancelled',
}

/** Marks a task as finished from a `ScheduledTaskEnded` result (matched by key, else by id). */
function finishTask(
  tasks: TaskInfo[] | undefined,
  result: { Key?: string | null; Id?: string | null } & Record<string, unknown>,
): TaskInfo[] | undefined {
  if (!tasks) return tasks
  return tasks.map((t) => {
    const same = (result.Key && t.Key === result.Key) || (!result.Key && result.Id && t.Id === result.Id)
    if (!same) return t
    const { CurrentProgressPercentage: _progress, ...rest } = t
    return { ...rest, State: 'Idle', LastExecutionResult: result as TaskInfo['LastExecutionResult'] }
  })
}

/** Keeps the sessions the HTTP read would list: active within `ACTIVE_WITHIN_SECONDS` of `nowMs` (the socket push is unfiltered). */
export function activeSessions(sessions: readonly SessionInfoDto[], nowMs: number): SessionInfoDto[] {
  return sessions.filter((s) => {
    if (!s.LastActivityDate) return true
    const last = Date.parse(s.LastActivityDate)
    return Number.isNaN(last) || nowMs - last <= ACTIVE_WITHIN_SECONDS * 1000
  })
}

/** The devices of a session list, as one comparable string. */
const deviceSet = (sessions: readonly SessionInfoDto[]) => [...new Set(sessions.map((s) => s.DeviceId ?? ''))].sort().join(',')

const invalidateAll = (sink: LiveSink, keys: readonly QueryKey[]) => {
  for (const key of keys) sink.invalidate(key)
}

export function applyLiveMessage(msg: LiveMessage, sink: LiveSink, nowMs: number = Date.now()): void {
  switch (msg.MessageType) {
    case 'Sessions': {
      const next = activeSessions(msg.Data ?? [], nowMs)
      const seen = { before: null as string | null }
      sink.update<SessionInfoDto[]>(adminKeys.sessions(), (prev) => {
        seen.before = prev ? deviceSet(prev) : null
        return next
      })
      // playback progress arrives here too; the device lists are read again only when a device came or went
      if (seen.before !== deviceSet(next)) invalidateAll(sink, liveTargets.devices())
      return
    }
    case 'ScheduledTasksInfo':
      sink.update<TaskInfo[]>(adminKeys.tasks(), () => msg.Data ?? [])
      return
    case 'ScheduledTaskEnded':
      if (msg.Data) {
        const result = msg.Data as unknown as Parameters<typeof finishTask>[1]
        sink.update<TaskInfo[]>(adminKeys.tasks(), (prev) => finishTask(prev, result))
      }
      sink.invalidate(adminKeys.tasks())
      invalidateAll(sink, liveTargets.afterTask())
      return
    case 'ActivityLogEntry':
      // Probe T2: Data is an empty array although new rows exist, so this only means "refetch page 1". A probe on
      // 10.11 (2026-12-08): new account, password change, deleted account, sign-in and sign-out each send one, while a
      // changed policy, a renamed account or device and a deleted device send nothing at all (those refresh when the
      // admin comes back to the tab). So every page about people is read again.
      sink.invalidate(adminKeys.activityArea())
      invalidateAll(sink, liveTargets.people())
      return
    case 'UserUpdated':
    case 'UserDeleted':
      // Jellyfin sends these only to the changed account's own sessions, so here they are about the admin's own account
      invalidateAll(sink, liveTargets.users())
      return
    case 'LibraryChanged':
      invalidateAll(sink, liveTargets.libraries())
      return
    case 'TimerCreated':
    case 'TimerCancelled':
    case 'SeriesTimerCreated':
    case 'SeriesTimerCancelled':
      invalidateAll(sink, liveTargets.liveTv())
      return
    case 'RefreshProgress': {
      const data = msg.Data ?? {}
      const itemId = data.ItemId
      const percent = Number(data.Progress)
      if (!itemId || Number.isNaN(percent)) return
      sink.update<RefreshProgressMap>(adminKeys.refreshProgress(), (prev) => {
        const next = { ...prev }
        if (percent >= 100) delete next[itemId]
        else next[itemId] = percent
        return next
      })
      return
    }
    case 'RestartRequired':
      sink.flags({ restartRequired: true })
      sink.invalidate(adminKeys.systemInfo())
      return
    case 'ServerRestarting':
      sink.power('restarting', nowMs)
      return
    case 'ServerShuttingDown':
      sink.power('shuttingDown', nowMs)
      return
    case 'PackageInstalling':
    case 'PackageInstallationCompleted':
    case 'PackageInstallationFailed':
    case 'PackageInstallationCancelled': {
      const info = msg.Data
      const id = info?.Guid ?? info?.Name
      if (!info || !id) return
      const state = PACKAGE_STATES[msg.MessageType]
      sink.update<PackageInstalls>(adminKeys.packageInstalls(), (prev) => ({
        ...prev,
        [id]: { state, name: info.Name ?? null, version: info.Version ?? null },
      }))
      if (state === 'completed') {
        sink.invalidate(adminKeys.plugins())
        sink.invalidate(adminKeys.systemInfo())
      }
      return
    }
    case 'PackageUninstalled': {
      const plugin: PluginInfo | undefined = msg.Data
      sink.update<PluginInfo[]>(adminKeys.plugins(), (prev) =>
        prev && plugin?.Id ? prev.filter((p) => p.Id !== plugin.Id) : prev,
      )
      sink.invalidate(adminKeys.plugins())
      sink.invalidate(adminKeys.systemInfo())
      return
    }
    default:
      return
  }
}

/** Invalidations of one key that arrive within this window are done once, at its end (bursts of messages). */
export const INVALIDATE_COALESCE_MS = 400

/**
 * The sink that writes into a React Query client and the live store. An invalidation refetches only the queries on
 * screen and keeps showing their data until the new answer is in, so a page changes in place.
 */
export function queryClientSink(qc: QueryClient, setFlags: LiveSink['flags'], setPower: LiveSink['power']): LiveSink {
  const pending = new Map<string, ReturnType<typeof setTimeout>>()
  return {
    update: (key, updater) => {
      qc.setQueryData(key, (prev: unknown) => updater(prev as never))
    },
    invalidate: (key) => {
      const id = JSON.stringify(key)
      if (pending.has(id)) return
      pending.set(
        id,
        setTimeout(() => {
          pending.delete(id)
          void qc.invalidateQueries({ queryKey: key })
        }, INVALIDATE_COALESCE_MS),
      )
    },
    flags: setFlags,
    power: setPower,
  }
}
