// Placeholder of the ActivityPage route: replaced by the package that builds this screen (keep the default export).
import { nav } from '../../../app/nav'
import { AdminPlaceholder } from '../shell/AdminPlaceholder'

export default function ActivityPage() {
  return <AdminPlaceholder titleKey="web_admin_shell_subject_devices" parentKey="web_admin_shell_subject_devices" parentTo={nav.admin.devices()} />
}
