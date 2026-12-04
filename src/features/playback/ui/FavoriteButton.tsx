import { usePlaybackStore } from '../engine'
import { favoriteTarget, itemIsEntry } from './favoriteTarget'
import { FavoriteToggle } from './FavoriteToggle'

/**
 * The favourite button of the web player's control strip (web addition; the TV player has none, Jellyfin's own web
 * player does). It marks the item being played, with the heart and the two strings of the detail pages. While
 * the next queue entry loads it shows that entry and is disabled: a click then would mark an item whose full
 * state has not arrived (and, before this rule, marked the entry that had just ended).
 *
 * This component only reads the store, so a strip without a playing item needs no session (FavoriteToggle does).
 */
export function FavoriteButton({ onInteract, iconSize = 24 }: { onInteract: () => void; iconSize?: number }) {
  const item = usePlaybackStore(favoriteTarget)
  const loaded = usePlaybackStore(itemIsEntry)
  return item ? <FavoriteToggle item={item} disabled={!loaded} onInteract={onInteract} iconSize={iconSize} /> : null
}
