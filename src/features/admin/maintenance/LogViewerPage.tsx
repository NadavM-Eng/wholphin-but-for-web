// Placeholder of the LogViewerPage route: replaced by the package that builds this screen (keep the default export).
import { nav } from '../../../app/nav'
import { AdminPlaceholder } from '../shell/AdminPlaceholder'

export default function LogViewerPage() {
  return <AdminPlaceholder titleKey="web_admin_shell_subject_maintenance" parentKey="web_admin_shell_subject_maintenance" parentTo={nav.admin.tasks()} />
}
