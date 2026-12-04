// Placeholder of the PluginRepositoriesPage route: replaced by the package that builds this screen (keep the default export).
import { nav } from '../../../app/nav'
import { AdminPlaceholder } from '../shell/AdminPlaceholder'

export default function PluginRepositoriesPage() {
  return <AdminPlaceholder titleKey="web_admin_shell_subject_plugins" parentKey="web_admin_shell_subject_plugins" parentTo={nav.admin.plugins()} />
}
