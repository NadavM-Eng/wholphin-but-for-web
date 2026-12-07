// Route page of /admin/plugins/:pluginId/settings: the settings live on the plugin's page, so it goes there.
import { Navigate, useParams } from 'react-router'
import { nav } from '../../../app/nav'

export default function PluginSettingsPage() {
  const { pluginId = '' } = useParams()
  return <Navigate to={nav.admin.plugin(pluginId)} replace />
}
