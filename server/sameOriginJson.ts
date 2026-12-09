// The cross-site guard for our own JSON API (/wh-api/signup, /wh-api/qc): writes only from our own origin, and only as JSON, so no other website can make its visitors' browsers write here.
import type { MiddlewareHandler } from 'hono'
import type { ServerConfig } from './config.ts'
import { requestHosts } from './requestInfo.ts'

/**
 * Browsers always send Origin on POST, PUT and DELETE; a foreign one is refused (the Seerr proxy's rule). POST and PUT
 * must also say `application/json`: a `text/plain` POST needs no preflight, so without this check any page could send
 * one (security review 4, Q6). Answers are `{ code, message }` like the rest of our API.
 */
export function sameOriginJson(cfg: Pick<ServerConfig, 'trustProxy'>): MiddlewareHandler {
  return async (c, next) => {
    const m = c.req.method
    if (m === 'POST' || m === 'PUT' || m === 'DELETE') {
      const origin = c.req.header('origin')
      if (origin) {
        let host = ''
        try {
          host = new URL(origin).host.toLowerCase()
        } catch {
          // invalid: refused below
        }
        if (!host || !requestHosts(c, cfg).includes(host)) return c.json({ code: 'cross_origin', message: 'Requests from other sites are refused' }, 403)
      }
      if (m !== 'DELETE' && !(c.req.header('content-type') ?? '').toLowerCase().startsWith('application/json')) {
        return c.json({ code: 'invalid', message: 'Send JSON' }, 400)
      }
    }
    await next()
  }
}
