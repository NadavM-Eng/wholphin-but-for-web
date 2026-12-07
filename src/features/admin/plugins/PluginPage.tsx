// Route page of an installed plugin (/admin/plugins/:pluginId): the plugin's page.
import { useParams } from 'react-router'
import { PluginDetail } from './PluginDetail'

export default function PluginPage() {
  const { pluginId = '' } = useParams()
  return <PluginDetail id={pluginId} />
}
