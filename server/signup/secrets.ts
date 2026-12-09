// The sign-up server's secrets, all derived from SIGNUP_SECRET: AES-256-GCM sealing of one-time passwords and emails, ticket and email digests, the bot-check signing keys.
import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes } from 'node:crypto'

export interface SignupSecrets {
  /** AES-256-GCM: `v1.<iv>.<tag>.<data>` in base64url. */
  seal(plain: string): string
  /** Throws when the text was changed or sealed with another secret. */
  unseal(sealed: string): string
  /** SHA-256 of a ticket (tickets are 256-bit random values, so a fast hash is enough). */
  ticketKey(ticket: string): string
  /** HMAC of an email, to find an older request from the same address without storing it readable. */
  emailKey(email: string): string
  /** Signs bot-check challenges, and their derived keys. */
  altchaSecret: string
  altchaKeySecret: string
}

const MIN_SECRET_BYTES = 32

/** Decodes SIGNUP_SECRET (base64 or base64url of at least 32 random bytes); throws with a message for the config check. */
export function decodeSignupSecret(raw: string): Buffer {
  const b = Buffer.from(raw.trim().replace(/-/g, '+').replace(/_/g, '/'), 'base64')
  if (b.length < MIN_SECRET_BYTES) throw new Error(`SIGNUP_SECRET must be at least ${MIN_SECRET_BYTES} random bytes, base64 (for example: node -e "console.log(require('crypto').randomBytes(32).toString('base64'))")`)
  return b
}

function derive(master: Buffer, info: string): Buffer {
  return Buffer.from(hkdfSync('sha256', master, Buffer.alloc(0), `wholphin-web signup ${info}`, 32))
}

const b64u = (b: Buffer) => b.toString('base64url')

export function createSignupSecrets(master: Buffer): SignupSecrets {
  const sealKey = derive(master, 'seal v1')
  const emailMac = derive(master, 'email v1')
  return {
    seal(plain) {
      const iv = randomBytes(12)
      const c = createCipheriv('aes-256-gcm', sealKey, iv)
      const data = Buffer.concat([c.update(plain, 'utf8'), c.final()])
      return `v1.${b64u(iv)}.${b64u(c.getAuthTag())}.${b64u(data)}`
    },
    unseal(sealed) {
      const [v, iv, tag, data] = sealed.split('.')
      if (v !== 'v1' || !iv || !tag || data === undefined) throw new Error('Not a sealed value')
      const d = createDecipheriv('aes-256-gcm', sealKey, Buffer.from(iv, 'base64url'))
      d.setAuthTag(Buffer.from(tag, 'base64url'))
      return Buffer.concat([d.update(Buffer.from(data, 'base64url')), d.final()]).toString('utf8')
    },
    ticketKey: (ticket) => createHash('sha256').update(ticket, 'utf8').digest('hex'),
    emailKey: (email) => createHmac('sha256', emailMac).update(email, 'utf8').digest('hex'),
    altchaSecret: b64u(derive(master, 'altcha v1')),
    altchaKeySecret: b64u(derive(master, 'altcha key v1')),
  }
}
