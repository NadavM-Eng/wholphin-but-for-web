// Acting as a viewer in Seerr: only from a match of their Jellyfin id to exactly one Seerr account (userDirectory.ts); there is no default and no other way in.
import { mintActor, type SeerrActor } from './actor.ts'
import { isSeerrMatch, type SeerrMatch } from './userDirectory.ts'

/** Security review 9, M2 and M6. Seerr's owner is allowed when it is the person's own account (Q1). */
export function viewerActor(match: SeerrMatch): SeerrActor {
  if (!isSeerrMatch(match)) throw new Error('Not a Seerr match')
  return mintActor('viewer', match.seerrUserId)
}
