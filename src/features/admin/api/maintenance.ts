// The Maintenance pages' server data: one scheduled task and its triggers, the backups (list, details, create, restore) and the log files (list and text).
import type { BackupManifestDto, LogFile, TaskInfo, TaskTriggerInfo } from '@jellyfin/sdk/lib/generated-client/models'
import { getBackupApi } from '@jellyfin/sdk/lib/utils/api/backup-api'
import { getScheduledTaskApi } from '@jellyfin/sdk/lib/utils/api/scheduled-task-api'
import { getSystemApi } from '@jellyfin/sdk/lib/utils/api/system-api'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useApi } from '../../../api/session'
import { adminKey, adminKeys } from './keys'
import { rawRequest } from './raw'
import { POLL_MS, SLOW_POLL_MS, useAdminLiveStore } from './liveStore'
import { useAdminMutation } from './useAdminMutation'

export const maintenanceKeys = {
  task: (id: string) => adminKey('task', id),
  backups: () => adminKey('backups'),
  backup: (path: string) => adminKey('backups', 'one', path),
  logs: () => adminKey('logs'),
  log: (name: string) => adminKey('logs', 'text', name),
}

/** One task, refreshed often while it runs (the socket also pushes the list). */
export function useTask(taskId: string): UseQueryResult<TaskInfo> {
  const api = useApi()
  const socketUp = useAdminLiveStore((s) => s.socketUp)
  return useQuery({
    queryKey: maintenanceKeys.task(taskId),
    queryFn: async () => (await getScheduledTaskApi(api).getTask({ taskId })).data,
    refetchInterval: (q) => (q.state.data?.State === 'Running' ? 2000 : socketUp ? SLOW_POLL_MS : POLL_MS.tasks),
  })
}

/** Replaces the task's triggers (the server takes the whole list). */
export function useSetTriggers(taskId: string) {
  const api = useApi()
  return useAdminMutation<TaskTriggerInfo[]>({
    mutationFn: async (triggers) => {
      await getScheduledTaskApi(api).updateTask({ taskId, taskTriggerInfo: triggers })
    },
    invalidate: [maintenanceKeys.task(taskId), adminKeys.tasks()],
  })
}

export function useBackups(): UseQueryResult<BackupManifestDto[]> {
  const api = useApi()
  return useQuery({ queryKey: maintenanceKeys.backups(), queryFn: async () => (await getBackupApi(api).listBackups()).data })
}

export function useBackupDetails(path: string | null): UseQueryResult<BackupManifestDto> {
  const api = useApi()
  return useQuery({ queryKey: maintenanceKeys.backup(path ?? ''), enabled: !!path, queryFn: async () => (await getBackupApi(api).getBackup({ path: path! })).data })
}

/** Creates a backup (the database always; metadata, subtitles and trickplay when asked). It can take minutes. */
export function useCreateBackup() {
  const api = useApi()
  return useAdminMutation<{ Metadata: boolean; Subtitles: boolean; Trickplay: boolean }, BackupManifestDto>({
    mutationFn: async (o) => (await getBackupApi(api).createBackup({ backupOptionsDto: { ...o, Database: true } }, { timeout: 30 * 60_000 })).data,
    invalidate: [maintenanceKeys.backups()],
  })
}

/** Starts a restore: the server replaces its data and restarts. */
export function useRestoreBackup() {
  const api = useApi()
  return useAdminMutation<string>({
    mutationFn: async (archive) => {
      await getBackupApi(api).startRestoreBackup({ backupRestoreRequestDto: { ArchiveFileName: archive } })
    },
  })
}

export function useLogFiles(): UseQueryResult<LogFile[]> {
  const api = useApi()
  return useQuery({ queryKey: maintenanceKeys.logs(), queryFn: async () => (await getSystemApi(api).getServerLogs()).data, refetchInterval: 60_000 })
}

/** The whole text of a log file (the server sends it all). */
export function useLogText(name: string, enabled: boolean): UseQueryResult<string> {
  const api = useApi()
  return useQuery({
    queryKey: maintenanceKeys.log(name),
    enabled,
    queryFn: async () => String((await rawRequest<string>(api, { method: 'GET', url: '/System/Logs/Log', params: { name }, responseType: 'text' })).data),
    staleTime: 30_000,
  })
}
