import type { Context } from 'hono'
import type { ServerConfig } from './config.ts'

interface NodeEnv {
  incoming?: { socket?: { remoteAddress?: string; encrypted?: boolean } }
}

function first(v: string | undefined): string | undefined {
  return v?.split(',')[0]?.trim() || undefined
}

export function remoteAddress(c: Context): string | undefined {
  return (c.env as NodeEnv | undefined)?.incoming?.socket?.remoteAddress
}

export function requestIsHttps(c: Context, cfg: Pick<ServerConfig, 'trustProxy'>): boolean {
  if (cfg.trustProxy) {
    const p = first(c.req.header('x-forwarded-proto'))
    if (p) return p.toLowerCase() === 'https'
  }
  return !!(c.env as NodeEnv | undefined)?.incoming?.socket?.encrypted
}

/** Hosts the browser may legitimately have used for this request (own Host, plus the proxy's). */
export function requestHosts(c: Context, cfg: Pick<ServerConfig, 'trustProxy'>): string[] {
  const hosts = [c.req.header('host')]
  if (cfg.trustProxy) hosts.push(first(c.req.header('x-forwarded-host')))
  return hosts.filter((h): h is string => !!h).map((h) => h.toLowerCase())
}

/**
 * The client's address for rate limits: with a trusted proxy, the right-most X-Forwarded-For entry (the one the proxy
 * itself added, so a client cannot choose it), else the socket's. The Seerr proxy's first-entry reading is not used here.
 */
export function clientAddress(c: Context, cfg: Pick<ServerConfig, 'trustProxy'>): string {
  if (cfg.trustProxy) {
    const parts = (c.req.header('x-forwarded-for') ?? '').split(',').map((p) => p.trim()).filter(Boolean)
    const last = parts[parts.length - 1]
    if (last) return last.toLowerCase()
  }
  return remoteAddress(c) ?? 'unknown'
}
