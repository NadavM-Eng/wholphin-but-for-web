// The name to show for a title in the editor's messages (its name, or a dash when it has none).
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'

export function itemTitleOf(item: Pick<BaseItemDto, 'Name' | 'SeriesName'>): string {
  return item.Name?.trim() || item.SeriesName?.trim() || '-'
}
