// Acting as Seerr's owner (user 1): only the admin side imports this (the connection check, the user list, approving an ask); a test keeps it out of the viewer routes.
import { mintActor, type SeerrActor } from './actor.ts'

/** Security review 9, M2: the owner's builder lives apart from the viewer's. */
export function ownerActor(): SeerrActor {
  return mintActor('owner', 1)
}
