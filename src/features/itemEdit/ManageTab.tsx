// The Manage tab: refresh the title's metadata, and delete it with its files.
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { DeletePanel } from './DeletePanel'
import { RefreshPanel } from './RefreshPanel'

export function ManageTab({ item }: { item: BaseItemDto }) {
  return (
    <>
      <RefreshPanel item={item} />
      <DeletePanel item={item} />
    </>
  )
}
