// Placeholder of the TranscodingPage route: replaced by the package that builds this screen (keep the default export).
import { nav } from '../../../app/nav'
import { AdminPlaceholder } from '../shell/AdminPlaceholder'

export default function TranscodingPage() {
  return <AdminPlaceholder titleKey="web_admin_shell_subject_playback" parentKey="web_admin_shell_subject_playback" parentTo={nav.admin.playback()} />
}
