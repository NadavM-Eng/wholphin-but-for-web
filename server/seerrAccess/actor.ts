// Who our server acts as in Seerr: a Seerr user id minted only by viewerActor.ts (the matched viewer) or ownerActor.ts (Seerr's owner, admin routes only); the Seerr client refuses anything else.

/** Design: docs/spec/auth/seerr-no-sign-in-plan.md 2; security review 9, M2 (two builders, kept apart, no default). */
export interface SeerrActor {
  readonly kind: 'viewer' | 'owner'
  readonly seerrUserId: number
}

const minted = new WeakSet<SeerrActor>()

/** Only viewerActor.ts and ownerActor.ts call this (a test checks who imports this module). */
export function mintActor(kind: SeerrActor['kind'], seerrUserId: number): SeerrActor {
  // Seerr reads a missing or empty X-Api-User as user 1, and Number() accepts " 5 ", "0x5" and "5.0": a plain positive integer only
  if (!Number.isSafeInteger(seerrUserId) || seerrUserId < 1) throw new Error('Not a Seerr user id')
  if (kind === 'owner' && seerrUserId !== 1) throw new Error('The owner is Seerr user 1')
  const a = Object.freeze({ kind, seerrUserId })
  minted.add(a)
  return a
}

/** True only for an actor minted above (an object built by hand is refused). */
export function isMintedActor(a: unknown): a is SeerrActor {
  return typeof a === 'object' && a !== null && minted.has(a as SeerrActor)
}
