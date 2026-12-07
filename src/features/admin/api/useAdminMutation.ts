// Mutation wrapper of the admin panel: toast on error, invalidate the narrowest keys, never retry.
import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query'
import i18next from 'i18next'
import { notice } from '../ui/notices'

/** Human text of a failed call: the server's message when it sent a short one, else the status or the error message. */
export function describeAdminError(err: unknown): string {
  const e = err as { response?: { status?: number; data?: unknown }; message?: string } | null
  const data = e?.response?.data
  if (typeof data === 'string' && data.length > 0 && data.length < 200 && !data.startsWith('<')) return data
  if (e?.response?.status === 403) return i18next.t('web_admin_api_error_forbidden')
  if (e?.response?.status) return i18next.t('web_admin_api_error_status', { p1: e.response.status })
  return e?.message ?? i18next.t('web_admin_api_error_generic')
}

export interface AdminMutationOptions<V, R> {
  mutationFn: (vars: V) => Promise<R>
  /** Keys to invalidate after success; pass the narrowest ones that changed. */
  invalidate?: readonly QueryKey[] | ((result: R, vars: V) => readonly QueryKey[])
  onSuccess?: (result: R, vars: V) => void
  /** Mutations with the same key share one pending state (`useIsMutating`). */
  mutationKey?: readonly unknown[]
  /** Set when the caller shows the error itself. */
  silent?: boolean
}

export function useAdminMutation<V = void, R = void>(opts: AdminMutationOptions<V, R>) {
  const qc = useQueryClient()
  return useMutation<R, unknown, V>({
    retry: false,
    mutationKey: opts.mutationKey,
    mutationFn: opts.mutationFn,
    onSuccess: async (result, vars) => {
      const keys = typeof opts.invalidate === 'function' ? opts.invalidate(result, vars) : (opts.invalidate ?? [])
      await Promise.all(keys.map((queryKey) => qc.invalidateQueries({ queryKey })))
      opts.onSuccess?.(result, vars)
    },
    onError: (err) => {
      if (!opts.silent) notice(describeAdminError(err), { kind: 'error' })
    },
  })
}
